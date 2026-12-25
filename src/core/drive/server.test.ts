import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ServiceSupabase } from "@/core/db/service";

import { fakeDb } from "./fake-db.test-util";
import { DriveAuthError } from "./google";
import { encryptToken } from "./token-crypto";

vi.mock("server-only", () => ({}));
vi.mock("@/core/db/service", () => ({ createServiceSupabase: () => null }));
const captured: string[] = [];
vi.mock("@/core/observability/capture", () => ({
  captureException: (error: Error) => captured.push(error.message),
}));

const { connectionFor, driveCalls, runDriveSpaceCheck, withDrive } = await import("./server");

const KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i)));
const OTHER_KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => 200 - i)));
const NOW = new Date("2026-11-18T10:00:00Z");
const ENV = {
  GOOGLE_OAUTH_CLIENT_ID: "id.apps.googleusercontent.com",
  GOOGLE_OAUTH_CLIENT_SECRET: "a-secret-value",
  DRIVE_TOKEN_KEY: KEY,
};

beforeEach(() => {
  for (const [name, value] of Object.entries(ENV)) vi.stubEnv(name, value);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

async function row(overrides: Record<string, unknown> = {}) {
  return {
    org_id: "org-1",
    google_sub: "acct-1",
    refresh_token_encrypted: await encryptToken("refresh-1", KEY),
    access_token_encrypted: await encryptToken("access-old", KEY),
    token_expires_at: new Date(NOW.getTime() + 30 * 60_000).toISOString(),
    root_folder_id: "root-1",
    oauth_app: "main",
    ...overrides,
  };
}

/** Google, scripted by URL: the token endpoint and Drive's about. */
function google(script: {
  token?: Array<{ status: number; body: unknown }>;
  drive?: Array<{ status: number; body: unknown }>;
}) {
  const seen: string[] = [];
  /** Which app each token call named. */
  const clients: (string | null)[] = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    const href = String(url);
    if (href.includes("/token")) {
      clients.push(new URLSearchParams(String(init?.body)).get("client_id"));
    }
    seen.push(
      `${init?.method ?? "GET"} ${href.split("?")[0]} ${new Headers(init?.headers).get("authorization") ?? ""}`.trim(),
    );
    const queue = href.includes("oauth2.googleapis.com/token") ? script.token : script.drive;
    const next = queue?.shift();
    if (!next) throw new Error(`no scripted answer for ${href}`);
    return new Response(JSON.stringify(next.body), { status: next.status });
  }) as typeof fetch;
  return { impl, seen, clients };
}

const service = (db: ReturnType<typeof fakeDb>) => db.client as unknown as ServiceSupabase;

describe("the Worker's access to Drive", () => {
  it("uses a fresh stored access token without asking Google", async () => {
    const db = fakeDb({});
    const g = google({});
    const connection = await connectionFor({
      service: service(db),
      row: await row(),
      fetchImpl: g.impl,
      now: NOW,
    });
    expect(connection?.accessToken).toBe("access-old");
    expect(g.seen).toEqual([]);
  });

  it("a 401 on the stored token is one refresh and a retry, not a reconnect (S2)", async () => {
    const db = fakeDb({ rpc: () => ({ data: true }) });
    const g = google({
      drive: [
        { status: 401, body: {} },
        {
          status: 200,
          body: {
            user: { emailAddress: "a@example.com", permissionId: "acct-1" },
            storageQuota: { usage: "5" },
          },
        },
      ],
      token: [{ status: 200, body: { access_token: "access-new", expires_in: 3600 } }],
    });
    const stored = await row();
    const { about } = await import("./google");
    const space = await withDrive(
      { service: service(db), row: stored, fetchImpl: g.impl, now: NOW },
      (c) => about(g.impl, c.accessToken),
    );
    expect(space?.usedBytes).toBe(5);
    expect(g.seen.at(-1)).toContain("Bearer access-new");
    expect(db.calls.map((c) => c.name)).toEqual(["drive_store_access_token"]);
    // The write names the connection it read (S4).
    expect(db.calls[0]!.args.p_read_refresh_enc).toBe(stored.refresh_token_encrypted);
  });

  it("many calls of one run open the connection once, and share one renewal when the token is dropped", async () => {
    const db = fakeDb({ rpc: () => ({ data: true }) });
    const g = google({
      token: [{ status: 200, body: { access_token: "access-new", expires_in: 3600 } }],
    });
    const call = driveCalls({
      service: service(db),
      row: await row(),
      fetchImpl: g.impl,
      clock: () => NOW,
    });
    // Google drops the first token: three copies on their way are refused together.
    const tried: string[] = [];
    const copy = async ({ accessToken }: { accessToken: string }) => {
      tried.push(accessToken);
      await Promise.resolve();
      if (accessToken === "access-old") throw new DriveAuthError("dropped");
      return accessToken;
    };
    await expect(Promise.all([call(copy), call(copy), call(copy)])).resolves.toEqual([
      "access-new",
      "access-new",
      "access-new",
    ]);
    await expect(call(copy)).resolves.toBe("access-new");
    expect(tried.filter((token) => token === "access-old")).toHaveLength(3);
    expect(g.seen).toHaveLength(1);
  });

  it("a run whose renewal is refused hears that there is no connection, and the Owner is told", async () => {
    const db = fakeDb({ rpc: () => ({ data: true }) });
    const g = google({ token: [{ status: 400, body: { error: "invalid_grant" } }] });
    const call = driveCalls({
      service: service(db),
      row: await row(),
      fetchImpl: g.impl,
      clock: () => NOW,
    });
    const refused = async () => {
      throw new DriveAuthError("dropped");
    };
    await expect(call(refused)).resolves.toBeNull();
    await expect(call(refused)).resolves.toBeNull();
    expect(db.calls.map((c) => c.name)).toEqual(["drive_mark_needs_reconnect"]);
  });

  it("a connection that could not be opened is tried again by the next call of the run", async () => {
    const db = fakeDb({ rpc: () => ({ data: true }) });
    const g = google({
      token: [
        { status: 503, body: {} },
        { status: 200, body: { access_token: "access-new", expires_in: 3600 } },
      ],
    });
    const call = driveCalls({
      service: service(db),
      row: await row({ access_token_encrypted: null }),
      fetchImpl: g.impl,
      clock: () => NOW,
    });
    await expect(call(async (c) => c.accessToken)).rejects.toThrow();
    await expect(call(async (c) => c.accessToken)).resolves.toBe("access-new");
  });

  it("a refused refresh marks this connection needs-reconnect", async () => {
    const db = fakeDb({ rpc: () => ({ data: true }) });
    const g = google({ token: [{ status: 400, body: { error: "invalid_grant" } }] });
    const stored = await row({ access_token_encrypted: null });
    expect(
      await connectionFor({ service: service(db), row: stored, fetchImpl: g.impl, now: NOW }),
    ).toBeNull();
    expect(db.calls).toEqual([
      {
        name: "drive_mark_needs_reconnect",
        args: {
          p_org: "org-1",
          p_read_refresh_enc: stored.refresh_token_encrypted,
          p_error: "invalid_grant",
        },
      },
    ]);
  });

  it("a wrong client secret is our failure, reported, never a reconnect (S1)", async () => {
    const db = fakeDb({});
    const g = google({ token: [{ status: 401, body: { error: "invalid_client" } }] });
    await expect(
      connectionFor({
        service: service(db),
        row: await row({ access_token_encrypted: null }),
        fetchImpl: g.impl,
        now: NOW,
      }),
    ).rejects.toThrow("invalid_client");
    expect(db.calls).toEqual([]);
  });

  describe("two Google apps (ADR-0020)", () => {
    const OWN = {
      GOOGLE_PERSONAL_CLIENT_ID: "own.apps.googleusercontent.com",
      GOOGLE_PERSONAL_CLIENT_SECRET: "its-own-secret",
    };
    const renewed = { status: 200, body: { access_token: "access-new", expires_in: 3600 } };

    it("a connection is renewed by the app that issued it, whichever one new sign-ins use", async () => {
      for (const [name, value] of Object.entries(OWN)) vi.stubEnv(name, value);
      for (const [app, client] of [
        ["main", ENV.GOOGLE_OAUTH_CLIENT_ID],
        ["personal", OWN.GOOGLE_PERSONAL_CLIENT_ID],
      ] as const) {
        const g = google({ token: [renewed] });
        const connection = await connectionFor({
          service: service(fakeDb({ rpc: () => ({ data: true }) })),
          row: await row({ oauth_app: app, access_token_encrypted: null }),
          fetchImpl: g.impl,
          now: NOW,
        });
        expect(connection?.accessToken).toBe("access-new");
        expect(g.clients).toEqual([client]);
      }
    });

    it("an access of a replaced app tells the Owner to reconnect", async () => {
      const db = fakeDb({ rpc: () => ({ data: true }) });
      const g = google({ token: [{ status: 401, body: { error: "unauthorized_client" } }] });
      expect(
        await connectionFor({
          service: service(db),
          row: await row({ access_token_encrypted: null }),
          fetchImpl: g.impl,
          now: NOW,
        }),
      ).toBeNull();
      expect(db.calls.map((c) => c.name)).toEqual(["drive_mark_needs_reconnect"]);
    });

    it("missing settings of its app: nothing asked, the connection kept, reported once", async () => {
      const db = fakeDb({});
      for (const app of ["personal", "personal", "a_later_one"]) {
        const g = google({});
        expect(
          await connectionFor({
            service: service(db),
            row: await row({ oauth_app: app, access_token_encrypted: null }),
            fetchImpl: g.impl,
            now: NOW,
          }),
        ).toBeNull();
        expect(g.seen).toEqual([]);
      }
      expect(db.calls).toEqual([]);
      expect(captured).toEqual([
        'Google Drive is connected through the "personal" app, whose settings are missing here',
      ]);
    });

    it("an access that is still fresh needs no app at all", async () => {
      const connection = await connectionFor({
        service: service(fakeDb({})),
        row: await row({ oauth_app: "personal" }),
        fetchImpl: google({}).impl,
        now: NOW,
      });
      expect(connection?.accessToken).toBe("access-old");
    });
  });

  it("a changed DRIVE_TOKEN_KEY tells the Owner to reconnect (S3)", async () => {
    const db = fakeDb({ rpc: () => ({ data: true }) });
    vi.stubEnv("DRIVE_TOKEN_KEY", OTHER_KEY);
    const g = google({});
    expect(
      await connectionFor({ service: service(db), row: await row(), fetchImpl: g.impl, now: NOW }),
    ).toBeNull();
    expect(db.calls.map((c) => c.name)).toEqual(["drive_mark_needs_reconnect"]);
    expect(String(db.calls[0]!.args.p_error)).toContain("key changed");
    expect(g.seen).toEqual([]);
  });

  it("the space check stores this connection's reading and counts the alert", async () => {
    const stored = await row();
    const db = fakeDb({
      account: stored,
      rpc: (call) => ({
        data:
          call.name === "drive_record_quota"
            ? 80
            : call.name === "upload_drive_check_daily"
              ? []
              : true,
      }),
    });
    const g = google({
      drive: [
        {
          status: 200,
          body: {
            user: { emailAddress: "a@example.com", permissionId: "acct-1" },
            storageQuota: { limit: "100", usage: "85" },
          },
        },
      ],
    });
    const report = await runDriveSpaceCheck({ service: service(db), fetchImpl: g.impl, now: NOW });
    expect(report).toEqual({
      checked: 1,
      alerts: 1,
      needsReconnect: 0,
      failed: [],
      uploads: { checked: 0, removed: 0, restored: 0 },
    });
    expect(db.calls).toEqual([
      {
        name: "drive_record_quota",
        args: {
          p_org: "org-1",
          p_read_refresh_enc: stored.refresh_token_encrypted,
          p_total: 100,
          p_used: 85,
        },
      },
      { name: "upload_drive_check_daily", args: { p_now: NOW.toISOString(), p_limit: 200 } },
    ]);
  });

  it("the daily Removed-in-Drive pass reads each file's metadata and records only 404 or the bin (v4.5)", async () => {
    const due = [
      { file_id: "f1", drive_file_id: "d1", state: "done" },
      { file_id: "f2", drive_file_id: "d2", state: "done" },
      { file_id: "f3", drive_file_id: "d3", state: "missing_in_drive" },
      { file_id: "f4", drive_file_id: "d4", state: "done" },
    ];
    const db = fakeDb({
      account: await row(),
      tables: {
        upload_files: due.map((file) => ({
          id: file.file_id,
          org_id: "org-1",
          account_sub: "acct-1",
        })),
      },
      rpc: (call) => {
        if (call.name === "drive_record_quota") return { data: 0 };
        if (call.name === "upload_drive_check_daily") return { data: due };
        if (call.name === "upload_drive_seen")
          return { data: call.args.p_outcome === "present" ? "done" : "missing_in_drive" };
        return { data: true };
      },
    });
    const g = google({
      drive: [
        {
          status: 200,
          body: {
            user: { emailAddress: "a@example.com", permissionId: "acct-1" },
            storageQuota: { usage: "1" },
          },
        },
        { status: 404, body: {} },
        { status: 200, body: { id: "d2", trashed: true } },
        { status: 200, body: { id: "d3", trashed: false } },
        // A passing error marks nothing.
        { status: 503, body: {} },
      ],
    });
    const report = await runDriveSpaceCheck({ service: service(db), fetchImpl: g.impl, now: NOW });
    expect(report.uploads).toEqual({ checked: 3, removed: 2, restored: 1 });
    expect(report.failed).toEqual([]);
    expect(g.seen.slice(1)).toEqual([
      "GET https://www.googleapis.com/drive/v3/files/d1 Bearer access-old",
      "GET https://www.googleapis.com/drive/v3/files/d2 Bearer access-old",
      "GET https://www.googleapis.com/drive/v3/files/d3 Bearer access-old",
      "GET https://www.googleapis.com/drive/v3/files/d4 Bearer access-old",
    ]);
    expect(db.calls.filter((c) => c.name === "upload_drive_seen").map((c) => c.args)).toEqual([
      { p_file_id: "f1", p_outcome: "not_found", p_at: NOW.toISOString() },
      { p_file_id: "f2", p_outcome: "trashed", p_at: NOW.toISOString() },
      { p_file_id: "f3", p_outcome: "present", p_at: NOW.toISOString() },
    ]);
    // Never a delete, a move or a trash: reads only.
    expect(g.seen.every((line) => line.startsWith("GET "))).toBe(true);
  });

  describe("the access runs out, and received files wait for the daily pass", () => {
    const ABOUT = {
      status: 200,
      body: {
        user: { emailAddress: "a@example.com", permissionId: "acct-1" },
        storageQuota: { usage: "1" },
      },
    };
    const NEW_ACCESS = { status: 200, body: { access_token: "access-new", expires_in: 3600 } };
    /** One received file of acct-1; `between` is what happens as the pass begins. */
    async function run(
      script: Parameters<typeof google>[0],
      between: (input: Parameters<typeof fakeDb>[0]) => void = () => undefined,
    ) {
      const input: Parameters<typeof fakeDb>[0] = {
        account: await row({ token_expires_at: new Date(NOW.getTime() - 1).toISOString() }),
        tables: { upload_files: [{ id: "f1", org_id: "org-1", account_sub: "acct-1" }] },
        rpc: ({ name, args }) => {
          if (name === "drive_store_access_token") {
            input.account = {
              ...input.account,
              access_token_encrypted: args.p_access_enc,
              token_expires_at: args.p_expires_at,
            };
            return { data: true };
          }
          if (name === "upload_drive_check_daily") {
            between(input);
            return { data: [{ file_id: "f1", drive_file_id: "d1", state: "done" }] };
          }
          return { data: name === "drive_record_quota" ? 0 : "done" };
        },
      };
      const db = fakeDb(input);
      const g = google(script);
      const report = await runDriveSpaceCheck({
        service: service(db),
        fetchImpl: g.impl,
        now: NOW,
      });
      const marked = db.calls.filter((call) => call.name === "upload_drive_seen");
      return { report, marked, renewals: g.clients.length, last: g.seen.at(-1) };
    }

    it("it is renewed once, and the pass uses the new one", async () => {
      const { report, renewals, last } = await run({
        token: [NEW_ACCESS],
        drive: [ABOUT, { status: 200, body: { id: "d1", trashed: false } }],
      });
      expect(report.failed).toEqual([]);
      expect(report.uploads.checked).toBe(1);
      expect(renewals).toBe(1);
      expect(last).toBe("GET https://www.googleapis.com/drive/v3/files/d1 Bearer access-new");
    });

    it("Google refused the renewal, or the connection was taken away: nothing more is asked", async () => {
      const refused = await run(
        { token: [{ status: 400, body: { error: "invalid_grant" } }] },
        (input) => (input.account = null),
      );
      expect(refused.report).toMatchObject({ checked: 0, needsReconnect: 1, failed: [] });
      const gone = await run({ token: [NEW_ACCESS], drive: [ABOUT] }, (input) => {
        input.account = null;
      });
      expect(gone.report).toMatchObject({ checked: 1, failed: [] });
      for (const { renewals, marked } of [refused, gone]) {
        expect(renewals).toBe(1);
        expect(marked).toEqual([]);
      }
    });

    it("reconnected since, the same account: its new access, never the one read before", async () => {
      const access = await encryptToken("access-reconnected", KEY);
      const { renewals, last } = await run(
        {
          token: [NEW_ACCESS],
          drive: [ABOUT, { status: 200, body: { id: "d1", trashed: false } }],
        },
        (input) => (input.account = { ...input.account, access_token_encrypted: access }),
      );
      expect(renewals).toBe(1);
      expect(last).toContain("Bearer access-reconnected");
    });

    it("another account since: it isn't asked for files that aren't its own, and none is marked", async () => {
      const { report, marked, last } = await run(
        { token: [NEW_ACCESS], drive: [ABOUT, { status: 404, body: {} }] },
        (input) => (input.account = { ...input.account, google_sub: "acct-2" }),
      );
      expect(last).toContain("/about");
      expect(marked).toEqual([]);
      expect(report.uploads).toEqual({ checked: 0, removed: 0, restored: 0 });
    });
  });
});
