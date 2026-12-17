import { describe, expect, it } from "vitest";

import type { UploadCard, UploadCardUploader, UploaderSheetFile } from "../domain/card";
import {
  activityWords,
  bytesOf,
  cardChip,
  cardIsMoving,
  cardShown,
  cardSummary,
  checkBeforeOpening,
  driveFileUrl,
  driveFolderUrl,
  fileChip,
  fileLine,
  fileNotes,
  fileTag,
  peopleWords,
  receivedCopy,
  receivedTotals,
  removedGroupWords,
  sheetGroups,
  stoppedLine,
  uploaderChips,
  uploaderFilesLine,
  uploaderProgress,
  closedSummary,
} from "../domain/card-view";

// 18 Nov 2026, 2:30 pm IST.
const NOW = new Date("2026-11-18T09:00:00.000Z");
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

function uploader(over: Partial<UploadCardUploader> = {}): UploadCardUploader {
  return {
    id: "u1",
    linkId: "l1",
    currentLink: true,
    name: "Sam",
    onTask: true,
    filesDone: 0,
    filesUploading: 0,
    filesHeld: 0,
    filesFailed: 0,
    filesRemoved: 0,
    declaredFiles: null,
    filesNotFinished: 0,
    hiddenSkipped: 0,
    bytesDone: 0,
    bytesTotal: 0,
    lastActivityAt: ago(0),
    saidDoneAt: null,
    stuckSince: null,
    looksFinished: false,
    ...over,
  };
}

function card(over: Partial<UploadCard> = {}): UploadCard {
  return {
    taskId: "t1",
    state: "active",
    driveState: "connected",
    taskFolderId: "folder-1",
    link: {
      id: "l1",
      sealed: true,
      createdAt: ago(600),
      createdByName: "Asha",
      ageDays: 0,
      renewedFromId: null,
      stoppedAt: null,
      stoppedByName: null,
      stopReason: null,
      filesReceivedAt: null,
      filesReceivedByName: null,
      pausedUntil: null,
    },
    files: 0,
    bytes: 0,
    people: 0,
    uploading: 0,
    uploaders: [],
    ...over,
  };
}

function file(over: Partial<UploaderSheetFile> = {}): UploaderSheetFile {
  return {
    id: "f1",
    name: "IMG_0412.MOV",
    relativePath: "",
    sizeBytes: 1_200_000_000,
    state: "done",
    failedReason: null,
    bytesAtGoogle: 0,
    bytesReported: 0,
    doneAt: "2026-11-18T07:50:00.000Z",
    checkKind: "md5",
    afterStop: false,
    driveFileId: "drive-1",
    missingSeenAt: null,
    inCurrentAccount: true,
    createdAt: "2026-11-18T07:40:00.000Z",
    ...over,
  };
}

const NBSP = String.fromCharCode(160);

describe("the card is drawn", () => {
  it("before a link only where Get upload link can work", () => {
    const none = card({ state: "none", link: null });
    expect(cardShown(none, "in_progress")).toBe(true);
    expect(cardShown(none, "changes_requested")).toBe(true);
    expect(cardShown({ ...none, driveState: "needs_reconnect" }, "todo")).toBe(true);
    expect(cardShown({ ...none, driveState: "disconnected" }, "todo")).toBe(false);
    expect(cardShown(none, "submitted")).toBe(false);
    expect(cardShown(none, "completed")).toBe(false);
  });
  it("always once the task has had a link, its history stays", () => {
    expect(cardShown(card({ state: "stopped" }), "completed")).toBe(true);
    expect(cardShown(card({ state: "stopped" }), "cancelled")).toBe(true);
  });
});

describe("the card's words", () => {
  it("bytes share a unit where they can", () => {
    expect(bytesOf(3_100_000_000, 5_400_000_000)).toBe("2.9 of 5 GB");
    expect(bytesOf(640_000_000, 1_200_000_000)).toBe("610 MB of 1.1 GB");
  });
  it("last activity: just now, minutes ago, the time today, the day before", () => {
    expect(activityWords(ago(0.5), NOW)).toBe("just now");
    expect(activityWords(ago(18), NOW)).toBe("18 min ago");
    expect(activityWords("2026-11-18T07:44:00.000Z", NOW)).toBe("1:14 pm");
    expect(activityWords("2026-11-17T12:10:00.000Z", NOW)).toBe("17 Nov, 5:40 pm");
  });
  it("the summary counts the shown link's people, files received of all, and data", () => {
    const c = card({
      files: 43,
      bytes: 51_900_000_000,
      uploaders: [
        uploader({ filesDone: 8, filesUploading: 2, filesHeld: 0, filesFailed: 2 }),
        uploader({ id: "u2", filesDone: 4, filesFailed: 1, filesUploading: 4 }),
        uploader({ id: "u3", filesDone: 31 }),
        uploader({ id: "old", currentLink: false, filesDone: 9 }),
      ],
    });
    expect(cardSummary(c)).toBe("3 people · 43 of 52 files · 48.3 GB");
    expect(cardSummary(card())).toBeNull();
  });
  it("a row's bytes while files are still to send say what arrived, the bar by files (W3)", () => {
    // The walk: 3 of 41 in, the started files' 2.1 MB known, 38 not started yet.
    const midway = uploader({
      filesDone: 3,
      filesUploading: 2,
      declaredFiles: 41,
      bytesDone: 769_000,
      bytesTotal: 2_100_000,
    });
    expect(uploaderProgress(midway)).toEqual({ line: "751 KB so far", done: 3, total: 41 });
    // Everything started: bytes of bytes, the bar by bytes.
    const started = uploader({
      filesDone: 3,
      filesUploading: 2,
      bytesDone: 1_800_000,
      bytesTotal: 2_100_000,
    });
    expect(uploaderProgress(started)).toEqual({
      line: "1.7 of 2 MB",
      done: 1_800_000,
      total: 2_100_000,
    });
    // A closed link: the rest was never sent; the bytes say what arrived.
    expect(uploaderProgress(midway, false)).toEqual({
      line: "751 KB received",
      done: 3,
      total: 41,
    });
  });

  it("a closed link counts its never-sent files on their own line (re-check, step 10/11)", () => {
    const stopped = uploader({ filesDone: 286, declaredFiles: 379, bytesDone: 822 * 1024 ** 2 });
    expect(uploaderFilesLine(stopped, false)).toBe("286 of 379 done · 93 not sent");
    expect(uploaderFilesLine(stopped, true)).toBe("286 of 379 done · 93 still to send");
  });

  it("a closed card's headline counts every link's files (re-check, step 11)", () => {
    const c = card({
      state: "stopped",
      files: 0,
      bytes: 0,
      people: 0,
      uploaders: [
        uploader({
          id: "old",
          currentLink: false,
          filesDone: 285,
          filesRemoved: 1,
          bytesDone: 822 * 1024 ** 2,
        }),
      ],
    });
    // v4.5.1 F2: the removed file is not received; it has its own words.
    expect(closedSummary(c)).toBe("285 files · 822 MB from 1 person · 1 removed in Drive");
    expect(closedSummary(card({ state: "stopped", uploaders: [] }))).toBe("No files received");
  });

  it("a row's files line: removed in Drive is not received, it has its own words (v4.5.1 F2)", () => {
    expect(
      uploaderFilesLine(
        uploader({
          filesDone: 7,
          filesRemoved: 1,
          filesUploading: 2,
          filesHeld: 1,
          filesFailed: 1,
        }),
      ),
    ).toBe("7 of 11 done · 2 in progress · 1 waiting for space · 1 failed · 1 removed in Drive");
    expect(uploaderFilesLine(uploader({ filesDone: 31 }))).toBe("31 of 31 done");
    // The owner's staging check: a binned folder's 118, then the same 118 again.
    expect(uploaderFilesLine(uploader({ filesDone: 118, filesRemoved: 118 }))).toBe(
      "118 of 118 done · 118 removed in Drive",
    );
    // Everything removed and nothing sent again: no "0 of 0 done".
    expect(uploaderFilesLine(uploader({ filesRemoved: 3 }))).toBe("3 removed in Drive");
  });

  it("the headline leaves removed files out and names them (v4.5.1 F2)", () => {
    const c = card({
      files: 118,
      bytes: 363 * 1024 ** 2,
      uploaders: [
        uploader({
          filesDone: 118,
          filesRemoved: 118,
          bytesDone: 363 * 1024 ** 2,
          bytesTotal: 363 * 1024 ** 2,
        }),
      ],
    });
    expect(cardSummary(c)).toBe("1 person · 118 of 118 files · 363 MB · 118 removed in Drive");
    expect(
      uploaderProgress(uploader({ filesDone: 118, filesRemoved: 118, declaredFiles: 300 })),
    ).toMatchObject({
      done: 118,
      total: 182,
    });
  });
  it("a row's chips: Stuck (red) wins over Uploading; a name not on the task is never shown (owner, 10 Dec); said done or looks finished", () => {
    expect(uploaderChips(uploader({ filesUploading: 2 }), NOW)).toEqual([
      { label: "Uploading", tone: "info" },
    ]);
    expect(
      uploaderChips(uploader({ filesUploading: 1, stuckSince: ago(18), onTask: false }), NOW),
    ).toEqual([{ label: "Stuck 18 min", tone: "danger" }]);
    expect(uploaderChips(uploader({ saidDoneAt: ago(5), looksFinished: true }), NOW)).toEqual([
      { label: 'Said "I\'m done"', tone: "success" },
    ]);
    expect(uploaderChips(uploader({ looksFinished: true }), NOW)).toEqual([
      { label: "Looks finished", tone: "attention" },
    ]);
  });
  it("the header chip follows the card's state and how the link stopped", () => {
    expect(cardChip(card())).toEqual({ label: "Link active", tone: "info" });
    expect(cardChip(card({ state: "looks_finished" }))?.label).toBe("Looks finished");
    expect(cardChip(card({ state: "none", link: null }))).toBeNull();
    const stopped = card({ state: "stopped" });
    expect(cardChip(stopped)).toEqual({ label: "Link stopped", tone: "neutral" });
    expect(
      cardChip({ ...stopped, link: { ...stopped.link!, stopReason: "files_received" } }),
    ).toEqual({ label: "All files received", tone: "success" });
  });
  it("the stopped line names who closed it, 'you' for the viewer", () => {
    const base = card({ state: "stopped" });
    const link = { ...base.link!, stoppedAt: "2026-11-18T12:10:00.000Z" };
    const closed = {
      ...base,
      link: { ...link, stopReason: "files_received" as const, filesReceivedByName: "Asha" },
    };
    expect(stoppedLine(closed, "Asha")).toBe(
      "Closed by you, 18 Nov, 5:40 pm. The link no longer works.",
    );
    expect(stoppedLine(closed, "Ravi")).toBe(
      "Closed by Asha, 18 Nov, 5:40 pm. The link no longer works.",
    );
    expect(
      stoppedLine(
        { ...base, link: { ...link, stopReason: "task_done", stoppedByName: "Jo" } },
        null,
      ),
    ).toBe("Stopped when the task was marked done, 18 Nov, 5:40 pm. The link no longer works.");
    expect(stoppedLine(card(), null)).toBeNull();
  });
  it("Drive addresses are Google's own pages, ids encoded", () => {
    expect(driveFolderUrl("abc_1-x")).toBe("https://drive.google.com/drive/folders/abc_1-x");
    expect(driveFileUrl("a/b")).toBe("https://drive.google.com/file/d/a%2Fb/view");
  });
});

describe("Check before opening (plan D3, Q13)", () => {
  it.each([
    ["clip_final.mp4.exe", true],
    ["setup.EXE", true],
    ["page.html", true],
    ["logo.svg", true],
    ["app.apk", true],
    ["notes.pdf.zip", true],
    ["footage.zip", true],
    ["project.rar", true],
    ["backup.7z", true],
    ["rushes.tar.gz", true],
    ["IMG_0412.MOV", false],
    ["A001_C001.MP4", false],
    ["my.holiday.mp4", false],
    ["README", false],
    [".mp4", false],
  ])("%s → %s", (name, risky) => {
    expect(checkBeforeOpening(name)).toBe(risky);
  });
  it("the icon tag is the last extension, up to four letters", () => {
    expect(fileTag("IMG_0414.heic")).toBe("HEIC");
    expect(fileTag("archive.tar.gz")).toBe("GZ");
    expect(fileTag("noext")).toBe("FILE");
    expect(fileTag("odd.verylong")).toBe("FILE");
  });
});

describe("a file on the uploader's sheet", () => {
  it("chips: Removed in Drive is grey, never red", () => {
    expect(fileChip(file())).toEqual({ label: "Done", tone: "success" });
    expect(fileChip(file({ state: "missing_in_drive" }))).toEqual({
      label: "Removed in Drive",
      tone: "neutral",
    });
    expect(fileChip(file({ state: "failed" })).tone).toBe("danger");
    expect(fileChip(file({ state: "held" })).tone).toBe("neutral");
    expect(fileChip(file({ state: "uploading" })).tone).toBe("info");
  });
  it("lines: size and time, how far it got, why it failed", () => {
    // The time never splits across lines: a no-break space before am/pm (release review).
    expect(fileLine(file(), NOW)).toBe(`1.1 GB · 1:20${NBSP}pm`);
    expect(fileLine(file({ doneAt: "2026-11-17T07:50:00.000Z" }), NOW)).toBe(
      `1.1 GB · 17 Nov, 1:20${NBSP}pm`,
    );
    expect(
      fileLine(
        file({ state: "uploading", sizeBytes: 1_400_000_000, bytesAtGoogle: 500_000_000 }),
        NOW,
      ),
    ).toBe("477 MB of 1.3 GB");
    expect(fileLine(file({ state: "failed", bytesReported: 40_000_000 }), NOW)).toBe(
      "Failed at 38.1 MB",
    );
    expect(fileLine(file({ state: "failed", failedReason: "damaged" }), NOW)).toBe(
      "Damaged on the way",
    );
    expect(fileLine(file({ state: "failed" }), NOW)).toBe("Failed before it started");
  });
  it("notes: after the stop, size only, the previous account", () => {
    expect(fileNotes(file())).toEqual([]);
    expect(
      fileNotes(file({ afterStop: true, checkKind: "size_only", inCurrentAccount: false })),
    ).toEqual([
      "Arrived after the link stopped",
      "Checked by size only",
      "In the studio's previous Google account",
    ]);
  });
});

describe("All files received", () => {
  const c = card({
    files: 52,
    bytes: 55_700_000_000,
    uploaders: [
      uploader({ name: "Sam", filesDone: 12, bytesDone: 12_000_000_000 }),
      uploader({
        id: "u2",
        name: "Alex",
        filesDone: 9,
        filesUploading: 1,
        bytesDone: 9_000_000_000,
      }),
      uploader({ id: "u3", name: "Jordan", filesDone: 31, bytesDone: 34_700_000_000 }),
    ],
  });
  it("on every link, without removed files, one person across links (v4.5.1 F7, F8)", () => {
    // The walk: one tester on two links, 118 of the first link's files removed in Drive.
    const walk = card({
      state: "stopped",
      files: 0,
      bytes: 0,
      uploaders: [
        uploader({
          id: "a",
          linkId: "l1",
          currentLink: false,
          name: "Walk Tester",
          filesDone: 7,
          filesRemoved: 118,
          bytesDone: 99 * 1024 ** 2,
        }),
        uploader({
          id: "b",
          linkId: "l2",
          currentLink: true,
          name: "walk tester ",
          filesDone: 118,
          bytesDone: 363 * 1024 ** 2,
        }),
      ],
    });
    expect(closedSummary(walk)).toBe("125 files · 462 MB from 1 person · 118 removed in Drive");
    expect(
      receivedCopy({ card: walk, taskTitle: "T", markDoneFor: null, primaryName: "Jo" }).facts,
    ).toBe("125 files · 462 MB from Walk Tester · 118 removed in Drive");
    // Accents and case are one name; two devices with one name on one link stay two people.
    const two = card({
      uploaders: [
        uploader({ id: "x", linkId: "l1", name: "José", filesDone: 1 }),
        uploader({ id: "y", linkId: "l2", name: "JOSE", filesDone: 1 }),
        uploader({ id: "z", linkId: "l2", name: "jose", filesDone: 1 }),
      ],
    });
    expect(receivedTotals(two).people).toHaveLength(2);
  });
  it("as the freelancer's coordinator: stops and marks Done for them", () => {
    expect(
      receivedCopy({
        card: c,
        taskTitle: "Brand reel",
        markDoneFor: "Jordan",
        primaryName: "Jordan",
      }),
    ).toEqual({
      description:
        "This stops the upload link and marks Brand reel Done for Jordan. It then goes for approval as usual.",
      facts: "52 files · 51.9 GB from Sam, Alex and Jordan",
      stillUploading:
        '1 file is still uploading from Alex. If it finishes, it\'s kept and marked "arrived after the link stopped".',
      confirm: "Received, mark Done",
    });
  });
  it("as the primary owner themself: no 'for'", () => {
    expect(
      receivedCopy({ card: c, taskTitle: "Brand reel", markDoneFor: "", primaryName: "Asha" })
        .description,
    ).toBe(
      "This stops the upload link and marks Brand reel Done. It then goes for approval as usual.",
    );
  });
  it("with a Crew primary: the primary is told", () => {
    const copy = receivedCopy({
      card: c,
      taskTitle: "Brand reel",
      markDoneFor: null,
      primaryName: "Jo",
    });
    expect(copy.description).toBe(
      'This stops the upload link. Jo (the task\'s primary owner) gets "Files received for Brand reel: mark it done".',
    );
    expect(copy.confirm).toBe("Files received");
  });
  it("people past three are counted", () => {
    expect(peopleWords(["A", "B", "C", "D"])).toBe("4 people");
    expect(peopleWords(["A", "B"])).toBe("A and B");
    expect(peopleWords([])).toBe("nobody yet");
  });
});

describe("the card re-reads itself only while something moves", () => {
  it("uploading somewhere, or not", () => {
    expect(cardIsMoving(card())).toBe(false);
    expect(cardIsMoving(card({ uploading: 1 }))).toBe(true);
    expect(
      cardIsMoving(card({ uploaders: [uploader({ currentLink: false, filesUploading: 1 })] })),
    ).toBe(true);
  });
});

describe("a big batch never looks nearly done (walk fix F2)", () => {
  it("counts the files the page declared, with the rest still to send", () => {
    const u = uploader({ filesDone: 40, filesUploading: 4, declaredFiles: 757 });
    expect(uploaderFilesLine(u)).toBe("40 of 757 done · 4 in progress · 713 still to send");
  });
  it("without a declare (an older page), the files known", () => {
    expect(uploaderFilesLine(uploader({ filesDone: 3, filesUploading: 1 }))).toBe(
      "3 of 4 done · 1 in progress",
    );
  });
  it("a declare smaller than what is known never lowers the count", () => {
    expect(uploaderFilesLine(uploader({ filesDone: 10, declaredFiles: 4 }))).toBe("10 of 10 done");
  });
});

describe("a sender who went away, and hidden files skipped (walk fixes N2, R3)", () => {
  it("files stopped for 15 minutes read as not finished, never in progress for ever", () => {
    expect(uploaderFilesLine(uploader({ filesDone: 372, filesNotFinished: 3 }))).toBe(
      "372 of 375 done · 3 not finished",
    );
  });
  it("says how many hidden files the page left out", () => {
    expect(uploaderFilesLine(uploader({ filesDone: 345, hiddenSkipped: 412 }))).toBe(
      "345 of 345 done · 412 hidden files skipped",
    );
  });
});

describe("a closed link's rows (walk K3)", () => {
  it("no chips, and nothing in progress: not finished", () => {
    const u = uploader({
      filesDone: 372,
      filesUploading: 3,
      stuckSince: ago(23),
      saidDoneAt: ago(30),
    });
    // Calm (design 4): no chip at all; "said I'm done" is plain words in the line.
    expect(uploaderChips(u, NOW, false)).toEqual([]);
    expect(uploaderFilesLine(u, false)).toBe('372 of 375 done · 3 not finished · said "I\'m done"');
  });
  it("an open link keeps its alarm", () => {
    const u = uploader({ filesUploading: 3, stuckSince: ago(23) });
    expect(uploaderChips(u, NOW)[0]?.tone).toBe("danger");
  });
});

describe("walk fixes, 10 Dec 2026", async () => {
  const { browserWords, maskedLink, nameParts } = await import("../domain/card-view");

  it("cuts a long name in the middle, keeping its ending; never a name to check first", () => {
    expect(nameParts("A001_C002_0101XY_001.mov")).toEqual({
      head: "A001_C002_01",
      tail: "01XY_001.mov",
    });
    expect(nameParts("short.mov")).toBeNull();
    expect(nameParts("holiday_video_from_the_beach_trip.mp4.exe")).toBeNull();
    // Emoji and other wide characters are never split in half.
    expect(nameParts("🎬".repeat(30))?.tail).toBe("🎬".repeat(12));
  });

  it("masks the link's secret part", () => {
    expect(maskedLink("https://app.example.in")).toBe("app.example.in/upload#…");
    expect(maskedLink(undefined)).toBe("/upload#…");
    expect(maskedLink("not a url")).toBe("/upload#…");
  });

  it("says a browser in words", () => {
    const chromeWindows =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
    const safariPhone =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
    const edge = `${chromeWindows} Edg/131.0`;
    expect(browserWords(chromeWindows)).toBe("Chrome on Windows");
    expect(browserWords(safariPhone)).toBe("Safari on iPhone");
    expect(browserWords(edge)).toBe("Edge on Windows");
    expect(browserWords("Mozilla/5.0 (Linux; Android 14) Mobile")).toBe("Android");
    expect(browserWords("curl/8.0")).toBe("Unknown browser");
  });
});

describe("the sheet's groups (v4.5.1 G3)", () => {
  it("files Drive still has first, the removed ones apart, each in its own order", () => {
    const files = [
      { id: "1", state: "missing_in_drive" },
      { id: "2", state: "done" },
      { id: "3", state: "missing_in_drive" },
      { id: "4", state: "uploading" },
    ];
    const { current, removed } = sheetGroups(files);
    expect(current.map((f) => f.id)).toEqual(["2", "4"]);
    expect(removed.map((f) => f.id)).toEqual(["1", "3"]);
    expect(removedGroupWords(118)).toBe("118 removed in Drive");
  });
});
