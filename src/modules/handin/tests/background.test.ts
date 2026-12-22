import { beforeEach, describe, expect, it, vi } from "vitest";

import { startHandinFile } from "../actions/background";
import * as repo from "../data/handin";

vi.mock("server-only", () => ({}));
vi.mock("@/core/permissions/server", () => ({ assertPermission: vi.fn(async () => undefined) }));
vi.mock("../data/handin", () => ({ startFile: vi.fn() }));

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
