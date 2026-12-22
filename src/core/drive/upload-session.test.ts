import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ServiceSupabase } from "@/core/db/service";

import { fakeDb } from "./fake-db.test-util";
import { FakeDrive } from "./fake-drive.test-util";
import type { TaskFolderInput } from "./folders";
import { encryptToken } from "./token-crypto";

vi.mock("server-only", () => ({}));
vi.mock("@/core/db/service", () => ({ createServiceSupabase: () => null }));
vi.mock("@/core/observability/capture", () => ({ captureException: vi.fn() }));

const { DriveUnavailableError, readyTaskFolder, unsealSession } = await import("./upload-session");

const KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i)));
const NOW = new Date("2026-12-22T06:00:00Z");

beforeEach(() => {
  vi.stubEnv("GOOGLE_OAUTH_CLIENT_ID", "id.apps.googleusercontent.com");
  vi.stubEnv("GOOGLE_OAUTH_CLIENT_SECRET", "a-secret-value");
  vi.stubEnv("DRIVE_TOKEN_KEY", KEY);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("a stored upload address, opened again", () => {
  it("is handed back when it is one of Google's upload addresses", async () => {
    const address =
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=a";
    await expect(unsealSession(await encryptToken(address, KEY))).resolves.toBe(address);
  });

  it.each([
    ["the studio's refresh token", "1//0gExample-refresh"],
    ["its access token", "ya29.example"],
    ["another site", "https://example.com/upload/drive/v3/files?upload_id=a"],
    ["a look-alike host", "https://www.googleapis.com.example.com/upload/drive/v3/files"],
  ])("is never %s (the browser is given what this answers)", async (_, value) => {
    const opened = unsealSession(await encryptToken(value, KEY));
    await expect(opened).rejects.toThrow("not an upload address");
    // The refusal does not repeat the secret.
    await opened.catch((error: Error) => expect(error.message).not.toContain(value));
  });
});

describe("the task's folder, made ready for a copy", () => {
  type Row = {
    id: string;
    drive_folder_id: string;
    name: string;
    shared_at: string | null;
    parent_id: string | null;
  };
  const task: TaskFolderInput = {
    client: { id: "client-1", name: "Acme Studio" },
    today: "2026-12-22",
    task: { id: "task-1", title: "Brand reel" },
  };

  /** The folders MaxOff remembers (`drive_folders`), kept in memory behind the functions it calls. */
  async function setUp() {
    const google = new FakeDrive();
    const root = google.studioFolder("MaxOff");
    const rows = new Map<string, Row>([
      [
        "root//",
        { id: "r0", drive_folder_id: root.id, name: "MaxOff", shared_at: null, parent_id: null },
      ],
    ]);
    const keyOf = (args: Record<string, unknown>) =>
      args.p_task
        ? `task/${String(args.p_task)}`
        : `${String(args.p_kind)}/${String(args.p_client ?? "")}/${String(args.p_month ?? "")}`;
    const byId = (id: unknown) => [...rows.values()].find((row) => row.id === id) ?? null;
    const db = fakeDb({
      account: {
        org_id: "org-1",
        google_sub: "studio-account",
        refresh_token_encrypted: await encryptToken("refresh-1", KEY),
        access_token_encrypted: await encryptToken(google.token, KEY),
        token_expires_at: new Date(NOW.getTime() + 60 * 60_000).toISOString(),
        root_folder_id: root.id,
      },
      rpc: ({ name, args }) => {
        if (name === "drive_folder_find") return { data: rows.get(keyOf(args)) ?? null };
        if (name === "drive_folder_claim") return { data: { state: "yours" } };
        if (name === "drive_folder_claim_done") return { data: args.p_drive_folder_id };
        if (name === "drive_folder_put") {
          const row: Row = {
            id: `r${rows.size}`,
            drive_folder_id: String(args.p_drive_folder_id),
            name: String(args.p_name),
            shared_at: null,
            parent_id: (args.p_parent as string | null) ?? null,
          };
          rows.set(keyOf(args), row);
          return { data: row };
        }
        if (name === "drive_folder_replace") {
          const row = byId(args.p_id);
          if (!row) return { error: { message: "no such folder" } };
          // A folder made again isn't shared yet.
          row.drive_folder_id = String(args.p_drive_folder_id);
          row.shared_at = null;
          return { data: { ...row } };
        }
        if (name === "drive_folder_mark_shared") {
          const row = byId(args.p_id);
          if (row) row.shared_at = NOW.toISOString();
          return {};
        }
        return {};
      },
    });
    // `byId` reads the table itself, one row by its id.
    const client = {
      ...db.client,
      from(table: string) {
        if (table !== "drive_folders") return db.client.from(table);
        let id: unknown = null;
        const chain = {
          select: () => chain,
          eq: (column: string, value: unknown) => {
            if (column === "id") id = value;
            return chain;
          },
          maybeSingle: async () => ({ data: byId(id), error: null }),
        };
        return chain;
      },
    };
    const ready = () =>
      readyTaskFolder({
        service: client as unknown as ServiceSupabase,
        orgId: "org-1",
        task,
        fetchImpl: google.fetch,
        now: NOW,
      });
    const path = (folderId: string) => {
      const names: string[] = [];
      let at = google.items.get(folderId);
      while (at) {
        names.unshift(at.name);
        at = at.parents[0] ? google.items.get(at.parents[0]) : undefined;
      }
      return names.join("/");
    };
    const made = () => google.called("POST", /^\/drive\/v3\/files$/).length;
    return { google, ready, path, made };
  }

  it("is made with everything above it, and opened with its link", async () => {
    const { google, ready, path } = await setUp();
    const { folderId, accountId } = await ready();
    expect(accountId).toBe("studio-account");
    expect(path(folderId)).toBe("MaxOff/Clients/Acme Studio/2026-12/22 - Brand reel");
    // The task's folder alone: nothing above it, where other clients' work is.
    expect([...google.shared]).toEqual([folderId]);
  });

  it("is used as it is the next time: nothing is made or shared again", async () => {
    const { google, ready, made } = await setUp();
    const first = await ready();
    const before = made();
    const asked = google.called("POST", /permissions$/).length;
    expect(await ready()).toEqual(first);
    expect(made()).toBe(before);
    expect(google.called("POST", /permissions$/)).toHaveLength(asked);
  });

  it("is made again, and shared again, when somebody removed it in Drive", async () => {
    const { google, ready, path, made } = await setUp();
    const first = await ready();
    const before = made();
    google.items.get(first.folderId)!.trashed = true;
    const again = await ready();
    expect(again.folderId).not.toBe(first.folderId);
    expect(path(again.folderId)).toBe("MaxOff/Clients/Acme Studio/2026-12/22 - Brand reel");
    expect(made()).toBe(before + 1);
    expect(google.shared.has(again.folderId)).toBe(true);
    // The old one is left where it is: MaxOff brings nothing back by itself.
    expect(google.items.get(first.folderId)?.trashed).toBe(true);
  });

  it("is made again from the first folder that is gone when one above it was removed", async () => {
    const { google, ready, path } = await setUp();
    const first = await ready();
    const month = google.items.get(first.folderId)!.parents[0]!;
    google.items.get(month)!.trashed = true;
    const again = await ready();
    expect(path(again.folderId)).toBe("MaxOff/Clients/Acme Studio/2026-12/22 - Brand reel");
    expect(google.items.get(again.folderId)!.parents[0]).not.toBe(month);
  });

  it("asks nothing of Google while Drive isn't connected", async () => {
    const google = new FakeDrive();
    const db = fakeDb({ account: null });
    await expect(
      readyTaskFolder({
        service: db.client as unknown as ServiceSupabase,
        orgId: "org-1",
        task,
        fetchImpl: google.fetch,
        now: NOW,
      }),
    ).rejects.toBeInstanceOf(DriveUnavailableError);
    expect(google.calls).toHaveLength(0);
  });
});
