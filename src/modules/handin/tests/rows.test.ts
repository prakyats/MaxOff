import { describe, expect, it } from "vitest";

import { sameFileKey } from "../domain/files";
import {
  FIRST_ROWS,
  firstRows,
  isSending,
  leftOutOf,
  type ListedFile,
  needsViewer,
  onlyHere,
  restWords,
  rowWords,
  type SendingFile,
  type SendState,
  sentSoFar,
  uploadRows,
  type UploadRow,
} from "../domain/rows";

const MB = 1024 ** 2;

function listed(name: string, more: Partial<ListedFile> = {}): ListedFile {
  return {
    id: `id-${name}`,
    name,
    driveName: null,
    relativePath: "",
    size: 10 * MB,
    state: "done",
    failedReason: null,
    stuck: false,
    atLimit: false,
    mine: true,
    by: "Rohan",
    at: null,
    href: null,
    afterHandin: false,
    redo: false,
    redoneIn: null,
    canLeaveOut: true,
    canPutBack: false,
    canRetry: false,
    leftOutBy: null,
    careful: false,
    note: null,
    ...more,
  };
}

function sending(name: string, send: SendState, id: string | null = null): SendingFile {
  const facts = { name, relativePath: "", size: 10 * MB };
  return { key: sameFileKey(facts), id, ...facts, send };
}

const uploading = (sent: number, inFlight = 0): SendState => ({
  state: "uploading",
  sent: sent * MB,
  total: 10 * MB,
  inFlight: inFlight * MB,
});

const rowsOf = (
  files: ListedFile[],
  local: SendingFile[] = [],
  leaving: string[] = [],
  open = true,
): UploadRow[] => uploadRows({ listed: files, sending: local, leaving: new Set(leaving), open });

describe("uploadRows: one file is one row, from the pick to Drive", () => {
  it("keeps the row's key as the server learns of the file, lists it, and has it in Drive", () => {
    const steps = [
      rowsOf([], [sending("reel.mp4", { state: "waiting" })]),
      rowsOf([], [sending("reel.mp4", uploading(3), "f1")]),
      // The page re-read itself (a notification came in): the server lists the file too.
      rowsOf(
        [listed("reel.mp4", { id: "f1", state: "uploading" })],
        [sending("reel.mp4", uploading(5), "f1")],
      ),
      rowsOf(
        [listed("reel.mp4", { id: "f1", state: "uploading" })],
        [sending("reel.mp4", { state: "done" }, "f1")],
      ),
      rowsOf([listed("reel.mp4", { id: "f1" })], [sending("reel.mp4", { state: "done" }, "f1")]),
      // MaxOff was opened again: this device remembers nothing.
      rowsOf([listed("reel.mp4", { id: "f1" })]),
    ];
    expect(steps.map((rows) => rows.length)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(new Set(steps.map((rows) => rows[0]!.key)).size).toBe(1);
    expect(steps.map((rows) => rows[0]!.status)).toEqual([
      "waiting",
      "uploading",
      "uploading",
      "in",
      "in",
      "in",
    ]);
  });

  it("pairs by the server's id even when the server cleaned the name", () => {
    // A Mac's screenshot has a narrow no-break space before PM.
    const rows = rowsOf(
      [listed("Screenshot at 5.38 PM.png", { id: "f1", state: "uploading" })],
      [sending("Screenshot at 5.38\u202fPM.png", uploading(1), "f1")],
    );
    expect(rows).toHaveLength(1);
  });

  it("carries on with an unfinished try when the same file is picked again", () => {
    const rows = rowsOf(
      [listed("reel.mp4", { id: "f1", state: "uploading", stuck: true })],
      [sending("reel.mp4", { state: "waiting" })],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: "f1", status: "waiting" });
  });

  it("shows a colleague's file of the same name and size as its own row", () => {
    const rows = rowsOf(
      [listed("reel.mp4", { id: "hers", state: "uploading", mine: false, by: "Sneha" })],
      [sending("reel.mp4", uploading(1), "mine")],
    );
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((row) => row.key)).size).toBe(2);
    expect(rows.find((row) => row.mine)!.key).toBe(
      sameFileKey({ relativePath: "", name: "reel.mp4", size: 10 * MB }),
    );
  });

  it("is gone from the tap on Leave it out, whichever side still lists it", () => {
    const server = [listed("reel.mp4", { id: "f1", state: "uploading" })];
    expect(rowsOf(server, [sending("reel.mp4", uploading(5), "f1")], ["f1"])).toEqual([]);
    expect(rowsOf(server, [], ["f1"])).toEqual([]);
    expect(rowsOf([], [sending("reel.mp4", { state: "refused", refused: "left_out" })])).toEqual(
      [],
    );
  });

  it("comes back as a new row when a left-out file is added again", () => {
    const out = listed("reel.mp4", { id: "old", state: "left_out" });
    // Sent earlier this visit, then left out: nothing to show.
    expect(rowsOf([out], [sending("reel.mp4", { state: "done" }, "old")])).toEqual([]);
    // Picked again: not known to the server yet, then known by its new id.
    expect(rowsOf([out], [sending("reel.mp4", { state: "waiting" })])).toHaveLength(1);
    expect(rowsOf([out], [sending("reel.mp4", uploading(2), "new")])).toHaveLength(1);
  });

  it("sorts by folder, then by name with its numbers in order", () => {
    const rows = rowsOf([
      listed("IMG_10.jpg"),
      listed("IMG_2.jpg"),
      listed("a.jpg", { relativePath: "Day 1" }),
      listed("IMG_1.jpg"),
    ]);
    expect(rows.map((row) => row.name)).toEqual(["IMG_1.jpg", "IMG_2.jpg", "IMG_10.jpg", "a.jpg"]);
  });
});

describe("once the version is handed in", () => {
  const after = (files: ListedFile[], local: SendingFile[] = []) => rowsOf(files, local, [], false);

  it("a file that never got there says so, with nothing left to do about it", () => {
    const rows = after(
      [
        listed("a.mp4", { state: "failed", failedReason: "gave_up", canLeaveOut: false }),
        listed("b.mp4", { state: "uploading", stuck: true, canLeaveOut: false }),
        listed("c.mp4", { canLeaveOut: false }),
      ],
      [
        sending("a.mp4", { state: "failed", reason: "x", canRetry: true }, "id-a.mp4"),
        // Never known to MaxOff: this device alone had it.
        sending("d.mp4", { state: "refused", refused: "stopped" }),
      ],
    );
    expect(rows.map((row) => [row.name, rowWords(row)])).toEqual([
      ["a.mp4", "Not handed in"],
      ["b.mp4", "Not handed in"],
      ["c.mp4", "In Drive"],
      ["d.mp4", "Not handed in"],
    ]);
    expect(rows.some((row) => row.sendAgain || row.canLeaveOut || needsViewer(row))).toBe(false);
    expect(rows.every((row) => row.why === null)).toBe(true);
  });

  it("one still on its way goes on", () => {
    const [row] = after(
      [listed("a.mp4", { id: "f1", state: "uploading" })],
      [sending("a.mp4", uploading(4), "f1")],
    );
    expect(rowWords(row!)).toBe("Uploading 40%");
  });
});

describe("what a row says", () => {
  const words = (send: SendState) => rowWords(rowsOf([], [sending("a.mp4", send)])[0]!);

  it("follows the device while the file is on its way", () => {
    expect(words({ state: "waiting" })).toBe("Waiting");
    expect(words(uploading(0))).toBe("Starting…");
    expect(words(uploading(4, 0.6))).toBe("Uploading 46%");
    // Never 100 % before Google has said so.
    expect(words(uploading(10))).toBe("Uploading 99%");
    expect(words({ state: "paused", sent: 1, total: 2 })).toBe("Waiting for a connection");
    expect(words({ state: "done" })).toBe("In Drive");
  });

  it("says no number for what another device sends", () => {
    const [row] = rowsOf([listed("a.mp4", { state: "uploading", mine: false })]);
    expect(rowWords(row!)).toBe("Uploading");
  });

  it("offers to send again only what this device still has and may be taken", () => {
    const again = (send: SendState) => rowsOf([], [sending("a.mp4", send)])[0]!.sendAgain;
    expect(again({ state: "failed", reason: "Google answered 503", canRetry: true })).toBe(true);
    expect(again({ state: "failed", reason: "unreadable", canRetry: false })).toBe(false);
    expect(again({ state: "refused", refused: "no_space" })).toBe(true);
    expect(again({ state: "refused", refused: "empty" })).toBe(false);
    expect(rowsOf([listed("a.mp4", { state: "failed" })])[0]!.sendAgain).toBe(false);
  });

  it("says who refused a file that can't be sent again", () => {
    const why = (reason: string) =>
      rowsOf([], [sending("a.mp4", { state: "failed", reason, canRetry: false })])[0]!.why;
    expect(why("unreadable: the file could not be read")).toBe(
      "This device couldn't read it. Add it again.",
    );
    expect(why("Google refused the file (403)")).toBe("Google refused it. Add it again.");
  });

  it("believes the server when the file arrived damaged", () => {
    const [row] = rowsOf(
      [listed("a.mp4", { id: "f1", state: "failed", failedReason: "damaged" })],
      [sending("a.mp4", { state: "done" }, "f1")],
    );
    expect(row).toMatchObject({
      status: "failed",
      why: "It was damaged on the way. Add it again.",
      sendAgain: false,
    });
  });

  it("asks the person whose file is stuck, and nobody else", () => {
    const [mine] = rowsOf([listed("a.mp4", { state: "uploading", stuck: true })]);
    const [hers] = rowsOf([listed("a.mp4", { state: "uploading", stuck: true, mine: false })]);
    expect(mine).toMatchObject({ status: "stuck", why: "Add it again to finish it." });
    expect(needsViewer(mine!)).toBe(true);
    expect(hers!.why).toBeNull();
    expect(needsViewer(hers!)).toBe(false);
  });
});

describe("firstRows: a card names a few files, and never hides what the viewer must put right", () => {
  const many = (n: number) =>
    Array.from({ length: n }, (_, index) => listed(`IMG_${index + 1}.jpg`));
  const names = (rows: UploadRow[]) => rows.map((row) => row.name);

  it("shows them all up to one over the limit", () => {
    const { shown, rest } = firstRows(rowsOf(many(FIRST_ROWS + 1)), new Set());
    expect(shown).toHaveLength(FIRST_ROWS + 1);
    expect(rest).toEqual([]);
  });

  it("shows the first five of many, and says how many more", () => {
    const { shown, rest } = firstRows(rowsOf(many(40)), new Set());
    expect(names(shown)).toEqual(["IMG_1.jpg", "IMG_2.jpg", "IMG_3.jpg", "IMG_4.jpg", "IMG_5.jpg"]);
    expect(rest).toHaveLength(35);
    expect(restWords(rest)).toBeNull();
  });

  it("always shows a failed file, in its own place", () => {
    const files = many(40);
    files[29] = { ...files[29]!, state: "failed" };
    const { shown } = firstRows(rowsOf(files), new Set());
    expect(names(shown)).toEqual([
      "IMG_1.jpg",
      "IMG_2.jpg",
      "IMG_3.jpg",
      "IMG_4.jpg",
      "IMG_30.jpg",
    ]);
  });

  it("shows the few files just added, but not a whole folder of them", () => {
    const local = ["Zoom.mp4", "Zebra.mp4"].map((name) => sending(name, uploading(1)));
    const few = firstRows(rowsOf(many(40), local), new Set(local.map((one) => one.key)));
    expect(names(few.shown)).toEqual([
      "IMG_1.jpg",
      "IMG_2.jpg",
      "IMG_3.jpg",
      "Zebra.mp4",
      "Zoom.mp4",
    ]);
    const folder = Array.from({ length: 40 }, (_, index) =>
      sending(`P_${index + 1}.jpg`, uploading(1)),
    );
    const lots = firstRows(rowsOf([], folder), new Set(folder.map((one) => one.key)));
    expect(lots.shown).toHaveLength(FIRST_ROWS);
    expect(restWords(lots.rest)).toEqual({ words: "35 uploading", wrong: false });
  });

  it("says what went wrong among the rest before what is coming", () => {
    const folder = Array.from({ length: 40 }, (_, index) =>
      sending(`P_${index + 1}.jpg`, { state: "failed", reason: "x", canRetry: true }),
    );
    const { shown, rest } = firstRows(rowsOf([], folder), new Set());
    expect(shown).toHaveLength(FIRST_ROWS);
    expect(restWords(rest)).toEqual({ words: "35 didn't upload", wrong: true });
  });
});

describe("this device's own progress", () => {
  const local = [
    sending("a.mp4", { state: "done" }),
    sending("b.mp4", uploading(2)),
    sending("c.mp4", { state: "waiting" }),
    sending("d.mp4", { state: "refused", refused: "empty" }),
  ];

  it("counts what is in, of what is being sent", () => {
    expect(sentSoFar(local)).toMatchObject({ done: 1, total: 3 });
  });

  it("and how much of it: a file in counts whole, one on its way by what has arrived", () => {
    expect(sentSoFar(local)).toMatchObject({ bytesDone: 12 * MB, bytesTotal: 30 * MB });
    const paused = sending("e.mp4", { state: "paused", sent: 4 * MB, total: 10 * MB });
    expect(sentSoFar([paused])).toMatchObject({ bytesDone: 4 * MB, bytesTotal: 10 * MB });
    expect(sentSoFar([])).toEqual({ done: 0, total: 0, bytesDone: 0, bytesTotal: 0 });
  });

  it("knows when MaxOff has to stay open", () => {
    expect(isSending(local)).toBe(true);
    expect(isSending([sending("a.mp4", { state: "paused", sent: 1, total: 2 })])).toBe(true);
    expect(isSending(local.slice(0, 1))).toBe(false);
    expect(isSending([sending("d.mp4", { state: "failed", reason: "", canRetry: true })])).toBe(
      false,
    );
  });
});

describe("what a file's row says once this device isn't sending it", () => {
  const said = (more: Partial<ListedFile>) => {
    const [row] = rowsOf([listed("reel.mp4", more)]);
    return [rowWords(row!), row!.why].filter(Boolean).join(" · ");
  };

  it("in Drive, but after Mark done: to whoever sent it, and to a reviewer", () => {
    for (const mine of [true, false])
      expect(said({ mine, afterHandin: true })).toBe("Arrived after Mark done");
    expect(said({})).toBe("In Drive");
  });

  it("waiting for Google's daily limit: whoever sent it is told to add it again", () => {
    const waits = { state: "uploading", atLimit: true } as const;
    expect(said(waits)).toBe("Waiting for Google · Add it again to carry on.");
    expect(said({ ...waits, mine: false })).toBe("Waiting for Google");
    // This device still has it: it carries on by itself.
    const [here] = rowsOf(
      [listed("reel.mp4", { ...waits, id: "f1" })],
      [sending("reel.mp4", { state: "waiting" }, "f1")],
    );
    expect([rowWords(here!), here!.why]).toEqual(["Waiting", null]);
  });
});

describe("leftOutOf: how many are left out, from the tap on", () => {
  const out = listed("old.mp4", { state: "left_out", canPutBack: true, leftOutBy: "Kavya" });

  it("has one a tap is leaving out beside those the page knows, and nothing to do with it yet", () => {
    const now = leftOutOf([out, listed("reel.mp4"), listed("keep.mp4")], new Set(["id-reel.mp4"]));
    expect(now.count).toBe(2);
    expect(now.files.map((one) => [one.name, one.leftOutBy, one.canPutBack])).toEqual([
      ["old.mp4", "Kavya", true],
      ["reel.mp4", "you", false],
    ]);
  });

  it("counts one the page hasn't listed yet, and none twice once it has", () => {
    expect(leftOutOf([out], new Set(["new"]))).toEqual({ files: [out], count: 2 });
    expect(leftOutOf([out], new Set(["id-old.mp4"]))).toEqual({ files: [out], count: 1 });
  });
});

describe("onlyHere: what Mark done must count although MaxOff has no row for it", () => {
  it("counts the refused and those never answered for, once, and nothing that is in or on its way", () => {
    const failed = { state: "failed", reason: "x", canRetry: true } as const;
    const here = [
      sending("full.mp4", { state: "refused", refused: "no_space" }),
      sending("unreached.mp4", failed),
      sending("known.mp4", failed, "f1"),
      sending("again.mp4", { state: "refused", refused: "no_space" }),
      sending("out.mp4", { state: "refused", refused: "left_out" }),
      sending("already.mp4", { state: "refused", refused: "already_sent" }),
      sending("coming.mp4", { state: "waiting" }),
      sending("finishing.mp4", { state: "finishing" }, "f2"),
      sending("in.mp4", { state: "done" }, "f3"),
    ];
    // MaxOff has an earlier, failed try of this one.
    const counted = new Set([sameFileKey({ name: "again.mp4", relativePath: "", size: 10 * MB })]);
    expect(onlyHere(here, counted).map((one) => one.name)).toEqual(["full.mp4", "unreached.mp4"]);
  });
});
