import { describe, expect, it } from "vitest";

import {
  bannerOf,
  batchKey,
  byFolder,
  engineOpening,
  ETA_START,
  etaStep,
  etaWords,
  folderOf,
  hiddenInFolder,
  HIDDEN_STALL_MS,
  interruptedWhileHidden,
  overallLine,
  overallOf,
  overallTitle,
  receivedSizes,
  receivedTitle,
  type PageFile,
  progressWords,
  rowOf,
  sentOf,
  rowOrder,
  secondsLeft,
  welcomeWords,
} from "../components/upload-page-model";

function file(over: Partial<PageFile> = {}): PageFile {
  return {
    key: "k1",
    name: "IMG_0420.MOV",
    relativePath: "",
    size: 980_000_000,
    queued: false,
    engine: null,
    verdict: null,
    waiting: null,
    notSent: false,
    ...over,
  };
}

describe("a file's row (sample §2, §3)", () => {
  it("uploading shows how far it got", () => {
    const row = rowOf(
      file({ engine: { state: "uploading", sent: 410_000_000, total: 980_000_000 } }),
    );
    expect(row).toMatchObject({ label: "Uploading", tone: "info", line: "391 of 935 MB · 41%" });
  });
  it("offline is Paused, waiting for connection", () => {
    const row = rowOf(
      file({ engine: { state: "paused", sent: 410_000_000, total: 980_000_000, why: "offline" } }),
    );
    expect(row).toMatchObject({ label: "Paused", line: "391 of 935 MB · waiting for connection" });
  });
  it("Done only on the server's answer (F1); before it, still on its way", () => {
    const sent = file({ engine: { state: "done", driveFileId: "d1" } });
    // v4.5.1 G1: Google has every byte and MaxOff is checking: "Finishing…".
    expect(rowOf(sent).label).toBe("Finishing…");
    expect(rowOf({ ...sent, verdict: { state: "done" } })).toMatchObject({
      label: "Done",
      tone: "success",
      finished: true,
    });
    expect(rowOf({ ...sent, verdict: { state: "failed", reason: "damaged" } })).toMatchObject({
      label: "Failed",
      tone: "danger",
      line: "Failed: damaged on the way. Send it again.",
      retry: true,
    });
  });
  it("a failed chunk loop offers Retry; an unreadable file asks to choose it again", () => {
    expect(
      rowOf(file({ engine: { state: "failed", reason: "Google answered 503", canRetry: true } })),
    ).toMatchObject({ label: "Failed", retry: true });
    expect(
      rowOf(
        file({
          engine: { state: "failed", reason: "unreadable: NotReadableError", canRetry: true },
        }),
      ),
    ).toMatchObject({ retry: false, line: expect.stringContaining("Choose it again") });
  });
  it("refusals: already sent, the link stopped, held for space, waiting for a limit", () => {
    expect(rowOf(file({ engine: { state: "refused", refused: "already_sent" } }))).toMatchObject({
      label: "Already sent",
      finished: true,
    });
    expect(rowOf(file({ notSent: true })).label).toBe("Not sent");
    expect(rowOf(file({ waiting: "no_space" }))).toMatchObject({
      label: "Held",
      line: "935 MB · doesn't fit right now, tried again every minute",
      finished: false,
    });
    expect(rowOf(file({ waiting: "daily_limit" })).label).toBe("Waiting");
  });
  it("in progress first, then failed, then waiting, then finished", () => {
    const up = file({ engine: { state: "uploading", sent: 1, total: 2 } });
    const failed = file({ engine: { state: "failed", reason: "x", canRetry: true } });
    const waiting = file({ engine: { state: "waiting" } });
    const done = file({ verdict: { state: "done" } });
    expect([done, waiting, failed, up].sort((a, b) => rowOrder(a) - rowOrder(b))).toEqual([
      up,
      failed,
      waiting,
      done,
    ]);
  });
});

describe("the overall line", () => {
  const files = [
    file({ key: "a", size: 1_000_000_000, verdict: { state: "done" } }),
    file({
      key: "b",
      size: 2_000_000_000,
      engine: { state: "uploading", sent: 500_000_000, total: 2_000_000_000 },
    }),
    file({
      key: "c",
      size: 1_000_000_000,
      engine: { state: "failed", reason: "x", canRetry: true },
    }),
    file({ key: "d", size: 5_000_000, queued: true }),
  ];
  it("counts what was handed over, not the ready list", () => {
    const overall = overallOf(files);
    expect(overall).toMatchObject({
      done: 1,
      total: 3,
      failed: 1,
      sent: 1_500_000_000,
      bytes: 4_000_000_000,
    });
    expect(overallTitle(overall)).toBe("1 of 3 done · 1 failed");
    expect(overallLine(overall, { offline: false, secondsLeft: 500 })).toBe(
      "1.4 of 3.7 GB · about 8 min left",
    );
    expect(overallLine(overall, { offline: true, secondsLeft: 500 })).toBe(
      "1.4 of 3.7 GB · paused",
    );
  });
  it("while a file is held for space, no time is told (H2)", () => {
    const held = [
      file({ key: "a", size: 2_000_000, verdict: { state: "done" } }),
      file({ key: "b", size: 3_000_000, waiting: "no_space" }),
      file({ key: "c", size: 4_000_000, waiting: "no_space" }),
    ];
    const overall = overallOf(held);
    expect(overall.anyHeld).toBe(true);
    expect(overallLine(overall, { offline: false, secondsLeft: 300 })).toBe(
      "1.9 of 8.6 MB · waiting for space",
    );
    // One still sending beside them: still no time while any file waits for room.
    expect(overallOf([...held, ...files.slice(1, 2)]).anyHeld).toBe(true);
    expect(overallOf(files).anyHeld).toBe(false);
  });
  it("the finished screen splits what was sent now from what was already there", () => {
    const base = {
      total: 217,
      failed: 0,
      unsendable: 0,
      sent: 0,
      confirmed: 0,
      allFinished: true,
      moving: false,
      anyHeld: false,
    };
    const all = { ...base, done: 217, bytes: 717 * 1024 ** 2, skipped: 0, skippedBytes: 0 };
    expect(receivedTitle(all)).toBe("All 217 files received");
    // v4.5.1 G2: one file is never "All 1 file".
    const one = { ...all, total: 1, unsendable: 0, skipped: 0 };
    expect(receivedTitle(one)).toBe("1 file received");
    expect(receivedTitle({ ...one, skipped: 1 })).toBe("1 file already received earlier");
    expect(receivedSizes(all)).toBe("717 MB sent to the studio");
    const mostly = { ...all, skipped: 215, skippedBytes: 715 * 1024 ** 2 };
    expect(receivedTitle(mostly)).toBe("2 sent · 215 already received earlier");
    expect(receivedSizes(mostly)).toBe("2 MB sent now · 715 MB already with the studio");
    expect(receivedTitle({ ...all, skipped: 217, skippedBytes: all.bytes })).toBe(
      "All 217 files already received earlier",
    );
  });

  it("all finished once every handed-over file is done or not sendable", () => {
    expect(overallOf([file({ verdict: { state: "done" } })]).allFinished).toBe(true);
    expect(overallOf(files).allFinished).toBe(false);
    expect(overallOf([]).allFinished).toBe(false);
  });
  it("the time left, as people say it", () => {
    expect(etaWords(10)).toBe(" · less than a minute left");
    expect(etaWords(600)).toBe(" · about 10 min left");
    expect(etaWords(1_330)).toBe(" · about 20 min left");
    expect(etaWords(4_000)).toBe(" · about an hour left");
    expect(etaWords(9_000)).toBe(" · about 3 h left");
    expect(etaWords(null)).toBe("");
  });
  it("many small files: the time left from files per second, not bytes (walk fix F1)", () => {
    // The owner's folder: 757 files, 127 MB; 97 done, 6.7 MB sent, 1.5 files and 16 KB a second.
    const many = {
      done: 97,
      total: 757,
      failed: 0,
      unsendable: 0,
      sent: 6_700_000,
      confirmed: 6_700_000,
      bytes: 127_000_000,
    };
    expect(
      secondsLeft(
        { ...many, allFinished: false, moving: true, anyHeld: false, skipped: 0, skippedBytes: 0 },
        16_000,
        1.5,
      ),
    ).toBe(440);
    expect(
      etaWords(
        secondsLeft(
          {
            ...many,
            allFinished: false,
            moving: true,
            anyHeld: false,
            skipped: 0,
            skippedBytes: 0,
          },
          16_000,
          1.5,
        ),
      ),
    ).toBe(" · about 7 min left");
    // Large files: bytes decide.
    const big = {
      done: 1,
      total: 3,
      failed: 0,
      unsendable: 0,
      sent: 1_000_000_000,
      confirmed: 1_000_000_000,
      bytes: 4_000_000_000,
    };
    expect(
      secondsLeft(
        { ...big, allFinished: false, moving: true, anyHeld: false, skipped: 0, skippedBytes: 0 },
        5_000_000,
        0.01,
      ),
    ).toBe(600);
    expect(
      secondsLeft(
        { ...many, allFinished: false, moving: true, anyHeld: false, skipped: 0, skippedBytes: 0 },
        16_000,
        null,
      ),
    ).toBeNull();
  });
  it("progress words share a unit where they can", () => {
    expect(progressWords(120_000_000, 1_100_000_000)).toBe("114 MB of 1 GB · 10%");
  });
});

describe("the server's start answer, for the engine", () => {
  it("a session, a final refusal, or a wait to ask again after", () => {
    expect(
      engineOpening({ kind: "start", sessionUrl: "https://x", fileId: "f", resumed: true }),
    ).toEqual({
      session: { sessionUrl: "https://x", fileId: "f", resumed: true },
    });
    expect(engineOpening({ kind: "already_sent", refused: "already_sent" })).toEqual({
      refused: "already_sent",
      wait: null,
    });
    expect(engineOpening({ kind: "held", refused: "no_space", fileId: "f" })).toMatchObject({
      refused: "no_space",
      wait: { reason: "no_space" },
    });
    expect(
      engineOpening({ kind: "wait", refused: "limit", reason: "daily_limit", waitSeconds: 900 }),
    ).toEqual({ refused: "limit", wait: { reason: "daily_limit", seconds: 900 } });
    expect(engineOpening({ kind: "refused", refused: "too_big" })).toEqual({
      refused: "too_big",
      wait: null,
    });
  });
  it("one banner at a time, the most important first", () => {
    expect(bannerOf([file({ waiting: "no_space" }), file({ waiting: "daily_limit" })], false)).toBe(
      "daily_limit",
    );
    expect(bannerOf([file({ waiting: "too_many" })], false)).toBe("too_many");
    // Waiting its turn is said in the file's own row (v7.5): nobody has to slow down.
    expect(bannerOf([file({ waiting: "busy" })], false)).toBeNull();
    expect(rowOf(file({ waiting: "busy" })).line).toContain("waiting its turn, starts by itself");
    expect(bannerOf([file({ waiting: "drive_unavailable" })], true)).toBe("stopped");
    expect(bannerOf([file()], false)).toBeNull();
  });
});

describe("folders and the welcome back", () => {
  it("a chosen folder keeps its path; loose files come first", () => {
    expect(folderOf("Day 1/CAM A/A001_C001.MP4")).toBe("Day 1/CAM A");
    expect(folderOf("clip.mp4")).toBe("");
    const groups = byFolder([
      { relativePath: "Day 2", n: 1 },
      { relativePath: "", n: 2 },
      { relativePath: "Day 1/CAM A", n: 3 },
    ]);
    expect(groups.map(([folder]) => folder)).toEqual(["", "Day 1/CAM A", "Day 2"]);
  });
  it("what this device sent before, and what didn't finish (screen J)", () => {
    const own = [
      { name: "a.mov", relativePath: "", sizeBytes: 1, state: "done" as const },
      { name: "b.mov", relativePath: "", sizeBytes: 1, state: "uploading" as const },
    ];
    expect(welcomeWords(own)).toEqual({
      line: "1 of 2 files arrived from this device. Choose the same folder or files again: only the 1 not received is sent.",
      unfinished: [own[1]],
    });
    expect(welcomeWords([own[0]!]).line).toBe("1 file arrived from this device.");
  });
  it("counts the whole batch the device chose, files never started included (walk fix R1)", () => {
    const own = [
      { name: "a.mov", relativePath: "Shoot", sizeBytes: 5, state: "done" as const },
      { name: "b.mov", relativePath: "Shoot", sizeBytes: 6, state: "uploading" as const },
    ];
    const batch = ["a.mov", "b.mov", "c.mov", "d.mov"].map((name, i) =>
      batchKey("Shoot", name, i + 5),
    );
    expect(welcomeWords(own, batch).line).toBe(
      "1 of 4 files arrived from this device. Choose the same folder or files again: only the 3 not received are sent.",
    );
    expect(welcomeWords([own[0]!], [batch[0]!]).line).toBe("1 file arrived from this device.");
  });
});

describe("interruptedWhileHidden: 'Carrying on' only after a real interruption (owner walk, 10 Dec)", () => {
  const base = {
    hiddenMs: 5_000,
    sentAtHide: 10,
    sentAtShow: 10,
    froze: false,
    wentOffline: false,
  };

  it("a tab switch while bytes kept flowing: no", () => {
    expect(interruptedWhileHidden({ ...base, hiddenMs: 120_000, sentAtShow: 50 })).toBe(false);
  });

  it("a short look away with no chunk confirmed yet: no (a chunk can take half a minute)", () => {
    expect(interruptedWhileHidden({ ...base, hiddenMs: HIDDEN_STALL_MS - 1 })).toBe(false);
  });

  it("hidden a minute or more with nothing confirmed: yes", () => {
    expect(interruptedWhileHidden({ ...base, hiddenMs: HIDDEN_STALL_MS })).toBe(true);
  });

  it("the browser froze the page (a locked phone): yes, however short", () => {
    expect(interruptedWhileHidden({ ...base, froze: true, sentAtShow: 50 })).toBe(true);
  });

  it("the connection dropped while hidden: yes, however short", () => {
    expect(interruptedWhileHidden({ ...base, wentOffline: true, sentAtShow: 50 })).toBe(true);
  });
});

describe("etaStep: a steady time left from jumpy small files (owner walk, 10 Dec 2026)", () => {
  const overallAt = (done: number) => ({
    done,
    total: 757,
    failed: 0,
    unsendable: 0,
    sent: done * 168_000,
    confirmed: done * 168_000,
    bytes: 757 * 168_000,
    allFinished: false,
    moving: true,
    anyHeld: false,
    skipped: 0,
    skippedBytes: 0,
  });
  /** A run sampled every 2 s, the files done at each sample given by `doneAt`. */
  function run(doneAt: (sample: number) => number, samples: number) {
    let state = ETA_START;
    const shown: Array<number | null> = [];
    for (let i = 0; i <= samples; i += 1) {
      const done = doneAt(i);
      state = etaStep(state, {
        at: i * 2_000,
        sent: done * 168_000,
        done,
        overall: overallAt(done),
      });
      shown.push(state.shown);
    }
    return shown;
  }

  it("shows nothing until a file has finished, then until 3 more have (or 15 s)", () => {
    // Folders being made: no file done for 20 s, then 4 files every 2 s.
    const shown = run((i) => (i < 10 ? 0 : (i - 9) * 4), 14);
    expect(shown.slice(0, 11).every((value) => value === null)).toBe(true);
    expect(shown[11]).not.toBeNull();
    // A slow pace: one file every 8 s (first at 8 s) shows 15 s after the first file.
    const slow = run((i) => Math.floor(i / 4), 14);
    expect(slow.slice(0, 12).every((value) => value === null)).toBe(true);
    expect(slow[12]).not.toBeNull();
  });

  it("a slow start never inflates the estimate (owner's walk W2: 9 min for a 53 s job)", () => {
    // 20 s before the first file, then 2 files a second: 757 files take about 6 min more.
    const shown = run((i) => (i < 10 ? 0 : Math.min(757, (i - 9) * 4)), 20);
    const first = shown.find((value) => value !== null)!;
    expect(first).toBeGreaterThan(300);
    expect(first).toBeLessThan(420);
  });

  it("a jumpy pace (bursts of 0 and 12 files) stays within 2x between updates", () => {
    // Bursts: 12 files in one 2 s window, none in the next; 3 files a second on average.
    const shown = run((i) => Math.floor(i / 2) * 12, 120).filter((v): v is number => v !== null);
    for (let i = 1; i < shown.length; i += 1) {
      const ratio = shown[i]! / shown[i - 1]!;
      expect(ratio).toBeGreaterThan(0.45);
      expect(ratio).toBeLessThan(2.2);
    }
    // At 3 files a second, 757 files take about 4 min: the estimate lands near what is left.
    const at60s = run((i) => Math.floor(i / 2) * 12, 120)[30]!;
    expect(at60s).toBeGreaterThan(100);
    expect(at60s).toBeLessThan(300);
  });

  it("a real slowdown shows gradually, never as a sudden jump", () => {
    // 5 files a second for 60 s, then 0.5 a second.
    const doneAt = (i: number) => (i <= 30 ? i * 10 : 300 + (i - 30));
    const shown = run(doneAt, 60);
    const before = shown[30]!;
    // Within 20 s of the change it moves, but never by a jump of 2x or more.
    expect(shown[40]!).toBeLessThan(before * 2);
    // Later the slower pace shows.
    expect(shown[60]!).toBeGreaterThan(before * 2);
  });
});

describe("hidden and system files in a folder are left out (owner, 10 Dec 2026)", () => {
  it.each([
    ["Portfolio/.git/objects/ab/cdef12", true],
    ["Shoot/.DS_Store", true],
    ["Shoot/._A001.mov", true],
    ["Shoot/.Spotlight-V100/Store-V2/x", true],
    ["Shoot/__MACOSX/A001.mov", true],
    ["Site/node_modules/react/index.js", true],
    ["Shoot/Thumbs.db", true],
    ["Shoot/DESKTOP.INI", true],
    ["Shoot/Day 1/A001.mov", false],
    ["Shoot/thumbs.db.mov", false],
    ["Shoot/notes.txt", false],
    // Picked on its own: always sent.
    [".DS_Store", false],
    ["Thumbs.db", false],
  ])("%s → %s", (path, hidden) => {
    expect(hiddenInFolder(path)).toBe(hidden);
  });
});

describe("the page's total and its rows count the same bytes (v4.5.1 G1)", () => {
  // The owner's screenshot: one 75.7 MB file, the header at "24 of 75.7 MB", the row at 43.9 MB.
  const MB = 1024 ** 2;
  const one = (key: string, sent: number, inFlight: number) =>
    file({
      key,
      size: 75.7 * MB,
      engine: { state: "uploading", sent, inFlight, total: 75.7 * MB },
    });
  it("the total is the sum of the rows at every update; the time left keeps confirmed bytes", () => {
    const updates = [
      [one("a", 0, 8 * MB), one("b", 0, 0)],
      [one("a", 24 * MB, 19.9 * MB), one("b", 8 * MB, 8 * MB)],
      [one("a", 48 * MB, 27.7 * MB), one("b", 16 * MB, 16 * MB)],
    ];
    for (const files of updates) {
      const overall = overallOf(files);
      expect(overall.sent).toBe(files.reduce((n, f) => n + sentOf(f), 0));
      for (const f of files) {
        const going = Math.min(
          f.size,
          f.engine!.state === "uploading" ? f.engine!.sent + (f.engine!.inFlight ?? 0) : 0,
        );
        expect(sentOf(f)).toBe(going);
      }
      expect(overall.confirmed).toBe(
        files.reduce((n, f) => n + (f.engine!.state === "uploading" ? f.engine!.sent : 0), 0),
      );
    }
    const shot = overallOf([one("a", 24 * MB, 19.9 * MB)]);
    expect(overallLine(shot, { offline: false, secondsLeft: null })).toMatch(/^43\.9 of 75\.7 MB/);
    expect(rowOf(one("a", 24 * MB, 19.9 * MB)).line).toMatch(/^43\.9 of 75\.7 MB/);
  });
  it("every byte sent and Google not answered yet: Finishing…, not Uploading 100 %", () => {
    expect(rowOf(one("a", 67.7 * MB, 8 * MB))).toMatchObject({ label: "Finishing…", tone: "info" });
    expect(rowOf(one("a", 60 * MB, 8 * MB)).label).toBe("Uploading");
  });
});
