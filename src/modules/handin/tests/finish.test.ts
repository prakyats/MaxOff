import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A left-out hand-in file and Drive's trash (v5.0, owner 18 and 19 Dec 2026): Google says what a file is
 * before MaxOff puts it away or brings it back. It must be a file (never a folder) with the name,
 * the size and the folder of the row; anything else moves nothing and reads "check Drive".
 *
 * Google is a small fake here, so what is proved is what reaches it: no `PATCH`, nothing changed.
 */
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/core/observability/capture", () => ({ captureException: vi.fn() }));

const FOLDER = "application/vnd.google-apps.folder";
const TASK_FOLDER = "task-folder";
const NAME = "v1 - clip.mov";
const SESSION =
  "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=s1";

type InDrive = {
  name: string;
  /** What its upload said of it; a file put there by hand has none, or somebody's own words. */
  description?: string;
  size?: string;
  mimeType: string;
  parents: string[];
  trashed: boolean;
};
let drive: Record<string, InDrive>;
/** The changes Google was asked for: "trash <id>", "restore <id>" or "cancel". */
let changed: string[];
/** Every call that reached Google, looks included. */
let calls = 0;
let googleDown = false;
/** What the upload session answers: the finished file's id, still open, or not known any more. */
let session: string | "open" | "forgotten";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

const googleFetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(input));
  calls += 1;
  if (googleDown) return json({}, 503);
  if (url.pathname.startsWith("/upload/")) {
    if (init?.method === "DELETE") {
      changed.push("cancel");
      return new Response(null, { status: 204 });
    }
    if (session === "forgotten") return json({}, 404);
    return session === "open" ? new Response(null, { status: 308 }) : json({ id: session });
  }
  const id = decodeURIComponent(/\/drive\/v3\/files\/([^/?]+)$/.exec(url.pathname)?.[1] ?? "");
  if (!id) {
    // files.list, as MaxOff asks for a left-out file: its name, in its folder, not in the trash.
    const [, name, parent] =
      /^name = '(.*)' and '(.*)' in parents and trashed = false$/.exec(
        url.searchParams.get("q") ?? "",
      ) ?? [];
    const files = Object.entries(drive)
      .filter(([, f]) => f.name === name && f.parents.includes(parent!) && !f.trashed)
      .map(([found, f]) => ({
        id: found,
        size: f.size,
        ...(url.searchParams.get("fields")?.includes("description")
          ? { description: f.description }
          : {}),
      }));
    return json({ files });
  }
  const file = drive[id];
  if (!file) return json({}, 404);
  if (init?.method === "PATCH") {
    const { trashed } = JSON.parse(String(init.body)) as { trashed: boolean };
    file.trashed = trashed;
    changed.push(`${trashed ? "trash" : "restore"} ${id}`);
    return json({ id });
  }
  return json({ id, md5Checksum: "a".repeat(32), ...file });
}) as typeof fetch;

/** The hand-in row, and what the database functions do to it (migrations 20261218142854, …42809,
 * 20261222120703). */
let row: Record<string, unknown>;
/** Drive ids recorded for something else: a pasted link's copy, another upload (v5.5). */
let recordedElsewhere: string[];
/** What `handin_versions` answers (the read's own test). */
let read: unknown;

const client = {
  async rpc(name: string, args: Record<string, unknown> = {}) {
    if (name === "handin_session_get") return { data: [{ ...row }], error: null };
    if (name === "handin_file_drive") return { data: [{ ...row }], error: null };
    if (name === "handin_file_failed") row = { ...row, state: "failed", reason: args.p_reason };
    if (name === "handin_file_done") {
      row = { ...row, state: "done", drive_file_id: args.p_drive_file_id };
      return { data: "done", error: null };
    }
    if (name === "handin_left_out_finished") {
      if (row.trashed_at || row.cleanup === "trash" || row.cleanup === "untrash") {
        return { data: false, error: null };
      }
      row = { ...row, drive_file_id: row.drive_file_id ?? args.p_drive_file_id, cleanup: "trash" };
      return { data: true, error: null };
    }
    if (name === "handin_cleanup_done" && row.cleanup) {
      const error = args.p_error;
      if (args.p_ok) {
        const trashed_at = row.cleanup === "trash" ? "now" : null;
        row = { ...row, trashed_at, cleanup: null, error: null };
      } else if (error === "gone") row = { ...row, cleanup: null, trashed_at: null, error };
      else row = { ...row, cleanup: row.cleanup === "untrash" ? null : row.cleanup, error };
    }
    if (name === "drive_ids_elsewhere") {
      const asked = args.p_ids as string[];
      return { data: asked.filter((id) => recordedElsewhere.includes(id)), error: null };
    }
    if (name === "handin_versions") return { data: read, error: null };
    return { data: null, error: null };
  },
  from(table: string) {
    const chain = {
      select: () => chain,
      eq: () => chain,
      single: async () => ({
        data: table === "tasks" ? { org_id: "org-1" } : { ...row },
        error: null,
      }),
      maybeSingle: async () => ({
        data: {
          org_id: "org-1",
          google_sub: "acct-1",
          refresh_token_encrypted: sealed.refresh,
          access_token_encrypted: sealed.access,
          token_expires_at: "2099-01-01T00:00:00Z",
          root_folder_id: "root-1",
        },
        error: null,
      }),
    };
    return chain;
  },
};
vi.mock("@/core/db/server", () => ({ createServerSupabase: async () => client }));
vi.mock("@/core/db/service", () => ({ createServiceSupabase: () => client }));

const KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i)));
vi.stubEnv("GOOGLE_OAUTH_CLIENT_ID", "id.apps.googleusercontent.com");
vi.stubEnv("GOOGLE_OAUTH_CLIENT_SECRET", "a-secret-value");
vi.stubEnv("DRIVE_TOKEN_KEY", KEY);
vi.stubGlobal("fetch", googleFetch);
const { encryptToken } = await import("@/core/drive/token-crypto");
const sealed = {
  refresh: await encryptToken("refresh-1", KEY),
  access: await encryptToken("access-1", KEY),
  session: await encryptToken(SESSION, KEY),
};

const { finishFile, leaveOut, putBack, readHandin, retryCleanup } = await import("../data/handin");

function file(name = NAME): InDrive {
  return {
    name,
    description: "Handed in on MaxOff: http://localhost:3000/tasks/task-1 (v1)",
    size: "10",
    mimeType: "video/quicktime",
    parents: [TASK_FOLDER],
    trashed: false,
  };
}
/** The same file, put in the task's folder by hand: the studio's own Google app sees it too (ADR-0020). */
const byHand = (description?: string): InDrive => ({
  name: NAME,
  ...(description ? { description } : {}),
  size: "10",
  mimeType: "video/quicktime",
  parents: [TASK_FOLDER],
  trashed: false,
});
const folder = (name: string, parent: string): InDrive => ({
  name,
  mimeType: FOLDER,
  parents: [parent],
  trashed: false,
});
/** What else may be in reach, each one thing away from the row: by its name or its folder… */
const apart = (): Record<string, InDrive> => ({
  elsewhere: { ...file(), parents: ["another-task"] },
  renamed: file("v1 - final.mov"),
  [TASK_FOLDER]: folder("19 - Brand reel", "month"),
});
/** … or beside it, under its very name. */
const longer = { ...file(), size: "11" };
const sameNameFolder = folder(NAME, TASK_FOLDER);
const others = (): Record<string, InDrive> => ({
  ...apart(),
  longer: { ...longer },
  "a-folder": { ...sameNameFolder },
});
/** The recorded id itself, renamed or moved in Drive by hand… */
const CHANGED_BY_HAND = [
  ["in another folder", "elsewhere"],
  ["with another name", "renamed"],
] as const;
/** … and what the id can never be. */
const NEVER_THE_FILE = [
  ["of another size", "longer"],
  ["a folder", "a-folder"],
  ["the task's own folder", TASK_FOLDER],
] as const;
const NOT_THIS_FILE = [...CHANGED_BY_HAND, ...NEVER_THE_FILE] as const;
const ANY_OTHER_ID = [...NOT_THIS_FILE, ["nothing Google shows", "deleted"]] as const;

beforeEach(() => {
  googleDown = false;
  changed = [];
  calls = 0;
  session = "open";
  recordedElsewhere = [];
  drive = { mine: file() };
  row = {
    id: "file-1",
    org_id: "org-1",
    task_id: "task-1",
    state: "left_out",
    size_bytes: 10,
    account_sub: "acct-1",
    drive_parent_id: TASK_FOLDER,
    drive_name: NAME,
    drive_file_id: null,
    session_uri_encrypted: null,
    cancel_session_encrypted: null,
    cleanup: null,
    trashed_at: null,
    error: null,
  };
});

const finish = (driveFileId: string) =>
  finishFile({ fileId: "file-1", driveFileId, localMd5: null });

describe("a finish call for a file already left out", () => {
  it("puts the file away once it is found in its folder", async () => {
    await expect(finish("mine")).resolves.toBe("failed");
    expect(changed).toEqual(["trash mine"]);
    expect(row).toMatchObject({ drive_file_id: "mine", cleanup: null, trashed_at: "now" });
    // Once: a second call finds it settled.
    await finish("mine");
    expect(changed).toEqual(["trash mine"]);
  });

  it.each(ANY_OTHER_ID)("finds its own file beside others: %s", async (_, id) => {
    drive = { ...apart(), mine: file() };
    await finish(id);
    expect(changed).toEqual(["trash mine"]);
    expect(row.drive_file_id).toBe("mine");
  });

  it.each(ANY_OTHER_ID)(
    "moves nothing when its own file is not in the folder: %s",
    async (_, id) => {
      drive = apart();
      await expect(finish(id)).resolves.toBe("failed");
      expect(changed).toEqual([]);
      expect(row).toMatchObject({ drive_file_id: null, trashed_at: null });
    },
  );

  it.each([
    ["two files carry its name", () => ({ mine: file(), twin: file() })],
    ["the one there has another size", () => ({ longer })],
    ["the one there is a folder", () => ({ "a-folder": sameNameFolder })],
  ])("moves nothing when %s", async (_, held) => {
    drive = held();
    await finish("mine");
    await finish("a-folder");
    expect(changed).toEqual([]);
    expect(row).toMatchObject({ drive_file_id: null, trashed_at: null });
  });

  it("never takes a file recorded for something else: the same clip, copied from a pasted link", async () => {
    // A cut-off upload left out, and the same clip in the task's folder by the link: same name, same size.
    drive = { pasted: file() };
    recordedElsewhere = ["pasted"];
    await expect(finish("mine")).resolves.toBe("failed");
    await finish("pasted");
    expect(changed).toEqual([]);
    expect(row).toMatchObject({ drive_file_id: null, trashed_at: null });
    // Its own beside it is still found.
    drive = { pasted: file(), mine: file() };
    await finish("mine");
    expect(changed).toEqual(["trash mine"]);
  });

  it("nor when its upload is stopped by the Leave out itself", async () => {
    row = { ...row, cleanup: "cancel", cancel_session_encrypted: sealed.session };
    drive = { pasted: file() };
    recordedElsewhere = ["pasted"];
    await finish("mine");
    expect(changed).toEqual(["cancel"]);
    expect(row).toMatchObject({ drive_file_id: null, cleanup: null, error: null });
  });

  it.each([
    ["without a word", undefined],
    ["with somebody's own words", "Asha's copy, handed in on MaxOff: see the task"],
  ])("never takes a file put there by hand for its own: %s", async (_, words) => {
    drive = { "by-hand": byHand(words) };
    await finish("by-hand");
    expect(changed).toEqual([]);
    expect(row).toMatchObject({ drive_file_id: null, trashed_at: null, error: null });
    // Beside it, its own is still found, and only that one is put away.
    drive = { "by-hand": byHand(words), mine: file() };
    await finish("mine");
    expect(changed).toEqual(["trash mine"]);
    expect(row).toMatchObject({ drive_file_id: "mine", trashed_at: "now" });
  });

  it("stops an upload still open and keeps nothing, when only a file put there by hand is in its folder", async () => {
    row = { ...row, cleanup: "cancel", cancel_session_encrypted: sealed.session };
    drive = { "by-hand": byHand() };
    await expect(leaveOut("file-1", null)).resolves.toEqual({ step: "cancel", ok: true });
    expect(changed).toEqual(["cancel"]);
    expect(row).toMatchObject({ drive_file_id: null, cleanup: null, trashed_at: null });
  });

  it("does the Leave out's own step first when it is still owed: the session says which file", async () => {
    row = { ...row, cleanup: "cancel", cancel_session_encrypted: sealed.session };
    drive = { ...others(), mine: file() };
    session = "mine";
    await finish("a-folder");
    expect(changed).toEqual(["trash mine"]);
    expect(row).toMatchObject({ drive_file_id: "mine", cleanup: null, trashed_at: "now" });
  });

  it('stops an upload still open, and says "check Drive" when its folder cannot tell', async () => {
    row = { ...row, cleanup: "cancel", cancel_session_encrypted: sealed.session };
    drive = { mine: file(), twin: file() };
    await finish("mine");
    expect(changed).toEqual(["cancel"]);
    expect(row).toMatchObject({ cleanup: "cancel", error: "check_drive", trashed_at: null });
  });

  it("does not even ask when no upload was ever opened for it", async () => {
    row.drive_parent_id = null;
    await expect(finish("mine")).resolves.toBe("failed");
    expect(calls).toBe(0);
    expect(row).toMatchObject({ drive_file_id: null, cleanup: null, trashed_at: null });
  });

  it("decides nothing when Google cannot be asked", async () => {
    googleDown = true;
    await expect(finish("mine")).rejects.toThrow();
    expect(changed).toEqual([]);
    expect(row).toMatchObject({ drive_file_id: null, cleanup: null, error: null });
  });
});

describe("a finish call for a file still on its way", () => {
  it("is recorded when Google shows a file of its size in its folder, never a folder", async () => {
    row = { ...row, state: "uploading", size_bytes: 0 };
    drive = { "a-folder": sameNameFolder };
    await expect(finish("a-folder")).resolves.toBe("failed");
    expect(row).toMatchObject({ state: "failed", reason: "unreadable", drive_file_id: null });

    row = { ...row, state: "uploading", size_bytes: 10 };
    drive = { mine: file() };
    await expect(finish("mine")).resolves.toBe("done");
    expect(row).toMatchObject({ state: "done", drive_file_id: "mine" });
  });

  describe("which file it is, Google says (v5.5)", () => {
    beforeEach(() => {
      row = { ...row, state: "uploading", session_uri_encrypted: sealed.session };
      drive = { ...others(), twin: file(), mine: file() };
      session = "mine";
    });

    it("asks its own upload and the file together, and records it", async () => {
      await expect(finish("mine")).resolves.toBe("done");
      expect(row).toMatchObject({ state: "done", drive_file_id: "mine" });
      expect(calls).toBe(2);
    });

    it.each([...ANY_OTHER_ID, ["just like it", "twin"] as const])(
      "records the upload's own file when it is asked with one that is %s",
      async (_, id) => {
        await expect(finish(id)).resolves.toBe("done");
        expect(row).toMatchObject({ state: "done", drive_file_id: "mine" });
      },
    );

    it.each(["forgotten", "open"])(
      "takes the browser's id only for the row's own file when its upload is %s",
      async (state) => {
        session = state;
        for (const [, id] of ANY_OTHER_ID) {
          row = { ...row, state: "uploading", reason: null };
          await expect(finish(id)).resolves.toBe("failed");
          expect(row).toMatchObject({ state: "failed", reason: "unreadable", drive_file_id: null });
        }
        row = { ...row, state: "uploading" };
        await expect(finish("mine")).resolves.toBe("done");
        expect(row).toMatchObject({ state: "done", drive_file_id: "mine" });
      },
    );

    it("decides nothing when Google cannot be asked", async () => {
      googleDown = true;
      await expect(finish("mine")).rejects.toThrow();
      expect(row).toMatchObject({ state: "uploading", drive_file_id: null });
    });
  });
});

describe("the trash step itself, whoever asks for it", () => {
  beforeEach(() => {
    drive = { ...others(), mine: file() };
  });

  it.each(NOT_THIS_FILE)("never puts away an id that is %s (Try again)", async (_, id) => {
    row = { ...row, drive_file_id: id, cleanup: "trash" };
    await expect(retryCleanup("file-1", null)).resolves.toEqual({
      step: "trash",
      ok: false,
      checkDrive: true,
    });
    expect(changed).toEqual([]);
    // Still owed and still refused, however often it is asked for.
    expect(row).toMatchObject({ cleanup: "trash", error: "check_drive", trashed_at: null });
    await retryCleanup("file-1", null);
    expect(changed).toEqual([]);
  });

  it("does it for the file that is this one (Leave out, Try again)", async () => {
    row = { ...row, drive_file_id: "mine", cleanup: "trash" };
    await expect(leaveOut("file-1", null)).resolves.toEqual({ step: "trash", ok: true });
    expect(changed).toEqual(["trash mine"]);
  });

  it("has nothing to do for a file Drive no longer has: it says so, and nothing is owed", async () => {
    row = { ...row, drive_file_id: "deleted", cleanup: "trash" };
    await expect(leaveOut("file-1", null)).resolves.toEqual({
      step: "trash",
      ok: false,
      gone: true,
    });
    expect(row).toMatchObject({ state: "left_out", cleanup: null, trashed_at: null });
    row = { ...row, cleanup: "untrash", trashed_at: "earlier" };
    await expect(putBack("file-1", null)).resolves.toEqual({
      step: "untrash",
      ok: false,
      gone: true,
    });
    expect(row).toMatchObject({ state: "left_out", cleanup: null, trashed_at: null });
    expect(changed).toEqual([]);
  });

  it("does not call a file gone when another Google account is connected now", async () => {
    row = { ...row, account_sub: "acct-0", drive_file_id: "deleted" };
    row = { ...row, cleanup: "untrash", trashed_at: "earlier" };
    await expect(putBack("file-1", null)).resolves.toEqual({
      step: "untrash",
      ok: false,
      checkDrive: true,
    });
    expect(row).toMatchObject({ cleanup: null, trashed_at: "earlier" });
  });

  it("puts back the file that is this one", async () => {
    drive.mine!.trashed = true;
    row = { ...row, drive_file_id: "mine", cleanup: "untrash", trashed_at: "earlier" };
    await expect(putBack("file-1", null)).resolves.toEqual({ step: "untrash", ok: true });
    expect(changed).toEqual(["restore mine"]);
  });

  // Bringing a file back takes nothing away, and the id is Google's own: with the recorded size it is
  // this file, whatever somebody did to it in Drive. It was refused for good before (advisor, 22 Dec).
  it.each(CHANGED_BY_HAND)("brings back this file when it is %s now", async (_, id) => {
    drive[id]!.trashed = true;
    row = { ...row, drive_file_id: id, cleanup: "untrash", trashed_at: "earlier" };
    await expect(putBack("file-1", null)).resolves.toEqual({ step: "untrash", ok: true });
    expect(changed).toEqual([`restore ${id}`]);
  });

  it.each(NEVER_THE_FILE)("never brings back an id that is %s", async (_, id) => {
    row = { ...row, drive_file_id: id, cleanup: "untrash", trashed_at: "earlier" };
    const outcome = await putBack("file-1", null);
    expect(outcome).toEqual({ step: "untrash", ok: false, checkDrive: true });
    expect(changed).toEqual([]);
    // Left out as before the tap, so Put back can be tapped again; nothing is owed.
    expect(row).toMatchObject({ cleanup: null, trashed_at: "earlier", error: "check_drive" });
  });

  it("leaves a file Drive refused to bring back as it was, for another Put back", async () => {
    drive.mine!.trashed = true;
    row = { ...row, drive_file_id: "mine", cleanup: "untrash", trashed_at: "earlier" };
    googleDown = true;
    await expect(putBack("file-1", null)).resolves.toEqual({ step: "untrash", ok: false });
    expect(row).toMatchObject({ cleanup: null, trashed_at: "earlier" });
    googleDown = false;
    row.cleanup = "untrash";
    await expect(putBack("file-1", null)).resolves.toEqual({ step: "untrash", ok: true });
    expect(changed).toEqual(["restore mine"]);
  });

  it("keeps the step for Try again when Google cannot be asked", async () => {
    googleDown = true;
    row = { ...row, drive_file_id: "mine", cleanup: "trash" };
    const outcome = await leaveOut("file-1", null);
    expect(outcome).toEqual({ step: "trash", ok: false });
    expect(row.error).not.toBe("check_drive");
    googleDown = false;
    await expect(retryCleanup("file-1", null)).resolves.toEqual({ step: "trash", ok: true });
  });
});

describe("what the read says of a left-out file", () => {
  const raw = (facts: Record<string, unknown>) => ({
    versions: [
      { version: 1, files: [{ id: "f", state: "left_out", size: 1, bytes: 1, ...facts }] },
    ],
  });
  it.each([
    ["ended with nothing in Drive: gone", { cleanup: null, cleanup_failed: true }, true],
    [
      "refused, still in the trash",
      { cleanup: null, cleanup_failed: true, trashed_at: "2026-12-22T10:00:00Z" },
      false,
    ],
    ["a refused trash still owed", { cleanup: "trash", cleanup_failed: true }, false],
    ["stopped while uploading, nothing kept", { cleanup: null, cleanup_failed: false }, false],
    ["a failed upload", { state: "failed", cleanup: null, cleanup_failed: true }, false],
  ])("%s", async (_, facts, gone) => {
    read = raw(facts);
    const { versions } = await readHandin("task-1");
    expect(versions[0]!.files[0]!.gone).toBe(gone);
  });
});
