import { describe, expect, it } from "vitest";

import {
  cleanRelativePath,
  ensureSubfolders,
  fileFacts,
  finishedFileProblem,
  isRecordedFile,
  isStillThatFile,
  type SubfolderStore,
} from "./resumable";

describe("the folder path a browser reports", () => {
  it("is cleaned part by part, never climbs, at most 8 levels", () => {
    expect(cleanRelativePath("Day 1/CAM A")).toBe("Day 1/CAM A");
    expect(cleanRelativePath("../../etc//./x\\y")).toBe("etc/xy");
    expect(cleanRelativePath("  ")).toBe("");
    expect(cleanRelativePath("a/b/c/d/e/f/g/h/i/j/k/l/m/n").split("/")).toHaveLength(12);
    // The same answer as the database's app.upload_clean_path for an accepted path (pgTAP 182).
    expect(cleanRelativePath(" Day   1 /CAM\\A/ shots  ")).toBe("Day 1/CAMA/shots");
  });
});

describe("making the subfolders", () => {
  function memory() {
    const rows = new Map<string, string>();
    const store: SubfolderStore = {
      async find(path) {
        return rows.get(path) ?? null;
      },
      async put(path, id) {
        if (!rows.has(path)) rows.set(path, id);
        return rows.get(path)!;
      },
    };
    return { store, rows };
  }

  it("makes top, then each part, once; a second file reuses them", async () => {
    const { store } = memory();
    const made: Array<{ name: string; parentId: string }> = [];
    const make = async (folder: { name: string; parentId: string }) => {
      made.push(folder);
      return { id: `f${made.length}` };
    };
    const deepest = await ensureSubfolders({
      parentDriveId: "task",
      top: "Sam",
      relativePath: "Day 1/CAM A",
      store,
      make,
    });
    expect(made).toEqual([
      { name: "Sam", parentId: "task" },
      { name: "Day 1", parentId: "f1" },
      { name: "CAM A", parentId: "f2" },
    ]);
    expect(deepest).toBe("f3");
    expect(
      await ensureSubfolders({
        parentDriveId: "task",
        top: "Sam",
        relativePath: "Day 1",
        store,
        make,
      }),
    ).toBe("f2");
    expect(made).toHaveLength(3);
    expect(
      await ensureSubfolders({ parentDriveId: "task", top: "Sam", relativePath: "", store, make }),
    ).toBe("f1");
  });
});

describe("the finished-file check", () => {
  const facts = {
    id: "d1",
    name: "v1 - A.mov",
    folder: false,
    sizeBytes: 10,
    md5: "abc",
    parents: ["p1"],
    trashed: false,
  };
  it("passes a file of the right size in the right folder, with a matching checksum", () => {
    expect(finishedFileProblem(facts, { sizeBytes: 10, parentId: "p1", md5: "ABC" })).toBeNull();
    expect(finishedFileProblem(facts, { sizeBytes: 10, parentId: "p1" })).toBeNull();
  });
  it("names each problem", () => {
    expect(finishedFileProblem(null, { sizeBytes: 10, parentId: "p1" })).toBe("missing");
    expect(
      finishedFileProblem({ ...facts, trashed: true }, { sizeBytes: 10, parentId: "p1" }),
    ).toBe("missing");
    expect(finishedFileProblem(facts, { sizeBytes: 11, parentId: "p1" })).toBe("size_mismatch");
    expect(finishedFileProblem(facts, { sizeBytes: 10, parentId: "p2" })).toBe("wrong_folder");
    expect(finishedFileProblem(facts, { sizeBytes: 10, parentId: "p1", md5: "def" })).toBe(
      "checksum_mismatch",
    );
  });
});

describe("the file a row records", () => {
  const row = { name: "v1 - Café.mov", sizeBytes: 10, parentId: "p1" };
  const facts = {
    id: "d1",
    name: "v1 - Café.mov",
    folder: false,
    sizeBytes: 10,
    md5: null,
    parents: ["p1"],
    trashed: false,
  };

  it("is a file with its name, its size and its folder, all of them", () => {
    expect(isRecordedFile(facts, row)).toBe(true);
    expect(isRecordedFile(null, row)).toBe(false);
    expect(isRecordedFile({ ...facts, folder: true }, row)).toBe(false);
    expect(isRecordedFile({ ...facts, name: "v1 - Cafe.mov" }, row)).toBe(false);
    expect(isRecordedFile({ ...facts, sizeBytes: 11 }, row)).toBe(false);
    expect(isRecordedFile({ ...facts, parents: ["p2"] }, row)).toBe(false);
  });

  it("is never matched by a row that knows no name or no folder", () => {
    expect(isRecordedFile({ ...facts, name: "" }, { ...row, name: null })).toBe(false);
    expect(isRecordedFile({ ...facts, parents: [] }, { ...row, parentId: null })).toBe(false);
    expect(isRecordedFile({ ...facts, parents: [] }, { ...row, parentId: "" })).toBe(false);
  });

  it("is still that file under another name or in another folder, for bringing it back only", () => {
    const moved = { ...facts, name: "Final.mov", parents: ["p2"] };
    expect(isStillThatFile(moved, row)).toBe(true);
    expect(isRecordedFile(moved, row)).toBe(false);
    expect(isStillThatFile(null, row)).toBe(false);
    expect(isStillThatFile({ ...facts, folder: true }, row)).toBe(false);
    expect(isStillThatFile({ ...facts, sizeBytes: 11 }, row)).toBe(false);
  });

  it("is the same file however its accents are written (a Mac sends them in two parts)", () => {
    expect(isRecordedFile({ ...facts, name: "v1 - Café.mov".normalize("NFD") }, row)).toBe(true);
    expect(isRecordedFile(facts, { ...row, name: "v1 - Café.mov".normalize("NFD") })).toBe(true);
  });
});

describe("Google's record of a file", () => {
  const answer = (status: number, body: unknown) =>
    (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  it("reads the name, size, checksum, parents and the bin; 404 is null; an outage throws", async () => {
    expect(
      await fileFacts(
        answer(200, {
          id: "d1",
          name: "v1 - A.mov",
          mimeType: "video/quicktime",
          size: "10",
          md5Checksum: "ABC",
          parents: ["p1"],
          trashed: false,
        }),
        "t",
        "d1",
      ),
    ).toEqual({
      id: "d1",
      name: "v1 - A.mov",
      folder: false,
      sizeBytes: 10,
      md5: "abc",
      parents: ["p1"],
      trashed: false,
    });
    // A folder says so, and has no size of its own.
    expect(
      await fileFacts(
        answer(200, {
          id: "f1",
          name: "19 - Brand reel",
          mimeType: "application/vnd.google-apps.folder",
        }),
        "t",
        "f1",
      ),
    ).toMatchObject({ folder: true, sizeBytes: 0, md5: null });
    expect(await fileFacts(answer(404, {}), "t", "d1")).toBeNull();
    await expect(fileFacts(answer(503, {}), "t", "d1")).rejects.toThrow();
    await expect(fileFacts(answer(401, {}), "t", "d1")).rejects.toThrow("access token");
  });
});
