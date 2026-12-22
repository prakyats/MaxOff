import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ReviewFiles } from "../components/review-files";
import type { HandinRead } from "../data/handin";

type File = HandinRead["versions"][number]["files"][number];
const file = (n: number, over: Partial<File> = {}) =>
  ({ id: `f${n}`, name: `photo_${n}.jpg`, state: "done", driveFileId: `d${n}`, ...over }) as File;
const read = (files: File[]) =>
  ({
    ok: true,
    data: {
      versions: [
        { version: 3, submissionId: null, folderId: "open", files: [file(90)] },
        { version: 2, submissionId: "s2", folderId: "folder 2", files },
        { version: 1, submissionId: "s1", folderId: "folder1", files: [file(80)] },
      ],
    },
  }) as unknown as { ok: true; data: HandinRead };
const html = (count: number, answer: Parameters<typeof ReviewFiles>[0]["read"]) =>
  renderToStaticMarkup(
    <ReviewFiles count={count} submissionId="s2" read={answer} onRetry={() => undefined} />,
  );
const times = (text: string, part: string) => text.split(part).length - 1;

/** The Owner's review panel lists the hand-in's files by name (approved 22 Dec 2026). */
describe("ReviewFiles", () => {
  it("lists the handed-in version's files alone, each opening in Drive, and its folder", () => {
    const out = html(2, read([file(1), file(2)]));
    expect(out).toContain("photo_1.jpg");
    expect(out).toContain('href="https://drive.google.com/file/d/d2/view"');
    expect(out).toContain('href="https://drive.google.com/drive/folders/folder%202"');
    // Never the open version's, or an earlier one's.
    expect(out).not.toContain("photo_90");
    expect(out).not.toContain("photo_80");
  });

  it("stands as tall while it reads: a line a file, five and Show all for a long one", () => {
    expect(times(html(3, undefined), 'data-slot="skeleton"')).toBe(6);
    const long = html(14, undefined);
    expect(times(long, "<li")).toBe(6);
    expect(long).toContain("Show all 14");
    expect(times(html(14, read(Array.from({ length: 14 }, (_, i) => file(i)))), "<li")).toBe(6);
    // Six are all shown: never one alone behind Show all.
    expect(times(html(6, read(Array.from({ length: 6 }, (_, i) => file(i)))), 'review-file"')).toBe(
      6,
    );
  });

  it("says a file is gone from Drive and opens nothing, and a program to look first", () => {
    const out = html(
      2,
      read([file(1, { state: "missing_in_drive" }), file(2, { name: "run.exe" })]),
    );
    expect(out).toContain("Removed in Drive");
    expect(out).not.toContain("/d/d1/");
    expect(out).toContain("Check before opening");
    // A file left out of the hand-in is not one of its files.
    expect(html(1, read([file(1), file(3, { state: "left_out" })]))).not.toContain("photo_3");
  });

  it("says it could not read them, with Try again; a hand-in with no files has no list", () => {
    const failed = html(2, { ok: false, error: { code: "INTERNAL", message: "x" } });
    expect(failed).toContain("Couldn&#x27;t load the files.");
    expect(failed).toContain("Try again");
    expect(html(0, undefined)).toBe("");
  });
});
