import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeDb, type RpcCall } from "./fake-db.test-util";
import { DRIVE_FILE_SCOPE, DRIVE_SCOPE } from "./google";
import { encryptToken } from "./token-crypto";

/**
 * The Owner's Google sign-in callback (review S10): every way back from Google, with the
 * session, the state cookie, both database clients and Google itself as stand-ins.
 */
vi.mock("server-only", () => ({}));
const captured: unknown[] = [];
vi.mock("@/core/observability/capture", () => ({
  captureException: (error: unknown) => {
    captured.push(error);
    return "event-1";
  },
  flushCaptured: async () => {},
}));

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
    delete: ({ name }: { name: string }) => jar.delete(name),
  }),
  headers: async () => new Headers({ host: "app.example" }),
}));

let member: { id: string; role: string } | null = { id: "owner-1", role: "owner" };
vi.mock("@/core/auth/server", () => ({ getCurrentMember: async () => member }));

let userDb = fakeDb({});
let serviceDb = fakeDb({});
vi.mock("@/core/db/server", () => ({ createServerSupabase: async () => userDb.client }));
vi.mock("@/core/db/service", () => ({ createServiceSupabase: () => serviceDb.client }));

const { completeDriveConnect, startDriveConnect } = await import("./connect");

const KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i)));
const STATE = "s".repeat(43);

beforeEach(() => {
  vi.stubEnv("GOOGLE_OAUTH_CLIENT_ID", "id.apps.googleusercontent.com");
  vi.stubEnv("GOOGLE_OAUTH_CLIENT_SECRET", "a-secret-value");
  vi.stubEnv("DRIVE_TOKEN_KEY", KEY);
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example");
  member = { id: "owner-1", role: "owner" };
  jar.clear();
  jar.set("maxoff_drive_state", `${STATE}.owner-1`);
  captured.length = 0;
});
afterEach(() => {
  vi.unstubAllEnvs();
});

type Answer = { status: number; body: unknown };

/** Google: the token exchange, about, folder reads and creates, and revoke, by URL. */
function google(input: {
  token?: Answer;
  account?: string;
  folderGet?: Answer;
  /** The app used until now: its access renewed, and what it sees of the folder. */
  before?: { token?: Answer; folderGet?: Answer };
}) {
  const seen: string[] = [];
  /** What each token call carried. */
  const tokenCalls: Record<string, string>[] = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    const href = String(url);
    const method = init?.method ?? "GET";
    seen.push(`${method} ${href.split("?")[0]}`);
    const reply = (answer: Answer) =>
      new Response(JSON.stringify(answer.body), { status: answer.status });
    if (href.includes("/token")) {
      const call = Object.fromEntries(new URLSearchParams(String(init?.body)));
      tokenCalls.push(call);
      if (call.grant_type === "refresh_token") {
        return reply(
          input.before?.token ?? {
            status: 200,
            body: { access_token: "access-0", expires_in: 3600, scope: DRIVE_FILE_SCOPE },
          },
        );
      }
      return reply(
        input.token ?? {
          status: 200,
          body: {
            access_token: "access-1",
            refresh_token: "refresh-1",
            expires_in: 3600,
            scope: DRIVE_FILE_SCOPE,
          },
        },
      );
    }
    if (href.includes("/revoke")) return reply({ status: 200, body: {} });
    if (href.includes("/about")) {
      return reply({
        status: 200,
        body: {
          user: { emailAddress: "studio@example.com", permissionId: input.account ?? "acct-1" },
          storageQuota: { limit: "100", usage: "10" },
        },
      });
    }
    if (href.includes("/files") && method === "POST")
      return reply({ status: 200, body: { id: "root-new" } });
    if (href.includes("/files")) {
      const older = new Headers(init?.headers).get("authorization") === "Bearer access-0";
      return reply(
        (older ? input.before?.folderGet : input.folderGet) ?? {
          status: 200,
          body: { id: "root-old", trashed: false },
        },
      );
    }
    throw new Error(`unexpected ${href}`);
  }) as typeof fetch;
  return { impl, seen, tokenCalls };
}

const callback = (extra: Record<string, string> = {}) =>
  new URLSearchParams({ state: STATE, code: "code-1", ...extra });

function databases(input: {
  action?: string;
  cachedRoot?: boolean;
  previous?: Record<string, unknown> | null;
  quotaError?: boolean;
}) {
  userDb = fakeDb({ rpc: () => ({ data: input.action ?? "connected" }) });
  serviceDb = fakeDb({
    account: input.previous ?? null,
    rpc: (call: RpcCall) => {
      if (call.name === "drive_folder_find") {
        return {
          data: input.cachedRoot
            ? { id: "row-root", drive_folder_id: "root-old", name: "MaxOff" }
            : null,
        };
      }
      if (call.name === "drive_folder_put" || call.name === "drive_folder_replace") {
        return {
          data: {
            id: "row-root",
            drive_folder_id: String(call.args.p_drive_folder_id),
            name: "MaxOff",
          },
        };
      }
      if (call.name === "drive_folder_claim") return { data: { state: "yours" } };
      if (call.name === "drive_folder_claim_done") return { data: call.args.p_drive_folder_id };
      if (call.name === "drive_record_quota") {
        return input.quotaError ? { error: { message: "boom" } } : { data: 0 };
      }
      return {};
    },
  });
}

describe("the Google sign-in callback", () => {
  it("a first connect makes the MaxOff folder and stores the sealed grant", async () => {
    databases({});
    const g = google({});
    expect(await completeDriveConnect(callback(), g.impl)).toBe("/settings/drive?drive=connected");
    const stored = userDb.calls.find((c) => c.name === "drive_connect_complete")!.args;
    expect(stored).toMatchObject({
      p_email: "studio@example.com",
      p_sub: "acct-1",
      p_root_folder_id: "root-new",
    });
    expect(String(stored.p_refresh_enc)).toMatch(/^v1\./);
    expect(String(stored.p_refresh_enc)).not.toContain("refresh-1");
    expect(
      serviceDb.calls.find((c) => c.name === "drive_record_quota")?.args.p_read_refresh_enc,
    ).toBe(stored.p_refresh_enc);
    expect(jar.has("maxoff_drive_state")).toBe(false);
  });

  it("a reconnect of the same account reuses its folder and revokes nothing", async () => {
    databases({
      action: "reconnected",
      cachedRoot: true,
      previous: {
        google_sub: "acct-1",
        oauth_app: "main",
        refresh_token_encrypted: await encryptToken("refresh-0", KEY),
      },
    });
    const g = google({});
    expect(await completeDriveConnect(callback(), g.impl)).toBe(
      "/settings/drive?drive=reconnected",
    );
    expect(userDb.calls[0]!.args.p_root_folder_id).toBe("root-old");
    expect(g.seen.some((line) => line.includes("revoke"))).toBe(false);
    expect(g.seen.some((line) => line.startsWith("POST") && line.includes("/files"))).toBe(false);
  });

  it("a cached folder that was put in the bin is replaced, keeping the key (S6)", async () => {
    databases({ action: "reconnected", cachedRoot: true });
    const g = google({ folderGet: { status: 200, body: { id: "root-old", trashed: true } } });
    await completeDriveConnect(callback(), g.impl);
    expect(serviceDb.calls.find((c) => c.name === "drive_folder_replace")?.args).toMatchObject({
      p_id: "row-root",
      p_drive_folder_id: "root-new",
    });
    expect(userDb.calls[0]!.args.p_root_folder_id).toBe("root-new");
  });

  it("switching accounts revokes the old account's grant", async () => {
    databases({
      action: "account_switched",
      previous: {
        google_sub: "acct-old",
        oauth_app: "main",
        refresh_token_encrypted: await encryptToken("refresh-old", KEY),
      },
    });
    const g = google({ account: "acct-new" });
    expect(await completeDriveConnect(callback(), g.impl)).toBe(
      "/settings/drive?drive=account_switched",
    );
    expect(g.seen).toContain("POST https://oauth2.googleapis.com/revoke");
  });

  it("a failed first space reading still says connected (S5)", async () => {
    databases({ quotaError: true });
    expect(await completeDriveConnect(callback(), google({}).impl)).toBe(
      "/settings/drive?drive=connected",
    );
    expect(captured).toHaveLength(1);
  });

  it("no lasting access, or not drive.file, is no_access and stores nothing", async () => {
    for (const body of [
      { access_token: "a", expires_in: 3600, scope: DRIVE_FILE_SCOPE },
      { access_token: "a", refresh_token: "r", expires_in: 3600, scope: "openid" },
    ]) {
      databases({});
      jar.set("maxoff_drive_state", `${STATE}.owner-1`);
      expect(
        await completeDriveConnect(callback(), google({ token: { status: 200, body } }).impl),
      ).toBe("/settings/drive?drive=no_access");
      expect(userDb.calls).toEqual([]);
    }
  });

  it("refuses another member's state, a missing cookie and a forged state", async () => {
    databases({});
    jar.set("maxoff_drive_state", `${STATE}.someone-else`);
    expect(await completeDriveConnect(callback(), google({}).impl)).toBe(
      "/settings/drive?drive=expired",
    );
    expect(await completeDriveConnect(callback(), google({}).impl)).toBe(
      "/settings/drive?drive=expired",
    );
    jar.set("maxoff_drive_state", `${STATE}.owner-1`);
    expect(await completeDriveConnect(callback({ state: "forged" }), google({}).impl)).toBe(
      "/settings/drive?drive=expired",
    );
    expect(userDb.calls).toEqual([]);
  });

  it("a cancelled consent is cancelled; an Admin and nobody never get that far", async () => {
    databases({});
    expect(await completeDriveConnect(callback({ error: "access_denied" }), google({}).impl)).toBe(
      "/settings/drive?drive=cancelled",
    );
    member = { id: "admin-1", role: "admin" };
    expect(await completeDriveConnect(callback(), google({}).impl)).toBe(
      "/forbidden?for=drive.manage",
    );
    member = null;
    expect(await completeDriveConnect(callback(), google({}).impl)).toBe("/login");
    expect(userDb.calls).toEqual([]);
  });
});

describe("two Google apps (ADR-0020)", () => {
  const OWN_ID = "own.apps.googleusercontent.com";
  const withOwnApp = () => {
    vi.stubEnv("GOOGLE_PERSONAL_CLIENT_ID", OWN_ID);
    vi.stubEnv("GOOGLE_PERSONAL_CLIENT_SECRET", "its-own-secret");
  };
  const wholeDrive = (extra: Record<string, unknown> = {}): Answer => ({
    status: 200,
    body: {
      access_token: "access-1",
      refresh_token: "refresh-1",
      expires_in: 3600,
      scope: DRIVE_SCOPE,
      ...extra,
    },
  });
  const kept = async (oauthApp: string, account = "acct-1") => ({
    google_sub: account,
    oauth_app: oauthApp,
    refresh_token_encrypted: await encryptToken("refresh-0", KEY),
  });
  const stored = () => userDb.calls.find((c) => c.name === "drive_connect_complete")?.args;

  it("without the studio's own app, the sign-in is what it always was", async () => {
    const url = new URL(await startDriveConnect());
    expect(url.searchParams.get("client_id")).toBe("id.apps.googleusercontent.com");
    expect(url.searchParams.get("scope")).toBe(DRIVE_FILE_SCOPE);
    expect(jar.get("maxoff_drive_state")).toBe(
      `${url.searchParams.get("state")}.owner-1.main.same`,
    );
  });

  it("with it, the sign-in goes through it and asks for the whole Drive", async () => {
    withOwnApp();
    const url = new URL(await startDriveConnect());
    expect(url.searchParams.get("client_id")).toBe(OWN_ID);
    expect(url.searchParams.get("scope")).toBe(DRIVE_SCOPE);
    const state = url.searchParams.get("state")!;
    expect(jar.get("maxoff_drive_state")).toBe(`${state}.owner-1.personal.same`);

    // Back from Google: the code is exchanged by that app, and the connection says so.
    databases({ action: "reconnected", cachedRoot: true, previous: await kept("main") });
    const g = google({ token: wholeDrive() });
    expect(await completeDriveConnect(new URLSearchParams({ state, code: "code-1" }), g.impl)).toBe(
      "/settings/drive?drive=reconnected",
    );
    expect(g.tokenCalls).toMatchObject([{ client_id: OWN_ID, client_secret: "its-own-secret" }]);
    expect(stored()).toMatchObject({
      p_oauth_app: "personal",
      p_scopes: [DRIVE_SCOPE],
      p_grant_ends_at: null,
      // The top folder the main app made is the one it goes on with.
      p_root_folder_id: "root-old",
    });
    // The main app's access stays: uploads it opened may still be on their way.
    expect(g.seen.some((line) => line.includes("revoke"))).toBe(false);
  });

  it("keeps when Google ends the access, if it says so", async () => {
    withOwnApp();
    jar.set("maxoff_drive_state", `${STATE}.owner-1.personal`);
    databases({});
    await completeDriveConnect(
      callback(),
      google({ token: wholeDrive({ refresh_token_expires_in: 604_800 }) }).impl,
    );
    expect(Date.parse(String(stored()?.p_grant_ends_at))).toBeGreaterThan(0);
  });

  it("the whole Drive asked for and not given is no_access, and stores nothing", async () => {
    withOwnApp();
    jar.set("maxoff_drive_state", `${STATE}.owner-1.personal`);
    databases({});
    const g = google({ token: wholeDrive({ scope: DRIVE_FILE_SCOPE }) });
    expect(await completeDriveConnect(callback(), g.impl)).toBe("/settings/drive?drive=no_access");
    expect(userDb.calls).toEqual([]);
  });

  it("an account on the studio's own app never goes back to the main one: nothing made, nothing stored", async () => {
    // Its settings went missing here, so the sign-in used the main app.
    databases({ cachedRoot: true, previous: await kept("personal") });
    const g = google({});
    expect(await completeDriveConnect(callback(), g.impl)).toBe("/settings/drive?drive=other_app");
    expect(userDb.calls).toEqual([]);
    expect(serviceDb.calls).toEqual([]);
    expect(g.seen.some((line) => line.includes("/files"))).toBe(false);
    expect(g.seen.some((line) => line.includes("revoke"))).toBe(false);
  });

  it("another account may use the main app after that, and the first forgets MaxOff", async () => {
    databases({ action: "account_switched", previous: await kept("personal", "acct-old") });
    const g = google({ account: "acct-new" });
    expect(await completeDriveConnect(callback(), g.impl)).toBe(
      "/settings/drive?drive=account_switched",
    );
    expect(stored()).toMatchObject({ p_sub: "acct-new", p_oauth_app: "main" });
    expect(g.seen).toContain("POST https://oauth2.googleapis.com/revoke");
  });

  it("a sign-in started before this release finishes with the main app", async () => {
    withOwnApp();
    // The cookie then held the state and the person only.
    jar.set("maxoff_drive_state", `${STATE}.owner-1`);
    databases({});
    const g = google({});
    expect(await completeDriveConnect(callback(), g.impl)).toBe("/settings/drive?drive=connected");
    expect(g.tokenCalls).toMatchObject([{ client_id: "id.apps.googleusercontent.com" }]);
    expect(stored()).toMatchObject({ p_oauth_app: "main" });
  });

  it("an app that isn't here any more, or isn't one, is an expired sign-in", async () => {
    databases({});
    for (const app of ["personal", "later", ""]) {
      jar.set("maxoff_drive_state", `${STATE}.owner-1.${app}`);
      expect(await completeDriveConnect(callback(), google({}).impl)).toBe(
        "/settings/drive?drive=expired",
      );
    }
    expect(userDb.calls).toEqual([]);
  });
});

describe("a Reconnect never changes the account", () => {
  const OWN_ID = "own.apps.googleusercontent.com";
  const own = () => {
    vi.stubEnv("GOOGLE_PERSONAL_CLIENT_ID", OWN_ID);
    vi.stubEnv("GOOGLE_PERSONAL_CLIENT_SECRET", "its-own-secret");
  };
  const wholeDrive: Answer = {
    status: 200,
    body: { access_token: "a", refresh_token: "r", expires_in: 3600, scope: DRIVE_SCOPE },
  };
  const inUse = async (extra: Record<string, unknown> = {}) => ({
    google_sub: "acct-1",
    google_email: "studio@example.com",
    state: "connected",
    oauth_app: "main",
    refresh_token_encrypted: await encryptToken("refresh-0", KEY),
    ...extra,
  });
  const stored = () => userDb.calls.some((c) => c.name === "drive_connect_complete");
  /** Taps the button and brings Google's answer back for `account`. */
  async function goes(
    account: string,
    { anotherAccount = false, token }: { anotherAccount?: boolean; token?: Answer } = {},
  ) {
    const url = new URL(await startDriveConnect({ anotherAccount }));
    const g = google({ account, ...(token ? { token } : {}) });
    const answer = await completeDriveConnect(
      callback({ state: url.searchParams.get("state")! }),
      g.impl,
    );
    return { url, g, answer };
  }

  it("Google opens with the account in use chosen; Use another account asks which", async () => {
    databases({ previous: await inUse() });
    const again = new URL(await startDriveConnect());
    expect(again.searchParams.get("login_hint")).toBe("studio@example.com");
    expect(again.searchParams.get("prompt")).toBe("consent");
    const another = new URL(await startDriveConnect({ anotherAccount: true }));
    expect(another.searchParams.has("login_hint")).toBe(false);
    expect(another.searchParams.get("prompt")).toBe("select_account consent");
  });

  it("nobody connected yet, or disconnected: Google asks which account", async () => {
    for (const previous of [null, await inUse({ state: "disconnected" })]) {
      databases({ previous });
      const url = new URL(await startDriveConnect());
      expect(url.searchParams.has("login_hint")).toBe(false);
      expect(url.searchParams.get("prompt")).toBe("select_account consent");
    }
  });

  it("the same account: reconnected, as before", async () => {
    own();
    databases({ action: "reconnected", cachedRoot: true, previous: await inUse() });
    const { answer } = await goes("acct-1", { token: wholeDrive });
    expect(answer).toBe("/settings/drive?drive=reconnected");
    expect(stored()).toBe(true);
  });

  it.each([
    ["through the studio's own app", true, "connected"],
    ["through the first app, while it needs reconnecting", false, "needs_reconnect"],
  ])(
    "another account, %s: nothing made, nothing stored, nothing revoked",
    async (_, ownApp, state) => {
      if (ownApp) own();
      databases({ action: "account_switched", previous: await inUse({ state }) });
      const { answer, g } = await goes("acct-2", ownApp ? { token: wholeDrive } : {});
      expect(answer).toBe("/settings/drive?drive=another_account");
      expect(stored()).toBe(false);
      expect(g.seen.filter((call) => !/\/(token|about)$/.test(call))).toEqual([]);
      expect(captured).toEqual([]);
    },
  );

  it("Use another account still changes it, and so does Connect after a Disconnect", async () => {
    databases({ action: "account_switched", previous: await inUse() });
    expect((await goes("acct-2", { anotherAccount: true })).answer).toBe(
      "/settings/drive?drive=account_switched",
    );
    databases({ action: "account_switched", previous: await inUse({ state: "disconnected" }) });
    expect((await goes("acct-2")).answer).toBe("/settings/drive?drive=account_switched");
  });

  it("cancelled at Google, or Google can't answer: nothing stored, and it says so as before", async () => {
    databases({ previous: await inUse() });
    const url = new URL(await startDriveConnect());
    const state = url.searchParams.get("state")!;
    expect(
      await completeDriveConnect(
        new URLSearchParams({ state, error: "access_denied" }),
        google({}).impl,
      ),
    ).toBe("/settings/drive?drive=cancelled");
    await expect(
      goes("acct-1", { token: { status: 503, body: { error: "temporarily_unavailable" } } }),
    ).rejects.toThrow("temporarily_unavailable");
    expect(stored()).toBe(false);
  });

  it("a sign-in started on the release before ends as it did there", async () => {
    databases({ action: "account_switched", previous: await inUse() });
    jar.set("maxoff_drive_state", `${STATE}.owner-1.main`);
    expect(await completeDriveConnect(callback(), google({ account: "acct-2" }).impl)).toBe(
      "/settings/drive?drive=account_switched",
    );
  });

  it("the account can't be read: the sign-in goes on without it, and we hear of it", async () => {
    const down = fakeDb({});
    serviceDb = {
      ...down,
      client: {
        from: () => {
          throw new Error("no answer");
        },
      } as unknown as typeof down.client,
    };
    const url = new URL(await startDriveConnect());
    expect(url.origin).toBe("https://accounts.google.com");
    expect(url.searchParams.has("login_hint")).toBe(false);
    expect(captured).toHaveLength(1);
  });
});

describe("the studio's own app takes over: MaxOff's folder stays the one it is (January's step)", () => {
  const GONE: Answer = { status: 404, body: { error: { message: "File not found" } } };
  const BINNED: Answer = { status: 200, body: { id: "root-old", trashed: true } };
  const wholeDrive: Answer = {
    status: 200,
    body: { access_token: "access-1", refresh_token: "r", expires_in: 3600, scope: DRIVE_SCOPE },
  };
  const stored = () => userDb.calls.find((c) => c.name === "drive_connect_complete")?.args;
  const madeOne = (g: ReturnType<typeof google>) =>
    g.seen.some((line) => line.startsWith("POST") && line.includes("/files"));

  beforeEach(async () => {
    vi.stubEnv("GOOGLE_PERSONAL_CLIENT_ID", "own.apps.googleusercontent.com");
    vi.stubEnv("GOOGLE_PERSONAL_CLIENT_SECRET", "its-own-secret");
    jar.set("maxoff_drive_state", `${STATE}.owner-1.personal.same`);
    databases({
      action: "reconnected",
      cachedRoot: true,
      previous: {
        google_sub: "acct-1",
        google_email: "studio@example.com",
        state: "connected",
        oauth_app: "main",
        refresh_token_encrypted: await encryptToken("refresh-0", KEY),
      },
    });
  });

  it("only the first app sees it: nothing made, nothing stored, the connection as it was", async () => {
    const g = google({ token: wholeDrive, folderGet: GONE });
    expect(await completeDriveConnect(callback(), g.impl)).toBe(
      "/settings/drive?drive=folder_not_seen",
    );
    // Asked with the access and the settings of the app in use until now.
    expect(g.tokenCalls[1]).toMatchObject({
      grant_type: "refresh_token",
      refresh_token: "refresh-0",
      client_id: "id.apps.googleusercontent.com",
    });
    expect(stored()).toBeUndefined();
    expect(madeOne(g)).toBe(false);
    expect(serviceDb.calls.map((c) => c.name)).toEqual(["drive_folder_find"]);
    expect(g.seen.some((line) => line.includes("revoke"))).toBe(false);
    expect(captured).toEqual([]);
  });

  it.each([
    ["gone for both", GONE, GONE],
    ["in the bin", BINNED, BINNED],
    ["in the bin, where only the first app sees it", GONE, BINNED],
  ])("%s: the switch goes on, with a new folder", async (_, now, before) => {
    const g = google({ token: wholeDrive, folderGet: now, before: { folderGet: before } });
    expect(await completeDriveConnect(callback(), g.impl)).toBe(
      "/settings/drive?drive=reconnected",
    );
    expect(madeOne(g)).toBe(true);
    expect(stored()).toMatchObject({ p_oauth_app: "personal", p_root_folder_id: "root-new" });
  });

  it("the first app's access was taken back: nobody is held up by it", async () => {
    const g = google({
      token: wholeDrive,
      folderGet: GONE,
      before: { token: { status: 400, body: { error: "invalid_grant" } } },
    });
    expect(await completeDriveConnect(callback(), g.impl)).toBe(
      "/settings/drive?drive=reconnected",
    );
    expect(stored()).toMatchObject({ p_root_folder_id: "root-new" });
  });

  it("Google can't answer for the first app: nothing stored, to be tried again", async () => {
    const g = google({
      token: wholeDrive,
      folderGet: GONE,
      before: { token: { status: 503, body: { error: "temporarily_unavailable" } } },
    });
    await expect(completeDriveConnect(callback(), g.impl)).rejects.toThrow();
    expect(stored()).toBeUndefined();
    expect(madeOne(g)).toBe(false);
  });

  it("the own app sees it, as it should: the first app isn't even asked", async () => {
    const g = google({ token: wholeDrive });
    expect(await completeDriveConnect(callback(), g.impl)).toBe(
      "/settings/drive?drive=reconnected",
    );
    expect(g.tokenCalls).toHaveLength(1);
    expect(stored()).toMatchObject({ p_root_folder_id: "root-old" });
  });
});
