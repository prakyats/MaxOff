import { beforeEach, describe, expect, it, vi } from "vitest";

import { DriveApiError } from "@/core/drive/google";
import { DriveDailyLimitError } from "@/core/drive/refusals";
import { UploadPolicyError } from "@/core/drive/resumable";
import type * as DriveServer from "@/core/drive/server";
import type * as UploadSession from "@/core/drive/upload-session";

/**
 * Starting a hand-in file (WORKFLOWS §5C): what Google answers decides whether it waits, is refused or is
 * failed; one that arrived damaged is put away before it is sent again; one left out from elsewhere stays out;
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
const { NotTheRecordedFileError } = await import("@/core/drive/upload-session");
const { startFile } = await import("../data/handin");

const start = (more: { fileId?: string } = {}) =>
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
  const OLD = { outcome: "space_old", version: 2 };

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
  beforeEach(() => {
    starts = [{ outcome: "resume", file_id: "file-1", version: 2 }];
    ANSWERS.handin_file_drive = [{ drive_name: "v2 - clip.mov", drive_file_id: "bad-1" }];
  });

  it("the damaged copy goes to Drive's trash before a new one is sent", async () => {
    const order: string[] = [];
    driveSetTrashed.mockImplementation(async () => void order.push("trash"));
    openUploadSession.mockImplementation(async () => {
      order.push("open");
      return SESSION;
    });
    await expect(start({ fileId: "file-1" })).resolves.toMatchObject({ kind: "open" });
    expect(order).toEqual(["trash", "open"]);
    expect(driveSetTrashed).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        driveFileId: "bad-1",
        trashed: true,
        recorded: { name: "v2 - clip.mov", sizeBytes: 10, parentId: "task-folder" },
      }),
    );
  });

  it("removed or moved by somebody since: it stays as it is, and the new one is sent", async () => {
    driveSetTrashed.mockRejectedValue(new NotTheRecordedFileError(true));
    await expect(start()).resolves.toMatchObject({ kind: "open" });
  });

  it("Google is busy: it waits, and the copy is put away the next time", async () => {
    driveSetTrashed.mockRejectedValue(new DriveApiError("Backend Error", 503));
    await expect(start()).resolves.toMatchObject({ kind: "wait", reason: "busy" });
    expect(openUploadSession).not.toHaveBeenCalled();
    expect(called).not.toContain("handin_session_set");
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

  it("carries on when nobody left it out", async () => {
    await expect(start({ fileId: "file-1" })).resolves.toMatchObject({ kind: "open" });
  });
});
