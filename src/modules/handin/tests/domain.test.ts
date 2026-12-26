import { describe, expect, it } from "vitest";

import {
  cleanFileName,
  cleanRelativePath,
  isRiskyName,
  NAME_MAX,
  openVersion,
  PATH_DEPTH_MAX,
  sameFileKey,
  typeLabel,
  handinFolderPath,
  versionFolderName,
} from "../domain/files";
import { leftOutNote } from "../domain/left-out";
import {
  formatSize,
  handedInSummary,
  handInTag,
  markDoneBlock,
  sizeOf,
  versionSummary,
} from "../domain/summary";

describe("cleanFileName", () => {
  it("keeps an ordinary name", () => {
    expect(cleanFileName("C0041.MP4")).toBe("C0041.MP4");
  });
  it("removes slashes, controls, zero-width and bidi characters", () => {
    expect(cleanFileName("a/b\\c\u0007\u200b\u202e.jpg")).toBe("abc.jpg");
  });
  it("normalises to NFC and squeezes spaces", () => {
    expect(cleanFileName("  Café   menu.jpg ")).toBe("Café menu.jpg");
  });
  it("is null when nothing is left", () => {
    expect(cleanFileName("  \u200b ")).toBeNull();
    expect(cleanFileName("..")).toBeNull();
  });
  it("cuts a long name and keeps the extension", () => {
    const name = cleanFileName(`${"x".repeat(400)}.mov`);
    expect(name).not.toBeNull();
    expect(Array.from(name ?? "").length).toBe(NAME_MAX);
    expect(name?.endsWith(".mov")).toBe(true);
  });
});

describe("cleanRelativePath", () => {
  it("is empty on a phone", () => {
    expect(cleanRelativePath("")).toEqual({ ok: true, path: "" });
  });
  it("joins a laptop's folders and drops empty, dot and climbing parts", () => {
    expect(cleanRelativePath("Day 1//./../Camera A/raw")).toEqual({
      ok: true,
      path: "Day 1/Camera A/raw",
    });
  });
  it("splits on / only: a backslash inside a folder name is removed (the shared rule)", () => {
    expect(cleanRelativePath("Day 1\\CAM A/Card 2")).toEqual({
      ok: true,
      path: "Day 1CAM A/Card 2",
    });
  });
  it("allows twelve levels, as the upload link does", () => {
    expect(PATH_DEPTH_MAX).toBe(12);
  });
  it("refuses a path deeper than the limit", () => {
    const deep = Array.from({ length: PATH_DEPTH_MAX + 1 }, (_, i) => `d${i}`).join("/");
    expect(cleanRelativePath(deep)).toEqual({ ok: false, reason: "too_deep" });
    const ok = Array.from({ length: PATH_DEPTH_MAX }, (_, i) => `d${i}`).join("/");
    expect(cleanRelativePath(ok).ok).toBe(true);
  });
});

describe("versions", () => {
  it("names the folder v1, v2…", () => {
    expect(versionFolderName(1)).toBe("v1");
    expect(versionFolderName(12)).toBe("v12");
    expect(() => versionFolderName(0)).toThrow(RangeError);
  });
  it("puts a file at the task folder's top, a picked folder under its prefixed top (owner 18 Dec)", () => {
    expect(handinFolderPath(1, "")).toBe("");
    expect(handinFolderPath(2, "Day 1")).toBe("v2 - Day 1");
    expect(handinFolderPath(2, "Day 1/Cam B")).toBe("v2 - Day 1/Cam B");
    expect(() => handinFolderPath(0, "Day 1")).toThrow(RangeError);
  });
  it("opens the version after the last one handed in", () => {
    expect(openVersion([])).toBe(1);
    expect(openVersion([1, 3, 2])).toBe(4);
  });
});

describe("isRiskyName", () => {
  it("flags programs, scripts and web pages, by the last part only", () => {
    expect(isRiskyName("setup.EXE")).toBe(true);
    expect(isRiskyName("clip.mp4.exe")).toBe(true);
    expect(isRiskyName("preview.html")).toBe(true);
    expect(isRiskyName("logo.svg")).toBe(true);
  });
  it("leaves media, documents and names without an extension alone", () => {
    expect(isRiskyName("C0041.MP4")).toBe(false);
    expect(isRiskyName("IMG_2210.HEIC")).toBe(false);
    expect(isRiskyName("brief.pdf")).toBe(false);
    expect(isRiskyName("README")).toBe(false);
    expect(isRiskyName("odd.")).toBe(false);
  });
});

describe("sameFileKey and typeLabel", () => {
  it("matches the same folder, name and size only", () => {
    const a = sameFileKey({ relativePath: "Day 1", name: "a.mp4", size: 10 });
    expect(a).toBe(sameFileKey({ relativePath: "Day 1", name: "a.mp4", size: 10 }));
    expect(a).not.toBe(sameFileKey({ relativePath: "Day 2", name: "a.mp4", size: 10 }));
    expect(a).not.toBe(sameFileKey({ relativePath: "Day 1", name: "a.mp4", size: 11 }));
  });
  it("labels the type square", () => {
    expect(typeLabel("IMG_2210.heic")).toBe("HEIC");
    expect(typeLabel("README")).toBe("FILE");
    expect(typeLabel("x.toolongext")).toBe("FILE");
  });
});

describe("summary words", () => {
  const GB = 1024 ** 3;
  const MB = 1024 ** 2;
  it("formats sizes the way Drive counts them", () => {
    expect(formatSize(0)).toBe("0 B");
    expect(formatSize(18 * 1024)).toBe("18 KB");
    expect(formatSize(512.4 * MB)).toBe("512.4 MB");
    expect(formatSize(940 * MB)).toBe("940 MB");
    expect(formatSize(5.4 * GB)).toBe("5.4 GB");
    expect(formatSize(-1)).toBe("0 B");
  });
  it("says how much of how much, the unit once where they share it", () => {
    expect(sizeOf(3.1 * GB, 5.4 * GB)).toBe("3.1 of 5.4 GB");
    expect(sizeOf(900 * MB, 2 * GB)).toBe("900 MB of 2 GB");
    expect(sizeOf(0, 2 * GB)).toBe("0 B of 2 GB");
  });
  it("summarises a version", () => {
    expect(versionSummary(14, 6.1 * GB)).toBe("14 files · 6.1 GB");
    expect(versionSummary(1, 2 * MB)).toBe("1 file · 2 MB");
    expect(versionSummary(0, 0)).toBe("no files");
  });
  it("never counts one that came after Mark done, and says nothing to the Crew of what came by link", () => {
    const file = (size: number, handedIn: boolean, link: object | null = null) => ({
      size: size * MB,
      handedIn,
      link,
    });
    const version = {
      files: [file(10, true), file(20, true), file(500, false)],
      link: null,
      driveLinks: [],
    };
    expect(handedInSummary(version, true)).toBe("2 files · 30 MB");
    expect(handedInSummary(version, false)).toBe("2 files · 30 MB");
    const byLink = {
      files: [file(500, false), file(40, true, { sender: "Sam" })],
      link: { files: 1, bytes: 40 * MB },
      driveLinks: [],
    };
    expect(handedInSummary(byLink, true)).toBe("1 file · 40 MB");
    expect(handedInSummary(byLink, false)).toBeNull();
    expect(handedInSummary({ files: [], link: null, driveLinks: [] }, true)).toBe("no files");
    // A pasted Drive link counts with what was copied until Mark done, for the Crew too.
    const copy = (state: string) => ({
      state,
      filesCopied: 5,
      filesLate: 2,
      bytesCopied: 50 * MB,
      bytesLate: 20 * MB,
    });
    const pasted = { files: [], link: null, driveLinks: [copy("done"), copy("left_out")] };
    expect(handedInSummary(pasted, false)).toBe("3 files · 30 MB");
  });
  it("tags a version with how many files it holds", () => {
    expect(handInTag(2, 14)).toBe("v2 · 14 files");
    expect(handInTag(1, 1)).toBe("v1 · 1 file");
    expect(handInTag(1, 0)).toBe("");
  });
  it("makes Mark done wait while files upload", () => {
    const waits = (name: string, files: number, mine = false) => ({
      memberId: name,
      name,
      files,
      mine,
    });
    expect(markDoneBlock([])).toBeNull();
    expect(markDoneBlock([waits("Rohan", 1, true)])).toBe(
      "You're still uploading 1 file. Wait for it, or leave it out.",
    );
    expect(markDoneBlock([waits("Kavya", 3)])).toBe(
      "Kavya is still uploading 3 files. Wait for them, or leave them out.",
    );
    expect(markDoneBlock([waits("Kavya", 3), waits("Rohan", 1, true)])).toBe(
      "You and Kavya are still uploading 4 files. Wait for them, or leave them out.",
    );
    expect(markDoneBlock([waits("Kavya", 1), waits("Sneha", 1), waits("Dev", 1)])).toBe(
      "3 people are still uploading 3 files. Wait for them, or leave them out.",
    );
  });
});

describe("what a left-out file is still owed in Drive", () => {
  const file = (more: Partial<Parameters<typeof leftOutNote>[0]> = {}) =>
    leftOutNote({
      cleanup: null,
      cleanupFailed: false,
      checkDrive: false,
      trashedAt: null,
      gone: false,
      ...more,
    });
  it("where it is, once Drive has done its step", () => {
    expect(file()).toBeNull();
    expect(file({ trashedAt: "2026-12-22T10:00:00Z" })).toBe(
      "In Drive's trash, where it can be restored for 30 days.",
    );
    expect(file({ gone: true })).toBe("No longer in Drive, so it stays left out.");
  });
  it("the step Drive refused, or MaxOff could not take on a guess", () => {
    expect(file({ cleanup: "trash", cleanupFailed: true })).toBe(
      "Drive didn't move it to the trash yet.",
    );
    expect(file({ cleanup: "cancel", cleanupFailed: true })).toBe(
      "Drive didn't stop its upload yet.",
    );
    expect(file({ cleanup: "untrash", cleanupFailed: true })).toBe("Drive didn't put it back yet.");
    expect(file({ cleanup: "untrash" })).toBe("Putting it back…");
    expect(file({ checkDrive: true })).toContain("Check Drive");
  });
});
