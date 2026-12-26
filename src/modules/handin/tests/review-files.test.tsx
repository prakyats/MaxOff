import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { type HandinReads, ReviewFiles } from "../components/review-files";
import type { HandinRead } from "../data/handin";

type File = HandinRead["versions"][number]["files"][number];
const file = (n: number, over: Partial<File> = {}) =>
  ({
    id: `f${n}`,
    name: `photo_${n}.jpg`,
    state: "done",
    handedIn: true,
    driveFileId: `d${n}`,
    ...over,
  }) as File;
type Link = HandinRead["versions"][number]["driveLinks"][number];
const pasted = (over: Partial<Link> = {}) =>
  ({
    id: "l1",
    name: "Shoot day 1",
    driveName: "v2 - Shoot day 1",
    kind: "folder",
    state: "done",
    filesCopied: 118,
    filesLate: 0,
    filesRefused: 0,
    foldersRefused: 0,
    notOpen: 0,
    missing: false,
    driveId: "copy1",
    ...over,
  }) as Link;
const read = (files: File[], links: Link[] = []) =>
  ({
    ok: true,
    data: {
      versions: [
        { version: 3, submissionId: null, folderId: "open", files: [file(90)], driveLinks: [] },
        { version: 2, submissionId: "s2", folderId: "folder 2", files, driveLinks: links },
        { version: 1, submissionId: "s1", folderId: "folder1", files: [file(80)], driveLinks: [] },
      ],
    },
  }) as unknown as { ok: true; data: HandinRead };
const HANDIN = { taskId: "t", submissionId: "s2", count: 0 };
type Answer = ReturnType<HandinReads["of"]>;
const html = (count: number, answer: Answer) =>
  renderToStaticMarkup(
    <ReviewFiles
      handin={{ ...HANDIN, count }}
      reads={{
        of: () => answer,
        read: () => undefined,
        again: () => undefined,
        retry: () => undefined,
      }}
    />,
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
    expect(html(1, read([file(1), file(3, { state: "left_out", handedIn: false })]))).not.toContain(
      "photo_3",
    );
  });

  it("tells two files of one name apart by their folder", () => {
    const out = html(
      2,
      read([
        file(1, { name: "C0001.MP4", relativePath: "Camera A" }),
        file(2, { name: "C0001.MP4", relativePath: "Camera B" }),
      ]),
    );
    expect(out).toContain("Camera A");
    expect(out).toContain("Camera B");
    const gone = read([file(1, { relativePath: "Camera A", state: "missing_in_drive" })]);
    expect(html(1, gone)).toContain("Camera A · Removed in Drive");
  });

  it("lists what came by the upload link with the rest, under who sent it (v5.5)", () => {
    const sent = (n: number, over: Partial<File> = {}) =>
      file(n, { relativePath: "Sam", link: { sender: "Sam" }, ...over });
    const of = (files: File[], link: number) => {
      const answer = read(files);
      answer.data.versions[1]!.link = { files: link, bytes: 1, senders: [] };
      return answer;
    };
    const out = html(3, of([file(1), sent(2), sent(3)], 2));
    expect(out).toContain("· 3");
    expect(out).toContain("photo_2.jpg");
    expect(out).toContain("Sam");
    expect(out).not.toContain("more in Drive");
    // One that came after Mark done was not handed in.
    const late = html(1, of([sent(4), sent(5, { handedIn: false, afterHandin: true })], 1));
    expect(late).toContain("· 1");
    expect(late).not.toContain("photo_5");
    // The read names the first 200 of them: the count stays what the list said.
    const many = of(
      Array.from({ length: 4 }, (_, i) => sent(i)),
      140,
    );
    const cut = html(140, many);
    expect(cut).toContain("· 140");
    expect(cut).toContain("Show all 140");
  });

  it("never passes for a hand-in without files when this version is not in what was read", () => {
    const older = {
      ok: true,
      data: { versions: [{ version: 1, submissionId: "s1", folderId: "f", files: [file(80)] }] },
    } as unknown as Answer;
    const out = html(4, older);
    expect(out).toContain("Couldn&#x27;t load the files.");
    expect(out).toContain("· 4");
    expect(out).not.toContain("photo_80");
  });

  it("says it could not read them, with Try again; a hand-in with no files has no list", () => {
    const failed = html(2, { ok: false, error: { code: "INTERNAL", message: "x" } });
    expect(failed).toContain("Couldn&#x27;t load the files.");
    expect(failed).toContain("Try again");
    expect(html(0, undefined)).toBe("");
  });

  it("a pasted Drive link is one line: its name, how many files, and its copy in Drive (v5.5)", () => {
    const alone = html(118, read([], [pasted()]));
    expect(alone).toContain("· 118");
    expect(alone).toContain("Shoot day 1");
    expect(alone).toContain("118 files");
    expect(alone).toContain('href="https://drive.google.com/drive/folders/copy1"');
    expect(alone).toContain("Open in Drive");
    expect(alone).not.toContain("Show all");
    // Beside uploaded files: all of them counted, each on its line.
    const both = html(120, read([file(1), file(2)], [pasted()]));
    expect(both).toContain("· 120");
    expect(times(both, "<li")).toBe(3);
  });

  it("says of a pasted link what a reviewer has to know: not all of it, or gone from Drive", () => {
    const partly = pasted({ state: "partly", filesCopied: 115, filesRefused: 3 });
    expect(html(115, read([], [partly]))).toContain("115 files · 3 not copied");
    const gone = html(118, read([], [pasted({ missing: true })]));
    expect(gone).toContain("118 files · Removed in Drive");
    expect(gone).not.toContain("folders/copy1");
    // What came in after Mark done isn't part of the version, nor is a link that was left out.
    expect(html(118, read([], [pasted({ filesCopied: 120, filesLate: 2 })]))).toContain("· 118");
    expect(html(1, read([file(1)], [pasted({ state: "left_out" })]))).not.toContain("Shoot day");
  });

  it("many files beside it fold as before, with the link among the five", () => {
    const out = html(
      132,
      read(
        Array.from({ length: 14 }, (_, i) => file(i)),
        [pasted()],
      ),
    );
    expect(times(out, "<li")).toBe(6);
    expect(out).toContain("Shoot day 1");
    expect(out).toContain("Show all 132");
  });
});
