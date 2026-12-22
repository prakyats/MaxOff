import { beforeEach, describe, expect, it, vi } from "vitest";

import { DriveApiError } from "@/core/drive/google";
import { DriveDailyLimitError } from "@/core/drive/refusals";
import { UploadPolicyError } from "@/core/drive/resumable";
import type * as UploadSession from "@/core/drive/upload-session";

/**
 * Starting a hand-in file when Google takes no new one for now (WORKFLOWS §5C): the page is told to
 * wait, the file stays on its way, and nothing is marked failed.
 */
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

const openUploadSession = vi.fn();
vi.mock("@/core/drive/upload-session", async (original) => ({
  ...(await original<typeof UploadSession>()),
  openUploadSession: (...args: unknown[]) => openUploadSession(...args) as unknown,
}));

let called: string[];
const ANSWERS: Record<string, unknown> = {
  handin_file_start: { outcome: "start", file_id: "file-1", version: 2 },
  handin_session_get: [
    { name: "clip.mov", relative_path: "", size_bytes: 10, version: 2, account_sub: "acct-1" },
  ],
  handin_file_drive: [{ drive_name: "v2 - clip.mov" }],
};
const client = {
  async rpc(name: string) {
    called.push(name);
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
    };
    return chain;
  },
};
vi.mock("@/core/db/server", () => ({ createServerSupabase: async () => client }));
vi.mock("@/core/db/service", () => ({ createServiceSupabase: () => client }));

const { DriveBusyError } = await import("@/core/drive/server");
const { startFile } = await import("../data/handin");

const start = (more: { fileId?: string } = {}) =>
  startFile({
    ...more,
    taskId: "task-1",
    name: "clip.mov",
    relativePath: "",
    size: 10,
    mimeType: null,
    onBehalfOf: null,
  });

beforeEach(() => {
  called = [];
  openUploadSession.mockReset();
});

describe("starting a hand-in file", () => {
  it("opens its session", async () => {
    openUploadSession.mockResolvedValue({
      sessionUrl: "https://session",
      accountId: "acct-1",
      parentId: "folder",
      sealedSession: "sealed",
    });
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
  });

  it("asked for again after a wait: carried on with, unless it was left out meanwhile", async () => {
    const file = (ANSWERS["handin_session_get"] as { state?: string }[])[0]!;
    openUploadSession.mockRejectedValue(new DriveApiError("Backend Error", 503));
    file.state = "uploading";
    await expect(start({ fileId: "file-1" })).resolves.toMatchObject({ kind: "wait" });
    expect(called).toContain("handin_file_start");

    called = [];
    file.state = "left_out";
    await expect(start({ fileId: "file-1" })).resolves.toEqual({
      kind: "refused",
      refused: "left_out",
    });
    // Asked as the person who added it, and nothing made anew.
    expect(called).toEqual(["handin_progress", "handin_session_get"]);
    delete file.state;
  });

  it("refuses a file that can never go, and says which way", async () => {
    openUploadSession.mockRejectedValue(new UploadPolicyError("empty"));
    await expect(start()).resolves.toEqual({ kind: "refused", refused: "empty" });
    expect(called).toContain("handin_file_failed");
  });

  it("passes any other refusal on, as before", async () => {
    const refusal = new DriveApiError("Invalid Value", 400, "invalid");
    openUploadSession.mockRejectedValue(refusal);
    await expect(start()).rejects.toBe(refusal);
  });
});
