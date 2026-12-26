import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DriveApiError } from "@/core/drive/google";
import { DriveDailyLimitError } from "@/core/drive/refusals";
import { UploadPolicyError } from "@/core/drive/resumable";
import type * as DriveServer from "@/core/drive/server";
import type * as UploadSession from "@/core/drive/upload-session";

/**
 * Starting a hand-in file (WORKFLOWS §5C): what Google answers decides whether it waits, is refused or is
 * failed; one that arrived damaged stays in Drive while it is sent again; one left out from elsewhere stays out;
 * and nobody is refused on an old count of the space.
 */
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

const openUploadSession = vi.fn();
const driveSetTrashed = vi.fn();
vi.mock("@/core/drive/upload-session", async (original) => ({
  ...(await original<typeof UploadSession>()),
  openUploadSession: (...args: unknown[]) => openUploadSession(...args) as unknown,
  driveSetTrashed: (...args: unknown[]) => driveSetTrashed(...args) as unknown,
}));
const refreshDriveQuota = vi.fn();
vi.mock("@/core/drive/server", async (original) => ({
  ...(await original<typeof DriveServer>()),
  refreshDriveQuota: (...args: unknown[]) => refreshDriveQuota(...args) as unknown,
}));

let called: string[];
/** What `handin_file_start` says, one call after the other. */
let starts: { outcome: string; file_id?: string; version: number }[];
/** The state of the row the page says it carries on with. */
let rowState: string;
/** The person's files of this size since the first ask, newest first, as the database lists them. */
let since: string | null;
let rows: ReturnType<typeof out>[];
const NOW = "2026-12-25T06:00:00.000Z";
const ago = (seconds: number) => new Date(Date.parse(NOW) - seconds * 1000).toISOString();
/** One of them, left out 10 seconds ago unless it says otherwise. */
const out = (
  more: Partial<{
    name: string;
    relative_path: string;
    on_behalf_of: string | null;
    state: string;
    left_out_at: string | null;
  }> = {},
) => ({
  name: "clip.mov",
  relative_path: "",
  on_behalf_of: null as string | null,
  state: "left_out",
  left_out_at: ago(10) as string | null,
  ...more,
});
const ANSWERS: Record<string, unknown> = {
  handin_session_get: [
    {
      name: "clip.mov",
      relative_path: "",
      size_bytes: 10,
      version: 2,
      account_sub: "acct-1",
      drive_parent_id: "task-folder",
    },
  ],
  handin_file_drive: [{ drive_name: "v2 - clip.mov" }],
};
const client = {
  async rpc(name: string) {
    called.push(name);
    if (name === "handin_file_start") return { data: starts.shift(), error: null };
    return { data: ANSWERS[name] ?? null, error: null };
  },
  from: () => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      gte: (_: string, from: string) => {
        since = from;
        return chain;
      },
      order: async () => ({ data: rows, error: null }),
      single: async () => ({
        data: { id: "task-1", org_id: "org-1", title: "Reel", client_id: null, clients: null },
        error: null,
      }),
      maybeSingle: async () => ({ data: { state: rowState }, error: null }),
    };
    return chain;
  },
};
vi.mock("@/core/db/server", () => ({ createServerSupabase: async () => client }));
vi.mock("@/core/db/service", () => ({ createServiceSupabase: () => client }));

const { DriveBusyError } = await import("@/core/drive/server");
const { startFile } = await import("../data/handin");

const start = (
  more: {
    name?: string;
    relativePath?: string;
    fileId?: string;
    askedBefore?: { memberId: string; msAgo: number };
  } = {},
) =>
  startFile({
    taskId: "task-1",
    name: "clip.mov",
    relativePath: "",
    size: 10,
    mimeType: null,
    onBehalfOf: null,
    ...more,
  });
const STARTED = { outcome: "start", file_id: "file-1", version: 2 };
const SESSION = {
  sessionUrl: "https://session",
  accountId: "acct-1",
  parentId: "folder",
  sealedSession: "sealed",
};

beforeEach(() => {
  called = [];
  starts = [STARTED];
  rowState = "uploading";
  rows = [];
  since = null;
  ANSWERS.handin_file_drive = [{ drive_name: "v2 - clip.mov", drive_file_id: null }];
  openUploadSession.mockReset().mockResolvedValue(SESSION);
  driveSetTrashed.mockReset();
  refreshDriveQuota.mockReset();
});

describe("starting a hand-in file", () => {
  it("opens its session", async () => {
    await expect(start()).resolves.toEqual({
      kind: "open",
      fileId: "file-1",
      version: 2,
      sessionUrl: "https://session",
      resumed: false,
    });
    expect(called).toContain("handin_session_set");
  });

  it.each([
    [
      "Google's daily limit",
      new DriveDailyLimitError(
        new DriveApiError("User rate limit exceeded.", 403, "userRateLimitExceeded"),
      ),
      "daily_limit",
    ],
    ["too many requests", new DriveApiError("Rate Limit Exceeded", 429), "busy"],
    ["an outage at Google", new DriveApiError("Backend Error", 503), "busy"],
    ["another file making the same folder", new DriveBusyError(), "busy"],
  ] as const)("waits for %s: still on its way, nothing marked failed", async (_, error, reason) => {
    openUploadSession.mockRejectedValue(error);
    await expect(start()).resolves.toEqual({ kind: "wait", fileId: "file-1", reason, version: 2 });
    expect(called).not.toContain("handin_file_failed");
    expect(called).not.toContain("handin_session_set");
    // Only the daily limit is told apart from a page that was closed: Mark done waits for it.
    expect(called.includes("handin_file_at_limit")).toBe(reason === "daily_limit");
  });

  it("refuses a file that can never go, and says which way", async () => {
    openUploadSession.mockRejectedValue(new UploadPolicyError("empty"));
    await expect(start()).resolves.toEqual({ kind: "refused", refused: "empty" });
    expect(called).toContain("handin_file_failed");
  });

  it("passes any other refusal on; the file is failed until it is asked for again, so it holds nothing up", async () => {
    const refusal = new DriveApiError("Invalid Value", 400, "invalid");
    openUploadSession.mockRejectedValue(refusal);
    await expect(start()).rejects.toBe(refusal);
    expect(called).toContain("handin_file_failed");
  });

  it("Google says the Drive is full: no space, and the database is told, who tells the Owner", async () => {
    openUploadSession.mockRejectedValue(
      new DriveApiError("The user's Drive storage quota…", 403, "storageQuotaExceeded"),
    );
    await expect(start()).resolves.toEqual({ kind: "refused", refused: "no_space" });
    expect(called).toContain("handin_file_no_room");
    expect(called).not.toContain("handin_session_set");
  });
});

describe("too big by an old count of the space", () => {
  const OLD = { outcome: "space_full", count_is_old: true, version: 2 };

  it("reads Google's count and asks again: there is room by now", async () => {
    starts = [OLD, STARTED];
    await expect(start()).resolves.toMatchObject({ kind: "open", fileId: "file-1" });
    expect(refreshDriveQuota).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ orgId: "org-1" }),
    );
  });

  it("or there really isn't", async () => {
    starts = [OLD, { outcome: "space_full", version: 2 }];
    await expect(start()).resolves.toEqual({ kind: "refused", refused: "no_space" });
  });

  it("Google doesn't answer: nobody is told the Drive is full; the page asks again by itself", async () => {
    starts = [OLD, STARTED];
    const silence = new DriveApiError("Backend Error", 503);
    refreshDriveQuota.mockRejectedValue(silence);
    await expect(start()).rejects.toBe(silence);
    expect(called).toEqual(["handin_file_start"]);
  });
});

describe("sent again after it arrived damaged", () => {
  it("nothing goes to Drive's trash yet: the damaged copy stays until the good one is in", async () => {
    starts = [{ outcome: "resume", file_id: "file-1", version: 2 }];
    ANSWERS.handin_file_drive = [{ drive_name: "v2 - clip.mov", drive_file_id: "bad-1" }];
    await expect(start({ fileId: "file-1" })).resolves.toMatchObject({ kind: "open" });
    expect(called).toContain("handin_session_set");
    expect(driveSetTrashed).not.toHaveBeenCalled();
  });
});

describe("a file left out from elsewhere", () => {
  it("isn't started again by the page that was sending it, or waiting to", async () => {
    rowState = "left_out";
    await expect(start({ fileId: "file-1" })).resolves.toEqual({
      kind: "refused",
      refused: "left_out",
    });
    expect(called).toEqual([]);
  });

  describe("before MaxOff's answer about it was here", () => {
    beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: Date.parse(NOW) }));
    afterEach(() => void vi.useRealTimers());
    /** Asked first 20 seconds ago, without an answer. */
    const again = (more: { name?: string; relativePath?: string; msAgo?: number } = {}) =>
      start({
        name: more.name ?? "clip.mov",
        relativePath: more.relativePath ?? "",
        askedBefore: { memberId: "me", msAgo: more.msAgo ?? 20_000 },
      });
    const STAYS_OUT = { kind: "refused", refused: "left_out" };

    it("asked once more: it doesn't become a new file", async () => {
      rows = [out()];
      await expect(again()).resolves.toEqual(STAYS_OUT);
      expect(called).toEqual([]);
      // The first ask may have been 20 seconds on its way: a row somewhat older than it still counts.
      expect(since).toBe(ago(50));
    });

    it("an hour later, on a phone that slept: the same", async () => {
      rows = [out({ left_out_at: ago(1800) })];
      await expect(again({ msAgo: 3_600_000 })).resolves.toEqual(STAYS_OUT);
      expect(since).toBe(ago(3630));
    });

    it.each([
      ["two spaces", "clip  final.mov", "clip final.mov"],
      ["an accent in two characters", "Cafe\u0301.mov", "Caf\u00e9.mov"],
      ["a Mac's narrow space, kept", "at 5.30\u202fPM.png", "at 5.30\u202fPM.png"],
      ["a Mac's narrow space, tidied", "at 5.30\u202fPM.png", "at 5.30 PM.png"],
    ])("a name the database tidies is the same file: %s", async (_, name, kept) => {
      rows = [out({ name: kept })];
      await expect(again({ name })).resolves.toEqual(STAYS_OUT);
    });

    it("another file of that size, or one for somebody else, says nothing of this one", async () => {
      rows = [
        out({ relative_path: "Day 1" }),
        out({ name: "clip2.mov" }),
        out({ on_behalf_of: "freelancer" }),
      ];
      await expect(again()).resolves.toMatchObject({ kind: "open" });
    });

    it("picked again after it was left out: that is a new file, whatever was lost since", async () => {
      // The one before it, left out seven seconds before the pick that is asked about now.
      rows = [out({ left_out_at: ago(27) })];
      await expect(again()).resolves.toMatchObject({ kind: "open" });
      // Its own row is there, on its way: carried on with.
      rows = [out({ state: "uploading", left_out_at: null }), out()];
      starts = [STARTED];
      await expect(again()).resolves.toMatchObject({ kind: "open" });
    });
  });

  it("carries on when nobody left it out", async () => {
    await expect(start({ fileId: "file-1" })).resolves.toMatchObject({ kind: "open" });
  });
});
