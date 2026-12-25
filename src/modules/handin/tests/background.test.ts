import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  failHandinFile,
  finishHandinFile,
  leaveOutHandinFile,
  reportHandinProgress,
  startHandinFile,
} from "../actions/background";
import * as repo from "../data/handin";

vi.mock("server-only", () => ({}));
vi.mock("@/core/permissions/server", () => ({
  assertPermission: vi.fn(async () => ({ id: KAVYA })),
}));
vi.mock("../data/handin", () => ({
  startFile: vi.fn(),
  reportProgress: vi.fn(),
  markFailed: vi.fn(),
  finishFile: vi.fn(async () => "done"),
  leaveOut: vi.fn(),
}));

const KAVYA = "11111111-1111-4111-8111-111111111111";
const ASHA = "22222222-2222-4222-8222-222222222222";

const FILE = {
  taskId: "7d5f1c3e-8a52-4b17-9a0e-3a3f1c9b2d10",
  name: "clip 🎬.mov",
  relativePath: "Day 1",
  size: 10,
  mimeType: "video/quicktime",
  onBehalfOf: null,
};

describe("a hand-in file's name (v7.5)", () => {
  beforeEach(() => {
    vi.mocked(repo.startFile).mockReset();
    vi.mocked(repo.startFile).mockResolvedValue({ kind: "already_added", fileId: "f", version: 1 });
  });

  it("goes to the database when every character is whole", async () => {
    await expect(startHandinFile(FILE)).resolves.toMatchObject({ kind: "already_added" });
    expect(repo.startFile).toHaveBeenCalledExactlyOnceWith(FILE);
  });

  it("asked again without an answer: the person signed in is who asked before", async () => {
    await startHandinFile({ ...FILE, askedMsAgo: 21_000 });
    expect(repo.startFile).toHaveBeenCalledExactlyOnceWith({
      ...FILE,
      askedBefore: { memberId: KAVYA, msAgo: 21_000 },
    });
  });

  it("is refused on its own row, before the database, when it can't be saved", async () => {
    const half = "🎬".slice(0, 1);
    for (const change of [
      { name: `clip${half}.mov` },
      { name: "clip\u0000.mov" },
      { relativePath: `Day 1${half}` },
    ]) {
      await expect(startHandinFile({ ...FILE, ...change })).resolves.toEqual({
        kind: "refused",
        refused: "bad_name",
      });
    }
    expect(repo.startFile).not.toHaveBeenCalled();
  });
});

describe("whose files they are (v5.5: the next person to sign in on a shared laptop)", () => {
  const fileId = "9a5f1c3e-8a52-4b17-9a0e-3a3f1c9b2d10";
  const calls = [
    ["start", startHandinFile, FILE, "startFile"],
    ["progress", reportHandinProgress, { fileId, bytes: 5 }, "reportProgress"],
    ["fail", failHandinFile, { fileId, reason: "gave_up" }, "markFailed"],
    ["finish", finishHandinFile, { fileId, driveFileId: "abc", localMd5: null }, "finishFile"],
    ["leave out", leaveOutHandinFile, { fileId, onBehalfOf: null }, "leaveOut"],
  ] as const;

  it.each(calls)("%s: not for somebody else's session", async (_, run, input, asks) => {
    vi.mocked(repo[asks]).mockClear();
    await expect(run({ ...input, viewerId: ASHA })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(repo[asks]).not.toHaveBeenCalled();
    await run({ ...input, viewerId: KAVYA });
    expect(repo[asks]).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(vi.mocked(repo[asks]).mock.calls)).not.toContain(KAVYA);
  });
});
