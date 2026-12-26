import { describe, expect, it } from "vitest";

import { driveApp, canPasteDriveLinks, readDriveEnv } from "./env";
import { type CachedFolder, ensureTaskFolder, type FolderStore } from "./ensure";
import { todayIST } from "@/core/time";

import { folderName, type FolderStep, taskFolderName, taskFolderPath } from "./folders";
import {
  about,
  APP_SCOPE,
  consentUrl,
  createFolder,
  DRIVE_FILE_SCOPE,
  DRIVE_SCOPE,
  DriveApiError,
  DriveAuthError,
  exchangeCode,
  FOLDER_MIME,
  refreshAccess,
} from "./google";
import { decryptToken, encryptToken } from "./token-crypto";

const KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i)));
const OTHER_KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => 255 - i)));
const ROOT = { id: "root1", driveFolderId: "r1", name: "MaxOff" };
/** Drive's rename, never expected in a walk that renames nothing. */
const noRename = async () => {
  throw new Error("nothing should be renamed");
};
const NOW = new Date("2026-11-18T10:00:00Z");
const CLIENT = { clientId: "id", clientSecret: "sec" };

describe("the Drive settings", () => {
  const good = {
    GOOGLE_OAUTH_CLIENT_ID: "123-abc.apps.googleusercontent.com",
    GOOGLE_OAUTH_CLIENT_SECRET: "a-secret-value",
    DRIVE_TOKEN_KEY: KEY,
  };

  const main = {
    clientId: good.GOOGLE_OAUTH_CLIENT_ID,
    clientSecret: good.GOOGLE_OAUTH_CLIENT_SECRET,
  };

  it("is on with all three, and signs in with the main app", () => {
    expect(readDriveEnv(good)).toEqual({
      mode: "on",
      tokenKey: KEY,
      apps: { main, personal: null },
      connectWith: { app: "main", client: main },
      personalFaults: [],
      apiKey: null,
    });
  });

  it("pasting Drive links needs the key a link is looked at with, and Drive itself", () => {
    const key = "AIzaFakeFakeFakeFakeFakeFakeFakeFakeFake";
    expect(canPasteDriveLinks(good)).toBe(false);
    expect(canPasteDriveLinks({ ...good, GOOGLE_DRIVE_API_KEY: ` ${key}\n` })).toBe(true);
    expect(readDriveEnv({ ...good, GOOGLE_DRIVE_API_KEY: ` ${key}\n` })).toMatchObject({
      apiKey: key,
    });
    expect(canPasteDriveLinks({ GOOGLE_DRIVE_API_KEY: key })).toBe(false);
  });

  it.each([
    ["half pasted", "see the console"],
    ["the client id in its box", "9-own.apps.googleusercontent.com"],
    ["the client secret in its box", "GOCSPX-FakeFakeFakeFakeFakeFakeFake"],
  ])("a wrong key is none, and Settings names it: %s", (_, wrong) => {
    // Nothing is offered, rather than every link called private.
    const env = { ...good, GOOGLE_DRIVE_API_KEY: wrong };
    expect(canPasteDriveLinks(env)).toBe(false);
    expect(readDriveEnv(env)).toMatchObject({
      mode: "on",
      apiKey: null,
      personalFaults: ["GOOGLE_DRIVE_API_KEY"],
    });
  });

  it("the studio's own app without its key signs in all the same, and Settings names the key", () => {
    expect(
      readDriveEnv({
        ...good,
        GOOGLE_PERSONAL_CLIENT_ID: "9-own.apps.googleusercontent.com",
        GOOGLE_PERSONAL_CLIENT_SECRET: "its-own-secret",
      }),
    ).toMatchObject({
      connectWith: { app: "personal" },
      personalFaults: ["GOOGLE_DRIVE_API_KEY"],
    });
  });

  it("signs in with the studio's own app once both its values are here, and keeps the main one", () => {
    const own = { clientId: "9-own.apps.googleusercontent.com", clientSecret: "its-own-secret" };
    const env = readDriveEnv({
      ...good,
      GOOGLE_PERSONAL_CLIENT_ID: ` ${own.clientId}\n`,
      GOOGLE_PERSONAL_CLIENT_SECRET: own.clientSecret,
      GOOGLE_DRIVE_API_KEY: "AIzaFakeFakeFakeFakeFakeFakeFakeFakeFake",
    });
    expect(env).toMatchObject({
      mode: "on",
      apps: { main, personal: own },
      connectWith: { app: "personal", client: own },
      personalFaults: [],
    });
  });

  it("a half set up own app is named, and never turns Drive off", () => {
    const half = (values: Record<string, string>) => {
      const env = readDriveEnv({ ...good, ...values });
      expect(env).toMatchObject({
        mode: "on",
        apps: { main, personal: null },
        connectWith: { app: "main" },
      });
      return env.mode === "on" ? env.personalFaults : null;
    };
    const id = "9-own.apps.googleusercontent.com";
    expect(half({ GOOGLE_PERSONAL_CLIENT_ID: id })).toEqual(["GOOGLE_PERSONAL_CLIENT_SECRET"]);
    expect(half({ GOOGLE_PERSONAL_CLIENT_SECRET: "its-own-secret" })).toEqual([
      "GOOGLE_PERSONAL_CLIENT_ID",
    ]);
    // The two pasted into each other's box: both are named, as both have to be pasted again.
    expect(
      half({ GOOGLE_PERSONAL_CLIENT_ID: "its-own-secret", GOOGLE_PERSONAL_CLIENT_SECRET: id }),
    ).toEqual(["GOOGLE_PERSONAL_CLIENT_ID", "GOOGLE_PERSONAL_CLIENT_SECRET"]);
    expect(half({ GOOGLE_PERSONAL_CLIENT_ID: " ", GOOGLE_PERSONAL_CLIENT_SECRET: "" })).toEqual([]);
  });

  it("the studio's own app alone is not enough: connections made so far need the main one", () => {
    expect(
      readDriveEnv({
        GOOGLE_PERSONAL_CLIENT_ID: "9-own.apps.googleusercontent.com",
        GOOGLE_PERSONAL_CLIENT_SECRET: "its-own-secret",
        DRIVE_TOKEN_KEY: KEY,
      }).mode,
    ).toBe("off");
  });

  it("knows its two apps by name, and nothing else", () => {
    expect(["main", "personal", "later", "", null, undefined].map((app) => driveApp(app))).toEqual([
      "main",
      "personal",
      null,
      null,
      null,
      null,
    ]);
  });

  it("is not set up with none", () => {
    expect(readDriveEnv({})).toEqual({
      mode: "off",
      reason: "Google Drive is not set up for this environment.",
    });
  });

  it("names a bad or missing value, never prints it", () => {
    const result = readDriveEnv({ ...good, DRIVE_TOKEN_KEY: "c2hvcnQ=" });
    expect(result).toEqual({
      mode: "off",
      reason: "Google Drive settings are incomplete: DRIVE_TOKEN_KEY.",
    });
    const missing = readDriveEnv({ ...good, GOOGLE_OAUTH_CLIENT_SECRET: undefined });
    expect(missing.mode).toBe("off");
    expect(JSON.stringify(missing)).not.toContain(good.GOOGLE_OAUTH_CLIENT_ID);
  });
});

describe("the tokens at rest", () => {
  it("round-trips, and two encryptions of one token differ (fresh IV)", async () => {
    const a = await encryptToken("1//refresh-token", KEY);
    const b = await encryptToken("1//refresh-token", KEY);
    expect(a).toMatch(/^v1\.[\w-]+\.[\w-]+$/);
    expect(a).not.toBe(b);
    expect(a).not.toContain("refresh-token");
    expect(await decryptToken(a, KEY)).toBe("1//refresh-token");
  });

  it("refuses another key and a changed value", async () => {
    const sealed = await encryptToken("token", KEY);
    await expect(decryptToken(sealed, OTHER_KEY)).rejects.toThrow();
    const [version, iv, body] = sealed.split(".");
    // Change the body's first character: it never holds base64 padding bits, so the decoded
    // bytes always change (the old step looked at the last character to pick the replacement for
    // the second-to-last, and left about 1 random value in 64 unchanged).
    const flipped = `${body!.startsWith("A") ? "B" : "A"}${body!.slice(1)}`;
    expect(flipped).not.toBe(body);
    await expect(decryptToken(`${version}.${iv}.${flipped}`, KEY)).rejects.toThrow();
    await expect(decryptToken("plain-text", KEY)).rejects.toThrow("Not a stored Drive token");
  });
});

describe("the folder path", () => {
  it("is Clients / client / month / task for a client's task", () => {
    const path = taskFolderPath({
      client: { id: "c1", name: "Cafe Mocha" },
      today: "2026-11-10",
      task: { id: "t1", title: "Brand reel" },
    });
    expect(path.map((step) => step.name)).toEqual([
      "Clients",
      "Cafe Mocha",
      "2026-11",
      "10 - Brand reel",
    ]);
    expect(path.map((step) => step.kind)).toEqual(["clients", "client", "month", "task"]);
    // Keyed by ids and the month, never by names.
    expect(path[1]).toMatchObject({ clientId: "c1", taskId: null });
    expect(path[3]).toMatchObject({ clientId: null, month: null, taskId: "t1" });
  });

  it("is Internal / month / task without a client", () => {
    const path = taskFolderPath({
      client: null,
      today: "2026-01-10",
      task: { id: "t2", title: "Studio tidy" },
    });
    expect(path.map((step) => step.name)).toEqual(["Internal", "2026-01", "10 - Studio tidy"]);
  });

  it("starts the task folder with the IST day it is made (owner, 10 Dec 2026)", () => {
    expect(taskFolderName("2026-12-01", "Brand reel")).toBe("01 - Brand reel");
    expect(taskFolderName("2026-12-31", "  Reel / cut  ")).toBe("31 - Reel - cut");
    expect(taskFolderName("2026-12-09", "")).toBe("09 - Untitled");
    // The 120-character cap covers the whole name, prefix included.
    const long = taskFolderName("2026-12-10", "x".repeat(500));
    expect(long).toHaveLength(120);
    expect(long.startsWith("10 - xxx")).toBe(true);
    expect(long.endsWith("…")).toBe(true);
  });

  it("takes the day and month in IST, across the 18:30 UTC edge", () => {
    const at = (iso: string) =>
      taskFolderPath({
        client: null,
        today: todayIST(() => new Date(iso)),
        task: { id: "t", title: "Shoot" },
      }).map((step) => step.name);
    expect(at("2026-11-30T18:29:59Z")).toEqual(["Internal", "2026-11", "30 - Shoot"]);
    expect(at("2026-11-30T18:30:00Z")).toEqual(["Internal", "2026-12", "01 - Shoot"]);
  });

  it("refuses a malformed month", () => {
    expect(() =>
      taskFolderPath({ client: null, today: "2026-13-10", task: { id: "t", title: "x" } }),
    ).toThrow("Not a date");
  });

  it("names folders on one line, without slashes, never empty, never endless", () => {
    expect(folderName("  Reel / cut\n2  ")).toBe("Reel - cut 2");
    expect(folderName("   ")).toBe("Untitled");
    const long = folderName("x".repeat(500));
    expect(long).toHaveLength(120);
    expect(long.endsWith("…")).toBe(true);
  });
});

/** A fake Google: records each call and answers from a script. */
function fakeFetch(answers: Array<{ status: number; body: unknown }>) {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    const next = answers.shift();
    if (!next) throw new Error("no scripted answer");
    return new Response(JSON.stringify(next.body), { status: next.status });
  }) as typeof fetch;
  return { impl, calls };
}

describe("the Google calls", () => {
  it("asks for drive.file only, offline, with consent and the state", () => {
    const url = new URL(
      consentUrl({
        clientId: "id.apps.googleusercontent.com",
        scope: APP_SCOPE.main,
        redirectUri: "https://app.example/cb",
        state: "s1",
      }),
    );
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("scope")).toBe(DRIVE_FILE_SCOPE);
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("prompt")).toBe("select_account consent");
    expect(url.searchParams.get("state")).toBe("s1");
    expect(url.searchParams.get("redirect_uri")).toBe("https://app.example/cb");
  });

  it("exchanges a code for both tokens and their expiry", async () => {
    const google = fakeFetch([
      {
        status: 200,
        body: {
          access_token: "at",
          refresh_token: "rt",
          expires_in: 3599,
          scope: DRIVE_FILE_SCOPE,
        },
      },
    ]);
    const grant = await exchangeCode(
      google.impl,
      { code: "c", client: CLIENT, redirectUri: "https://app.example/cb" },
      NOW,
    );
    expect(grant).toEqual({
      accessToken: "at",
      refreshToken: "rt",
      expiresAt: new Date(NOW.getTime() + 3599_000),
      refreshEndsAt: null,
      scopes: [DRIVE_FILE_SCOPE],
    });
    const body = new URLSearchParams(String(google.calls[0]!.init!.body));
    expect(body.get("grant_type")).toBe("authorization_code");
    expect([body.get("client_id"), body.get("client_secret")]).toEqual(["id", "sec"]);
    expect(google.calls[0]!.url).toBe("https://oauth2.googleapis.com/token");
  });

  it("the studio's own app asks for the whole Drive", () => {
    expect(APP_SCOPE).toEqual({ main: DRIVE_FILE_SCOPE, personal: DRIVE_SCOPE });
    expect(DRIVE_SCOPE).toBe("https://www.googleapis.com/auth/drive");
  });

  it("keeps the day Google ends an access by itself, when it says so", async () => {
    const google = fakeFetch([
      {
        status: 200,
        body: { access_token: "at", refresh_token: "rt", refresh_token_expires_in: 604_800 },
      },
    ]);
    const grant = await exchangeCode(
      google.impl,
      { code: "c", client: CLIENT, redirectUri: "https://app.example/cb" },
      NOW,
    );
    expect(grant.refreshEndsAt).toEqual(new Date("2026-11-25T10:00:00Z"));
  });

  it("a refused refresh is a reconnect, not a crash", async () => {
    for (const body of [
      { error: "invalid_grant", error_description: "Token has been expired or revoked." },
      // The app that issued it was replaced, or deleted.
      { error: "unauthorized_client", error_description: "Unauthorized" },
      { error: "deleted_client", error_description: "The OAuth client was deleted." },
    ]) {
      const refused = refreshAccess(
        fakeFetch([{ status: 400, body }]).impl,
        { refreshToken: "rt", client: CLIENT },
        NOW,
      );
      await expect(refused).rejects.toBeInstanceOf(DriveAuthError);
      await expect(refused).rejects.toThrow(body.error_description);
    }
  });

  it("a wrong secret or an outage is not a reconnect", async () => {
    for (const [status, error] of [
      [401, "invalid_client"],
      [503, "temporarily_unavailable"],
    ] as const) {
      const failed = refreshAccess(
        fakeFetch([{ status, body: { error } }]).impl,
        { refreshToken: "rt", client: CLIENT },
        NOW,
      );
      await expect(failed).rejects.toBeInstanceOf(DriveApiError);
      await expect(failed).rejects.not.toBeInstanceOf(DriveAuthError);
    }
  });

  it("reads the account and its storage under drive.file", async () => {
    const google = fakeFetch([
      {
        status: 200,
        body: {
          user: { emailAddress: "studio@example.com", permissionId: "p123" },
          storageQuota: { limit: "2199023255552", usage: "1000" },
        },
      },
    ]);
    expect(await about(google.impl, "at")).toEqual({
      email: "studio@example.com",
      accountId: "p123",
      totalBytes: 2199023255552,
      usedBytes: 1000,
    });
    expect(new Headers(google.calls[0]!.init!.headers).get("authorization")).toBe("Bearer at");
  });

  it("makes a folder inside its parent, and tells a 401 from other failures", async () => {
    const google = fakeFetch([
      { status: 200, body: { id: "f1" } },
      { status: 401, body: {} },
      {
        status: 403,
        body: { error: { message: "The user's Drive storage quota has been exceeded." } },
      },
    ]);
    expect(await createFolder(google.impl, "at", { name: "Clients", parentId: "root1" })).toEqual({
      id: "f1",
    });
    expect(JSON.parse(String(google.calls[0]!.init!.body))).toEqual({
      name: "Clients",
      mimeType: FOLDER_MIME,
      parents: ["root1"],
    });
    await expect(
      createFolder(google.impl, "at", { name: "x", parentId: null }),
    ).rejects.toBeInstanceOf(DriveAuthError);
    const quota = createFolder(google.impl, "at", { name: "x", parentId: null });
    await expect(quota).rejects.toBeInstanceOf(DriveApiError);
  });
});

/** The folder cache in memory, keyed like `drive_folders`. */
function memoryStore() {
  const rows = new Map<string, CachedFolder & { parent: string | null; name: string }>();
  const key = (step: FolderStep, account: string) =>
    [account, step.kind, step.clientId, step.month, step.taskId].join("|");
  const store: FolderStore = {
    async find(step, account) {
      return rows.get(key(step, account)) ?? null;
    },
    async put(step, account, parent, driveFolderId) {
      const existing = rows.get(key(step, account));
      if (existing) return existing;
      const row = {
        id: `row${rows.size + 1}`,
        driveFolderId,
        parent: parent?.driveFolderId ?? null,
        name: step.name,
      };
      rows.set(key(step, account), row);
      return row;
    },
    async rename(folder, name) {
      for (const row of rows.values()) if (row.id === folder.id) row.name = name;
      return { ...folder, name };
    },
    async replace(folder, driveFolderId) {
      for (const row of rows.values()) if (row.id === folder.id) row.driveFolderId = driveFolderId;
      return { ...folder, driveFolderId };
    },
  };
  return { store, rows };
}

describe("making a task's folder", () => {
  it("leaves a filed task where it is, in the month it was first made (Q2)", async () => {
    const { store } = memoryStore();
    const made: string[] = [];
    const make = async (input: { name: string; parentId: string | null }) => {
      made.push(input.name);
      return { id: `m:${input.name}` };
    };
    const folder = {
      client: { id: "c1", name: "Cafe Mocha" },
      today: "2026-11-10",
      task: { id: "t1", title: "Brand reel" },
    };
    const first = await ensureTaskFolder({
      store,
      rename: noRename,
      make,
      accountId: "a",
      root: ROOT,
      folder,
    });
    const later = await ensureTaskFolder({
      store,
      rename: noRename,
      make,
      accountId: "a",
      root: ROOT,
      folder: { ...folder, today: "2026-12-03" },
    });
    expect(later).toEqual(first);
    // No December folder is made for a task filed in November.
    expect(made).toEqual(["Clients", "Cafe Mocha", "2026-11", "10 - Brand reel"]);
  });

  it("a cached folder deleted in Drive is made again before the task's folder goes in it (R3)", async () => {
    const { store } = memoryStore();
    const gone = new Set<string>();
    const made: { name: string; parentId: string | null }[] = [];
    const make = async (input: { name: string; parentId: string | null }) => {
      if (input.parentId && gone.has(input.parentId)) throw new Error("404");
      made.push(input);
      return { id: `m:${input.name}:${made.length}` };
    };
    const base = { client: null, today: "2026-12-10", task: { id: "t1", title: "First" } };
    await ensureTaskFolder({
      store,
      rename: noRename,
      make,
      accountId: "a",
      root: ROOT,
      folder: base,
    });
    const month = made.find((one) => one.name === "2026-12")!;
    gone.add(`m:2026-12:${made.indexOf(month) + 1}`);
    const remade: string[] = [];
    const second = await ensureTaskFolder({
      store,
      rename: noRename,
      make,
      accountId: "a",
      root: ROOT,
      folder: { ...base, task: { id: "t2", title: "Second" } },
      isGone: (error) => error instanceof Error && error.message === "404",
      remakeParent: async (parent) => {
        remade.push(parent.name);
        const fresh = await make({ name: parent.name, parentId: "m:Internal:1" });
        return store.replace(parent, fresh.id);
      },
    });
    expect(remade).toEqual(["2026-12"]);
    expect(made.at(-1)).toEqual({
      name: "10 - Second",
      parentId: made.at(-2) && `m:2026-12:${made.length - 1}`,
    });
    expect(second.name).toBe("10 - Second");
  });

  it("renames a renamed client's folder also when the task is already filed (Q3, review S7)", async () => {
    const { store, rows } = memoryStore();
    const make = async (input: { name: string; parentId: string | null }) => ({
      id: `f:${input.name}`,
    });
    const folder = {
      client: { id: "c1", name: "Cafe Mocha" },
      today: "2026-11-10",
      task: { id: "t1", title: "Brand reel" },
    };
    const filed = await ensureTaskFolder({
      store,
      rename: noRename,
      make,
      accountId: "a",
      root: ROOT,
      folder,
    });
    const renamed: string[] = [];
    const again = await ensureTaskFolder({
      store,
      make,
      rename: async ({ name }) => {
        renamed.push(name);
      },
      accountId: "a",
      root: ROOT,
      folder: { ...folder, client: { id: "c1", name: "Mocha & Co" } },
    });
    expect(again.driveFolderId).toBe(filed.driveFolderId);
    expect(renamed).toEqual(["Mocha & Co"]);
    expect([...rows.values()].map((row) => row.name)).toContain("Mocha & Co");
  });

  it("renames a renamed client's folder on the way past, keeping it (Q3)", async () => {
    const { store, rows } = memoryStore();
    const make = async (input: { name: string; parentId: string | null }) => ({
      id: `n:${input.name}`,
    });
    const folder = {
      client: { id: "c1", name: "Cafe Mocha" },
      today: "2026-11-10",
      task: { id: "t1", title: "Brand reel" },
    };
    await ensureTaskFolder({ store, rename: noRename, make, accountId: "a", root: ROOT, folder });
    const renamed: Array<{ folderId: string; name: string }> = [];
    const rename = async (input: { folderId: string; name: string }) => {
      renamed.push(input);
    };
    const next = await ensureTaskFolder({
      store,
      rename,
      make,
      accountId: "a",
      root: ROOT,
      folder: {
        ...folder,
        client: { id: "c1", name: "Cafe Mocha Roasters" },
        task: { id: "t2", title: "Menu" },
      },
    });
    expect(renamed).toEqual([{ folderId: "n:Cafe Mocha", name: "Cafe Mocha Roasters" }]);
    expect([...rows.values()].map((row) => row.name)).toContain("Cafe Mocha Roasters");
    expect(next.driveFolderId).toBe("n:10 - Menu");
    expect([...rows.values()].find((row) => row.driveFolderId === "n:10 - Menu")?.parent).toBe(
      "n:2026-11",
    );
  });

  const folder = {
    client: { id: "c1", name: "Cafe Mocha" },
    today: "2026-11-10",
    task: { id: "t1", title: "Brand reel" },
  };

  it("makes each missing folder inside the one before, once", async () => {
    const { store, rows } = memoryStore();
    const made: Array<{ name: string; parentId: string | null }> = [];
    const make = async (input: { name: string; parentId: string | null }) => {
      made.push(input);
      return { id: `g${made.length}` };
    };
    const task = await ensureTaskFolder({
      store,
      rename: noRename,
      make,
      accountId: "acct1",
      root: ROOT,
      folder,
    });
    expect(made).toEqual([
      { name: "Clients", parentId: "r1" },
      { name: "Cafe Mocha", parentId: "g1" },
      { name: "2026-11", parentId: "g2" },
      { name: "10 - Brand reel", parentId: "g3" },
    ]);
    expect(task.driveFolderId).toBe("g4");
    // Again: nothing new is made.
    await ensureTaskFolder({
      store,
      rename: noRename,
      make,
      accountId: "acct1",
      root: ROOT,
      folder,
    });
    expect(made).toHaveLength(4);
    // The client's next task reuses Clients, the client and the month.
    await ensureTaskFolder({
      store,
      rename: noRename,
      make,
      accountId: "acct1",
      root: ROOT,
      folder: { ...folder, task: { id: "t2", title: "Menu shoot" } },
    });
    expect(made.slice(4)).toEqual([{ name: "10 - Menu shoot", parentId: "g3" }]);
    expect(rows.size).toBe(5);
  });

  it("resumes after a stop half way, and another account gets its own folders", async () => {
    const { store } = memoryStore();
    let calls = 0;
    const failing = async (input: { name: string; parentId: string | null }) => {
      calls += 1;
      if (calls === 3) throw new DriveApiError("rate limited", 429);
      return { id: `h${calls}:${input.name}` };
    };
    await expect(
      ensureTaskFolder({
        store,
        rename: noRename,
        make: failing,
        accountId: "acct1",
        root: ROOT,
        folder,
      }),
    ).rejects.toThrow("rate limited");
    const made: string[] = [];
    const make = async (input: { name: string; parentId: string | null }) => {
      made.push(input.name);
      return { id: `k:${input.name}` };
    };
    await ensureTaskFolder({
      store,
      rename: noRename,
      make,
      accountId: "acct1",
      root: ROOT,
      folder,
    });
    expect(made).toEqual(["2026-11", "10 - Brand reel"]);
    await ensureTaskFolder({
      store,
      rename: noRename,
      make,
      accountId: "acct2",
      root: { id: "root2", driveFolderId: "r2", name: "MaxOff" },
      folder,
    });
    expect(made.slice(2)).toEqual(["Clients", "Cafe Mocha", "2026-11", "10 - Brand reel"]);
  });
});
