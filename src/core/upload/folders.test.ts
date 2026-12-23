import { describe, expect, it } from "vitest";

import { droppedFiles, pathOfFile, unreadWords } from "./folders";

type Entry = { name: string; isFile: boolean; isDirectory: boolean };
const file = (name: string, readable = true) => ({
  name,
  isFile: true,
  isDirectory: false,
  file: (ok: (file: File) => void, no: (error: Error) => void) =>
    readable ? ok(new File(["a"], name)) : no(new Error("NotFoundError")),
});
/** A browser hands a folder's entries over in batches; `breaks`: after the first it can't go on. */
const folder = (name: string, entries: Entry[], breaks = false) => ({
  name,
  isFile: false,
  isDirectory: true,
  createReader: () => {
    let calls = 0;
    return {
      readEntries: (ok: (entries: Entry[]) => void, no: (error: Error) => void) => {
        calls += 1;
        if (calls === 1) ok(entries);
        else if (breaks) no(new Error("NotReadableError"));
        else ok([]);
      },
    };
  },
});
const drop = (...entries: Entry[]) =>
  ({
    items: entries.map((entry) => ({ kind: "file", webkitGetAsEntry: () => entry })),
    files: [],
  }) as unknown as DataTransfer;

describe("a dropped folder", () => {
  it("names what the browser couldn't read, a file or the rest of a folder, and gives everything else", async () => {
    const dropped = await droppedFiles(
      drop(
        folder("Day 1", [
          file("a.mp4"),
          file("deep.mp4", false),
          folder("Cam B", [file("b.mp4")], true),
        ]),
        file("notes.txt"),
      ),
    );
    expect(dropped.files.map(pathOfFile)).toEqual([
      "Day 1/a.mp4",
      "Day 1/Cam B/b.mp4",
      "notes.txt",
    ]);
    expect(dropped.unread).toEqual(["Day 1/deep.mp4", "Day 1/Cam B"]);
  });

  it("says so in a few words", () => {
    expect(unreadWords([])).toBeNull();
    expect(unreadWords(["Day 1/Cam B/clip.mp4"])).toBe("Couldn't read Cam B/clip.mp4.");
    expect(unreadWords(["Day 1/clip.mp4", "b", "c"])).toBe(
      "Couldn't read Day 1/clip.mp4 and 2 more.",
    );
  });
});
