import { describe, expect, it } from "vitest";

import type { UploadCard, UploadCardUploader, UploaderSheetFile } from "../domain/card";
import {
  cardIsMoving,
  everyoneSent,
  FIRST_SENDERS,
  firstSenders,
  senderWord,
  stillUploadingWords,
  sendersInView,
  madeWithOldKey,
} from "../domain/card-view";
import {
  activityWords,
  checkBeforeOpening,
  driveFileUrl,
  fileChip,
  fileLine,
  fileNotes,
  fileTag,
  peopleIn,
  removedGroupWords,
  senderFacts,
  sendersBefore,
  sendersSummary,
  sheetGroups,
  stoppedLine,
  uploaderProgress,
} from "../domain/panel-view";
import { sizeOfWords } from "@/core/lib/size-words";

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

describe("the card's words", () => {
  it("bytes share a unit where they can", () => {
    expect(sizeOfWords(3_100_000_000, 5_400_000_000)).toBe("2.9 of 5 GB");
    expect(sizeOfWords(640_000_000, 1_200_000_000)).toBe("610 MB of 1.1 GB");
  });
  it("last activity: just now, minutes ago, the time today, the day before", () => {
    expect(activityWords(ago(0.5), NOW)).toBe("just now");
    expect(activityWords(ago(18), NOW)).toBe("18 min ago");
    expect(activityWords("2026-11-18T07:44:00.000Z", NOW)).toBe("1:14 pm");
    expect(activityWords("2026-11-17T12:10:00.000Z", NOW)).toBe("17 Nov, 5:40 pm");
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

/** v5.5: a word on the calm card, and everything else one tap in. */
describe("a sender on the calm card: a word only while something isn't in", () => {
  const word = (over: Partial<UploadCardUploader>, linkOpen = true) =>
    senderWord(uploader(over), NOW, linkOpen);

  it("says nothing once everything is in", () => {
    expect(word({ filesDone: 24, saidDoneAt: ago(5) })).toBeNull();
    expect(word({ filesDone: 24, declaredFiles: 24 })).toBeNull();
    expect(word({ filesDone: 24, saidDoneAt: ago(5) }, false)).toBeNull();
  });

  it("is uploading while files move, or are still to start", () => {
    expect(word({ filesDone: 6, filesUploading: 3 })).toEqual({
      word: "Uploading",
      kind: "coming",
    });
    // Between two files of a big batch: 713 more were declared.
    expect(word({ filesDone: 44, declaredFiles: 757, lastActivityAt: ago(2) })?.kind).toBe(
      "coming",
    );
  });

  it("is stuck once nothing has moved for 15 minutes", () => {
    expect(word({ filesDone: 6, filesNotFinished: 1, stuckSince: ago(18) })).toEqual({
      word: "Stuck",
      kind: "stuck",
    });
    // The page was closed with files never started: no file is "uploading", yet they aren't coming.
    expect(word({ filesDone: 40, declaredFiles: 757, lastActivityAt: ago(16) })?.kind).toBe(
      "stuck",
    );
  });

  it("waits for room in Drive, and says what failed", () => {
    expect(word({ filesDone: 2, filesHeld: 3, filesUploading: 1 })).toEqual({
      word: "Waiting for space",
      kind: "held",
    });
    expect(word({ filesDone: 2, filesFailed: 1 })).toEqual({ word: "1 failed", kind: "failed" });
  });

  it("on a stopped link counts what was never sent, and raises no alarm", () => {
    expect(word({ filesDone: 372, filesUploading: 3, stuckSince: ago(23) }, false)).toEqual({
      word: "3 not sent",
      kind: "missing",
    });
    expect(word({ filesDone: 286, declaredFiles: 379 }, false)?.word).toBe("93 not sent");
  });
});

describe("many senders on one task: the card names a few, the panel has them all", () => {
  const crowd = (
    count: number,
    over: (index: number) => Partial<UploadCardUploader> = () => ({}),
  ) =>
    Array.from({ length: count }, (_, index) =>
      uploader({ id: `u${index}`, name: `P${index}`, filesDone: 1, ...over(index) }),
    );
  const names = (senders: UploadCardUploader[], linkOpen = true) =>
    firstSenders(senders, NOW, linkOpen).shown.map((one) => one.name);

  it("names everyone up to one more than five", () => {
    expect(names(crowd(FIRST_SENDERS + 1))).toHaveLength(FIRST_SENDERS + 1);
    expect(firstSenders(crowd(FIRST_SENDERS + 1), NOW, true).rest).toBeNull();
    expect(firstSenders(crowd(12), NOW, true)).toMatchObject({
      shown: crowd(5),
      rest: { people: 7, words: null, wrong: false },
    });
  });

  it("whoever has something wrong is always among them, in the same order", () => {
    const stuck = { filesNotFinished: 1, stuckSince: ago(18) };
    expect(names(crowd(12, (index) => (index === 9 ? stuck : {})))).toEqual([
      "P0",
      "P1",
      "P2",
      "P3",
      "P9",
    ]);
    // On a stopped link nothing is wrong any more.
    expect(
      names(
        crowd(12, (index) => (index === 9 ? stuck : {})),
        false,
      ),
    ).not.toContain("P9");
  });

  it("says what is still so among the rest", () => {
    const rest = (over: (index: number) => Partial<UploadCardUploader>) =>
      firstSenders(crowd(12, over), NOW, true).rest;
    expect(rest((index) => (index > 6 ? { filesUploading: 1 } : {}))).toEqual({
      people: 7,
      words: "5 uploading",
      wrong: false,
    });
    expect(rest(() => ({ filesFailed: 1 }))).toEqual({
      people: 7,
      words: "7 didn't finish",
      wrong: true,
    });
  });
});

describe("a sender in full", () => {
  const facts = (over: Partial<UploadCardUploader>, linkOpen = true) =>
    senderFacts(uploader(over), NOW, linkOpen);
  const GB = 1024 ** 3;

  it("how far, how much, and when it last moved", () => {
    expect(
      facts({
        filesDone: 6,
        filesUploading: 3,
        bytesDone: 12.8 * GB,
        bytesTotal: 19.2 * GB,
        lastActivityAt: ago(5),
      }),
    ).toBe("6 of 9 files · 12.8 of 19.2 GB · 3 in progress · 5 min ago");
  });

  it("a big batch never looks nearly done (walk fix F2)", () => {
    expect(facts({ filesDone: 40, filesUploading: 4, declaredFiles: 757, bytesDone: 2 * GB })).toBe(
      "40 of 757 files · 2 GB so far · 4 in progress · 713 still to send · just now",
    );
    // A declare smaller than what is known never lowers the count.
    expect(facts({ filesDone: 10, declaredFiles: 4, bytesDone: GB })).toBe(
      "10 files · 1 GB · just now",
    );
  });

  it("all in: the total, and that they said so", () => {
    expect(facts({ filesDone: 24, bytesDone: 38.6 * GB, saidDoneAt: ago(18) })).toBe(
      '24 files · 38.6 GB · said "I\'m done" 18 min ago',
    );
    expect(facts({ filesDone: 1, bytesDone: GB })).toBe("1 file · 1 GB · just now");
    // Gone quiet with every started file in, without a word from them.
    expect(
      facts({ filesDone: 1, bytesDone: GB, looksFinished: true, lastActivityAt: ago(12) }),
    ).toBe("1 file · 1 GB · looks finished · 12 min ago");
  });

  it("says that they said they're done also while something of theirs isn't in", () => {
    expect(
      facts({
        filesDone: 2,
        filesUploading: 1,
        bytesDone: GB,
        bytesTotal: 2 * GB,
        saidDoneAt: ago(3),
      }),
    ).toBe('2 of 3 files · 1 of 2 GB · 1 in progress · said "I\'m done" 3 min ago');
  });

  it("what is wrong comes before the time", () => {
    expect(
      facts({
        filesDone: 7,
        filesUploading: 2,
        filesHeld: 1,
        filesFailed: 1,
        filesRemoved: 1,
        hiddenSkipped: 412,
        bytesDone: GB,
        bytesTotal: 2 * GB,
      }),
    ).toBe(
      "7 of 11 files · 1 of 2 GB · 2 in progress · 1 waiting for space · 1 failed · 1 removed in Drive · 412 hidden files skipped · just now",
    );
    expect(
      facts({
        filesDone: 2,
        filesNotFinished: 1,
        bytesDone: GB,
        bytesTotal: 2 * GB,
        stuckSince: ago(18),
      }),
    ).toBe("2 of 3 files · 1 of 2 GB · 1 not finished · stuck 18 min");
  });

  it("a stopped link: what was never sent, and what never finished (walk K3)", () => {
    expect(facts({ filesDone: 286, declaredFiles: 379, bytesDone: 822 * 1024 ** 2 }, false)).toBe(
      "286 of 379 files · 822 MB received · 93 not sent · just now",
    );
    expect(
      facts(
        { filesDone: 372, filesUploading: 3, bytesDone: GB, bytesTotal: GB, looksFinished: true },
        false,
      ),
    ).toBe("372 of 375 files · 1 of 1 GB · 3 not finished · just now");
  });

  it("removed files are not received (v4.5.1 F2)", () => {
    // A binned folder's 118, then the same 118 again.
    expect(facts({ filesDone: 118, filesRemoved: 118, bytesDone: 363 * 1024 ** 2 })).toBe(
      "118 files · 363 MB · 118 removed in Drive · just now",
    );
    expect(facts({ filesRemoved: 3 })).toBe("3 removed in Drive · just now");
  });
});

describe("all the senders together", () => {
  const GB = 1024 ** 3;

  it("how many people, how many files of how many, how much, and what is gone from Drive", () => {
    expect(
      sendersSummary([
        uploader({ id: "a", name: "Sam", filesDone: 12, bytesDone: 20 * GB }),
        uploader({
          id: "b",
          name: "Alex",
          filesDone: 18,
          filesUploading: 1,
          declaredFiles: 21,
          bytesDone: 31.4 * GB,
        }),
      ]),
    ).toBe("2 people · 30 of 33 files · 51.4 GB");
    // Removed in Drive is not received (v4.5.1 F2).
    expect(
      sendersSummary([uploader({ filesDone: 118, filesRemoved: 118, bytesDone: 363 * 1024 ** 2 })]),
    ).toBe("1 person · 118 files · 363 MB · 118 removed in Drive");
    expect(sendersSummary([uploader({ filesDone: 1, bytesDone: GB })])).toBe(
      "1 person · 1 file · 1 GB",
    );
  });

  it("one person who used two links is one person (v4.5.1 F7)", () => {
    const first = uploader({ id: "a", linkId: "l1", currentLink: false, name: "Walk Tester" });
    const again = uploader({ id: "b", linkId: "l2", name: "walk tester " });
    expect(peopleIn([first, again])).toBe(1);
    // Accents and case are one name; two devices with one name on one link stay two people.
    expect(
      peopleIn([
        uploader({ id: "x", linkId: "l1", name: "José" }),
        uploader({ id: "y", linkId: "l2", name: "JOSE" }),
        uploader({ id: "z", linkId: "l2", name: "jose" }),
      ]),
    ).toBe(2);
    expect(peopleIn([])).toBe(0);
  });

  it("whoever isn't with the version in view is with the one they sent for", () => {
    const early = ago(300);
    const late = ago(100);
    const uploaders = [
      uploader({ id: "now", name: "Meera" }),
      uploader({ id: "one", currentLink: false, name: "Sam", lastActivityAt: ago(400) }),
      uploader({ id: "two", currentLink: false, name: "Alex", lastActivityAt: ago(150) }),
      // Nothing of theirs arrived, so no version names them: the first one after they last sent has them.
      uploader({
        id: "none",
        currentLink: false,
        name: "Jo",
        filesFailed: 2,
        lastActivityAt: ago(350),
      }),
      // Still sending as the last version was handed in.
      uploader({
        id: "after",
        currentLink: false,
        name: "Kim",
        filesFailed: 1,
        lastActivityAt: ago(90),
      }),
    ];
    const before = sendersBefore(
      uploaders,
      [{ id: "now" }],
      [
        { version: 2, submittedAt: late, senders: ["two"] },
        { version: 1, submittedAt: early, senders: ["one"] },
      ],
    );
    expect([...before].map(([version, who]) => [version, who.map((one) => one.id)])).toEqual([
      [1, ["one", "none"]],
      [2, ["two", "after"]],
    ]);
    expect(sendersBefore(uploaders, uploaders, []).size).toBe(0);
  });
});

describe("who sends for the version in view", () => {
  const ids = (list: { id: string }[]) => list.map((one) => one.id);
  const old = (id: string, minutes: number) =>
    uploader({ id, currentLink: false, filesDone: 0, lastActivityAt: ago(minutes) });

  it("whoever sent by a link stopped and replaced since stays, with nothing of theirs in yet", () => {
    const uploaders = [uploader({ id: "new" }), old("alex", 10)];
    expect(ids(sendersInView(uploaders, true, [], []))).toEqual(["new", "alex"]);
    // The version before is somebody else's: they last sent after it was handed in.
    const before = [{ handedInAt: ago(60), senders: ["sam"] }];
    expect(ids(sendersInView(uploaders, true, [], before))).toEqual(["new", "alex"]);
  });

  it("not whoever a version handed in names, or who last sent before it was", () => {
    const before = [{ handedInAt: ago(60), senders: ["sam"] }];
    const uploaders = [old("sam", 5), old("jo", 90), old("kim", 30)];
    expect(ids(sendersInView(uploaders, true, [], before))).toEqual(["kim"]);
    expect(ids(sendersInView(uploaders, true, ["jo"], before))).toEqual(["jo", "kim"]);
  });

  it("on a task cancelled with a version unfinished, they sent for that one", () => {
    const before = [{ handedInAt: null, senders: [] }];
    expect(sendersInView([old("alex", 5)], false, [], before)).toEqual([]);
  });
});

describe("the question before Stop link warns of files on their way", () => {
  it("from whom, and that they're kept if they finish", () => {
    expect(stillUploadingWords([uploader({ filesDone: 3 })])).toBeNull();
    expect(
      stillUploadingWords([
        uploader({ name: "Alex", filesUploading: 1 }),
        uploader({ filesDone: 3 }),
      ]),
    ).toBe("1 file is still uploading from Alex. If it finishes, it's kept.");
    expect(
      stillUploadingWords([
        uploader({ name: "Sam", filesUploading: 2 }),
        uploader({ name: "Alex", filesUploading: 1 }),
      ]),
    ).toBe("3 files are still uploading from Sam and Alex. If they finish, they're kept.");
    const four = ["Sam", "Alex", "Jordan", "Kim"].map((name) =>
      uploader({ name, filesUploading: 1 }),
    );
    expect(stillUploadingWords(four)).toContain("4 files are still uploading from 4 people.");
    // Another link's, which stopped already.
    expect(stillUploadingWords([uploader({ currentLink: false, filesUploading: 1 })])).toBeNull();
  });
});

describe("everyone has finished: the one moment the card asks to stop the link", () => {
  const done = { filesDone: 3, saidDoneAt: ago(1) };
  const sent = (...senders: Partial<UploadCardUploader>[]) =>
    everyoneSent(
      card({ uploaders: senders.map((one, index) => uploader({ id: `u${index}`, ...one })) }),
    );

  it("when each said so, or went quiet with everything in", () => {
    expect(sent(done, { filesDone: 9, looksFinished: true })).toBe(true);
  });

  it("not while someone may still be sending", () => {
    expect(sent(done, { filesDone: 9 })).toBe(false);
    expect(sent(done, { filesDone: 1, filesUploading: 1, saidDoneAt: ago(1) })).toBe(false);
    expect(sent(done, { filesDone: 1, filesHeld: 1, saidDoneAt: ago(1) })).toBe(false);
    expect(sent()).toBe(false);
  });

  it("only on the link that works, whatever came by an earlier one", () => {
    expect(sent(done, { currentLink: false, filesDone: 1, filesUploading: 1 })).toBe(true);
    expect(everyoneSent(card({ state: "stopped", uploaders: [uploader(done)] }))).toBe(false);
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

describe("walk fixes, 10 Dec 2026", async () => {
  const { browserWords, nameParts } = await import("../domain/panel-view");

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

describe("a link made with an older key", () => {
  const card = (state: UploadCard["state"], sealed: boolean | null) =>
    ({ state, link: sealed === null ? null : { sealed } }) as UploadCard;

  it("is one nobody stopped that opens for nobody", () => {
    expect(madeWithOldKey(card("active", false))).toBe(true);
    expect(madeWithOldKey(card("looks_finished", false))).toBe(true);
    // A working one, a stopped one, none, and a card that couldn't be read.
    expect(madeWithOldKey(card("active", true))).toBe(false);
    expect(madeWithOldKey(card("stopped", false))).toBe(false);
    expect(madeWithOldKey(card("none", null))).toBe(false);
    expect(madeWithOldKey(null)).toBe(false);
  });
});
