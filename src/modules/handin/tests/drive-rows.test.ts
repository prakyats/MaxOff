import { describe, expect, it } from "vitest";

import {
  askTheSender,
  cantCopyWords,
  foundWords,
  handedInShort,
  leftOutLinkNote,
  linkFacts,
  linkHelp,
  linkNote,
  notOpenWords,
  startedWords,
  startWords,
} from "../domain/drive-details";
import type { DriveLink } from "../domain/drive-links";
import {
  firstLinks,
  linkName,
  type LinkViewer,
  linkWords,
  readAgainIn,
  restLinkWords,
} from "../domain/drive-rows";

const GB = 1024 ** 3;
const LINK: DriveLink = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "Marigold shoot day 1",
  driveName: null,
  kind: "folder",
  state: "copying",
  problem: null,
  stateBefore: null,
  pastedBy: "rohan",
  onBehalfOf: null,
  pastedAt: "2026-12-22T10:00:00Z",
  mine: true,
  started: true,
  doneAt: null,
  stuck: false,
  resumesAt: null,
  files: 118,
  folders: 3,
  bytes: 64.2 * GB,
  filesCopied: 34,
  bytesCopied: 18.2 * GB,
  filesRefused: 0,
  foldersRefused: 0,
  filesOwned: 0,
  notOpen: 0,
  filesLate: 0,
  bytesLate: 0,
  fits: null,
  today: null,
  leftOutAt: null,
  leftOutBy: null,
  trashedAt: null,
  cleanup: null,
  cleanupFailed: false,
  gone: false,
  moved: false,
  missing: false,
  handedIn: false,
  redo: false,
  redoneIn: null,
  movedEarlier: false,
  canStart: false,
  canLeaveOut: true,
  canPutBack: false,
  canRetry: false,
  canListNotCopied: true,
  url: "https://drive.google.com/drive/folders/x",
  driveId: null,
};
const link = (patch: Partial<DriveLink>): DriveLink => ({ ...LINK, ...patch });
/** What the card and the panel say of it, together. */
const said = (one: DriveLink, viewer: LinkViewer) => ({
  ...linkWords(one, viewer),
  ...linkHelp(one, viewer),
});
const CREW = { owner: false, connected: true };
const OWNER = { owner: true, connected: true };
/** The Owner or an Admin of the task, who neither pasted it nor marks the task done: they may try again. */
const REVIEWS = { mine: false, canLeaveOut: false, canStart: false, canRetry: true } as const;
/** MaxOff looks at it again tomorrow. */
const TOMORROW = "2026-12-23T03:30:00Z";
/** Somebody who only looks: the database lets them do nothing with it. */
const LOOKS = { mine: false, canLeaveOut: false, canRetry: false, canStart: false, url: null };

describe("a pasted link that is on its way", () => {
  it("says what it does, and nobody has anything to do", () => {
    expect(said(link({ state: "checking", name: null, kind: null, files: 0 }), CREW)).toMatchObject(
      { status: "looking", word: "Looking…", yours: false, acts: [], bar: null },
    );
    const first = { state: "counting", bytes: 0, filesCopied: 0 } as const;
    expect(said(link({ ...first, files: 0 }), CREW).line).toBe("Counting the files…");
    expect(said(link({ ...first, files: 1240 }), CREW).line).toBe("1,240 files so far…");
    expect(said(LINK, CREW)).toMatchObject({
      status: "copying",
      word: "Copying",
      line: "34 of 118 copied",
      yours: false,
      acts: [],
      bar: { done: 18.2 * GB, total: 64.2 * GB },
    });
    expect(said(link({ state: "verifying", filesCopied: 118 }), CREW).line).toBe(
      "118 of 118 copied · Checking",
    );
  });

  it("is still looked at while nobody knows whether one file fits", () => {
    const file = link({ kind: "file", state: "counting", started: false, files: 1 });
    expect(linkWords(file, CREW)).toMatchObject({ status: "looking", line: "Looking at it…" });
    expect(startWords({ ...file, canStart: true })).toMatchObject({ wait: true });
    expect(readAgainIn([file], CREW)).toBe(2_000);
  });

  it("stays the copy it is while its folder is counted once more, as it is before every copy", () => {
    for (const state of ["ready", "checking", "counting", "copying"] as const) {
      expect(linkWords(link({ state, filesCopied: 0, bytesCopied: 0 }), CREW)).toMatchObject({
        status: "copying",
        line: "0 of 118 copied",
      });
      // Tried again: what is in is in.
      expect(linkWords(link({ state, filesCopied: 80 }), CREW).line).toBe("80 of 118 copied");
    }
    // Not asked for yet, or nothing of it could be copied: only the look can tell.
    for (const patch of [{ started: false }, { filesRefused: 118 }])
      expect(linkWords(link({ state: "checking", ...patch }), CREW).status).toBe("looking");
  });

  it("counts by number where nothing has a size: Google's own documents", () => {
    const docs = link({ files: 12, filesCopied: 4, bytes: 0, bytesCopied: 0 });
    expect(linkWords(docs, CREW).bar).toEqual({ done: 4, total: 12 });
    expect(linkFacts({ ...docs, by: "Rohan" }, linkWords(docs, CREW))).toBe("4 of 12 files · You");
    const counted = link({ state: "ready", started: false, files: 12, filesCopied: 0, bytes: 0 });
    expect(foundWords(counted, CREW).line).toBe("12 files");
  });

  it("has no count and no bar for one file, whose copy Google makes at once", () => {
    const file = link({
      kind: "file",
      name: "drone.mp4",
      files: 1,
      filesCopied: 0,
      bytesCopied: 0,
    });
    expect(said(file, CREW)).toMatchObject({ line: "Copying", bar: null });
  });

  it("carries on by itself when Google says not now", () => {
    const limit = said(link({ problem: "daily_limit" }), CREW);
    expect(limit).toMatchObject({ status: "paused", word: "Paused", yours: false, acts: [] });
    expect(limit.line).toBe("34 of 118 · Paused by Google's daily limit");
    expect(limit.why).toContain("carries on by itself");
    expect(said(link({ problem: "busy" }), CREW).line).toBe("34 of 118 · Google is busy");
    expect(said(link({ problem: "arriving", filesCopied: 117 }), CREW).line).toBe(
      "117 of 118 · One is still being added",
    );
  });

  it("is paused while Drive isn't connected, and only the Owner has the way to connect it", () => {
    const off = { connected: false };
    expect(said(LINK, { owner: false, ...off })).toMatchObject({
      status: "waits_for_owner",
      word: "Paused",
      line: "34 of 118 · Paused",
      yours: false,
      acts: [],
    });
    // The words the owner approved for a copy that runs; one that is only looked at is no copy yet.
    expect(said(LINK, { owner: false, ...off }).why).toBe(
      "The Owner has to reconnect Google Drive. The copy then carries on by itself.",
    );
    expect(said(LINK, { owner: true, ...off }).why).toBe(
      "MaxOff can't reach the studio's Drive. The copy carries on once you reconnect it.",
    );
    expect(said(link({ ...LOOKS, started: false }), { owner: false, ...off }).why).toBe(
      "The Owner has to reconnect Google Drive. It then carries on by itself.",
    );
    expect(said(link(LOOKS), { owner: true, ...off })).toMatchObject({
      word: "Paused",
      yours: false,
      acts: ["reconnect"],
    });
  });

  it("is stuck after half an hour, whatever it was doing", () => {
    const stuck = { stuck: true, canRetry: true };
    expect(said(link(stuck), CREW)).toMatchObject({
      status: "stuck",
      line: "34 of 118 · Stuck",
      yours: true,
      acts: ["again"],
    });
    expect(said(link({ ...stuck, state: "checking", filesCopied: 0 }), CREW).line).toBe("Stuck");
  });
});

describe("a pasted link that waits for a person", () => {
  const ready = { state: "ready", started: false, filesCopied: 0, canStart: true } as const;

  it("isn't copied until somebody says the folder is complete", () => {
    expect(said(link(ready), CREW)).toMatchObject({
      status: "not_started",
      line: "118 files · Not copied yet",
      yours: true,
      acts: ["copy"],
    });
    // Whoever only looks reads the same, quietly.
    expect(said(link({ ...ready, ...LOOKS }), CREW)).toMatchObject({ yours: false, acts: [] });
  });

  it("has begun from the tap that starts it, before the first file is in", () => {
    expect(said(link({ ...ready, started: true }), CREW)).toMatchObject({
      status: "copying",
      line: "0 of 118 copied",
    });
  });

  it("is private: whoever pasted it asks the sender or looks again; the rest just read it", () => {
    const closed = { state: "private", name: null, kind: null, files: 0, filesCopied: 0 } as const;
    const mine = said(link({ ...closed, started: false, canStart: true, canRetry: true }), CREW);
    expect(mine).toMatchObject({ word: "Private", yours: true, acts: ["ask", "check", "copy"] });
    // Only what is so: it looks again while the database says when.
    expect(mine.why).toBe("It needs “Anyone with the link”.");
    expect(said(link({ ...closed, started: false, resumesAt: TOMORROW }), CREW).why).toBe(
      "It needs “Anyone with the link”. MaxOff looks again every day.",
    );
    expect(said(link({ ...closed, resumesAt: TOMORROW }), CREW).why).toBe(
      "It needs “Anyone with the link”. MaxOff looks again every day, and copies it once it opens.",
    );
    expect(said(link({ ...closed, canRetry: true }), CREW).acts).toEqual(["ask", "check"]);
    // The primary owner may look again; the address, and so asking for it, is not theirs.
    expect(said(link({ ...closed, mine: false, canRetry: true, url: null }), CREW).acts).toEqual([
      "check",
    ]);
    expect(said(link({ ...closed, ...LOOKS }), CREW)).toMatchObject({
      yours: false,
      acts: [],
    });
    expect(linkName(link(closed))).toBe("Drive link");
  });

  it("closed half way says how far it got", () => {
    expect(said(link({ state: "private", canRetry: true, filesCopied: 80 }), CREW).line).toBe(
      "80 of 118 copied · Private",
    );
  });
});

/** Every way one can fail but "no room", which the Owner alone can put right. */
const FAILURES = [
  "shortcut",
  "copy_off",
  "studio_owned",
  "empty",
  "too_many",
  "too_big",
  "still_private",
  "account_changed",
  "folder_removed",
  "gave_up",
] as const;

describe("a pasted link that can't be copied", () => {
  const failed = (problem: DriveLink["problem"], patch: Partial<DriveLink> = {}) =>
    link({ state: "failed", problem, filesCopied: 0, canRetry: true, ...patch });

  it("says why in a few words, and offers only what helps", () => {
    const every = FAILURES.map((problem) => {
      const { word, line, acts, yours } = said(
        failed(problem, { resumesAt: problem === "copy_off" ? TOMORROW : null }),
        CREW,
      );
      expect([word, yours]).toEqual(["Not copied", true]);
      return [line, acts];
    });
    expect(every).toEqual([
      ["A shortcut, not the folder", []],
      ["Its owner turned copying off", ["ask", "check"]],
      ["In the studio's Drive already", []],
      ["No files in it", ["again"]],
      ["More than 20,000 files", []],
      ["Bigger than 750 GB", []],
      ["Private for 7 days", ["ask", "again"]],
      ["Stopped", ["again"]],
      ["Stopped", ["again"]],
      ["Couldn't be copied", ["again"]],
    ]);
  });

  it("waits for its owner to allow copying, for a week; then it is tried again by hand", () => {
    const { why } = said(failed("copy_off", { resumesAt: TOMORROW }), CREW);
    expect(why).toContain("MaxOff looks again every day");
    expect(said(failed("copy_off"), CREW)).toMatchObject({
      line: "Its owner turned copying off",
      why: "MaxOff has stopped looking. Once its owner allows it, try again.",
      acts: ["ask", "again"],
    });
  });

  it("stopped with the task, and goes on when the task is reopened", () => {
    const stopped = link({ state: "stopped", filesCopied: 80 });
    expect(said({ ...stopped, ...LOOKS }, CREW)).toMatchObject({
      line: "80 of 118 copied · Stopped",
      why: "It stopped when the task was cancelled. What was copied stays in Drive.",
      yours: false,
      acts: [],
    });
    expect(said({ ...stopped, canRetry: true }, CREW)).toMatchObject({
      yours: true,
      acts: ["again"],
    });
    expect(said({ ...stopped, filesCopied: 0 }, CREW).why).not.toContain("copied");
  });

  it("asks the Owner for room, and tells everyone else that he knows", () => {
    expect(said(failed("no_room"), CREW)).toMatchObject({
      word: "No room",
      line: "118 files · No room",
      why: "The studio's Drive is nearly full. The Owner has been told.",
      acts: ["again"],
    });
    expect(said(failed("no_room"), OWNER).why).toContain("Free some space");
    // Half way it is one line on a phone.
    expect(said(failed("no_room", { filesCopied: 34 }), CREW).line).toBe("34 of 118 · No room");
  });
});

describe("who it is for", () => {
  it("lets the Owner and the task's Admins try again, without calling it theirs", () => {
    const stuck = said(link({ ...REVIEWS, stuck: true }), CREW);
    expect(stuck).toMatchObject({ acts: ["again"], yours: false });
    const partly = link({ ...REVIEWS, state: "partly", filesCopied: 115, filesRefused: 3 });
    expect(said(partly, OWNER)).toMatchObject({ acts: ["again"], yours: false });
    // They have the address, so they may ask the sender too.
    const closed = link({ ...REVIEWS, state: "private", name: null, kind: null, filesCopied: 0 });
    expect(said(closed, OWNER)).toMatchObject({ acts: ["ask", "check"], yours: false });
  });

  it("calls the Owner where only the Owner can help: room in Drive", () => {
    const full = link({ ...REVIEWS, state: "failed", problem: "no_room" });
    expect(said(full, OWNER)).toMatchObject({ acts: ["again"], yours: true });
    // An Admin sees the same, quietly.
    expect(said(full, CREW)).toMatchObject({ acts: ["again"], yours: false });
  });

  it("asks nobody for anything once the version is handed in, and not a colleague who only looks", () => {
    const quiet = (patch: Partial<DriveLink>, viewer: LinkViewer) => {
      const one = said(link({ ...LOOKS, url: "https://x", ...patch }), viewer);
      expect(one).toMatchObject({ acts: [], yours: false });
      expect(one.why ?? "").not.toMatch(/again\.|leave it out|\bask\b|free some/i);
    };
    for (const viewer of [CREW, OWNER]) {
      quiet({ state: "partly", filesCopied: 115, filesRefused: 3 }, viewer);
      quiet({ state: "private", name: null, kind: null, filesCopied: 0 }, viewer);
      quiet({ state: "stopped" }, viewer);
      quiet({ stuck: true }, viewer);
      for (const problem of [...FAILURES, "no_room"] as const)
        quiet({ state: "failed", problem, filesCopied: 0 }, viewer);
    }
  });

  it("tells whoever only looks why it isn't in", () => {
    const why = (problem: DriveLink["problem"]) =>
      said(link({ ...LOOKS, state: "failed", problem }), CREW).why;
    expect(why("no_room")).toBe("The studio's Drive is nearly full.");
    expect(why("still_private")).toBe("MaxOff has stopped looking.");
    // The row's own line says all there is to say.
    expect(why("shortcut")).toBeNull();
  });
});

describe("a pasted link that is through", () => {
  it("says nothing on the calm card once all of it is in", () => {
    const done = link({ state: "done", filesCopied: 118, bytesCopied: 64.2 * GB });
    expect(said(done, CREW)).toMatchObject({
      status: "in",
      word: null,
      line: "118 files · In Drive",
      yours: false,
    });
    expect(linkFacts({ ...done, by: "Rohan" }, said(done, CREW))).toBe("118 files · 64.2 GB · You");
    expect(linkNote(done)).toBeNull();
    expect(linkNote({ ...done, filesOwned: 1, filesLate: 3 })).toBe(
      "3 files arrived after Mark done. 1 file was in the studio's Drive already.",
    );
  });

  it("counts what isn't in: the refused, and those only some people can open", () => {
    const partly = link({
      state: "partly",
      filesCopied: 115,
      filesRefused: 3,
      notOpen: 2,
      canRetry: true,
    });
    expect(said(partly, CREW)).toMatchObject({
      word: "5 not copied",
      line: "115 files in Drive · 5 not copied",
      yours: true,
      acts: ["again"],
    });
    expect(said({ ...partly, ...LOOKS }, CREW).yours).toBe(false);
    expect([0, 1, 2].map((closed) => notOpenWords(closed))).toEqual([
      null,
      "1 isn't open to anyone with the link.",
      "2 aren't open to anyone with the link.",
    ]);
    expect(notOpenWords(2, true)).toBe("2 more aren't open to anyone with the link.");
  });

  it("says so when Drive no longer has it", () => {
    expect(said(link({ state: "done", missing: true }), CREW).word).toBe("Removed in Drive");
  });
});

describe("the panel's facts", () => {
  it("show how far, how much, and whose it is", () => {
    const theirs = { ...LINK, ...LOOKS, by: "Rohan" };
    expect(linkFacts(theirs, said(theirs, OWNER))).toBe(
      "34 of 118 files · 18.2 of 64.2 GB · Rohan",
    );
  });
});

describe("reading again", () => {
  const every = (...links: Partial<DriveLink>[]) =>
    readAgainIn(
      links.map((one) => link(one)),
      { connected: true },
    );
  it("is quick while a link is looked at, slower while it is copied, and stops when nothing moves", () => {
    expect(every({ state: "checking" }, {})).toBe(2_000);
    expect(every({})).toBe(10_000);
    expect(every({ state: "ready", started: true })).toBe(10_000);
    expect(every({ problem: "daily_limit" })).toBe(60_000);
    expect(every({ state: "left_out", cleanup: "trash" })).toBe(10_000);
    // Google has said not now, while it was copied or before it could be looked at.
    expect(every({ state: "checking", problem: "busy" })).toBe(60_000);
    expect(every()).toBeNull();
    expect(
      every(
        { state: "done" },
        { state: "private" },
        { state: "ready", started: false },
        { stuck: true },
        { state: "left_out" },
      ),
    ).toBeNull();
    const off = { connected: false };
    expect(readAgainIn([LINK], off)).toBeNull();
    expect(readAgainIn([link({ state: "left_out", cleanup: "trash" })], off)).toBeNull();
  });
});

describe("Mark done", () => {
  it("says which links go in as they are, and none that it waits for or that are complete", () => {
    expect(
      handedInShort(
        [
          link({ state: "done" }),
          link({}),
          link({ state: "ready", started: false }),
          link({ state: "left_out" }),
        ],
        true,
      ),
    ).toEqual([]);
    expect(
      handedInShort(
        [
          link({ state: "private", name: null, filesCopied: 0 }),
          link({ state: "private", filesCopied: 80 }),
          link({ state: "partly", filesCopied: 117, filesRefused: 1 }),
          link({ stuck: true }),
        ],
        true,
      ),
    ).toEqual([
      "Marigold shoot day 1: 80 of 118 files are copied. Only those are handed in.",
      "1 file of Marigold shoot day 1 wasn't copied, so it isn't handed in.",
      "Marigold shoot day 1: 34 of 118 files are copied. Only those are handed in.",
      "Nothing of the Drive link is copied, so it isn't handed in.",
    ]);
  });

  it("calls what is missing by what it is: a folder is no file, and of closed things only the number is known", () => {
    const short = (patch: Partial<DriveLink>) =>
      handedInShort([link({ state: "partly", filesCopied: 100, name: "Day 1", ...patch })], true);
    expect(short({ filesRefused: 1, foldersRefused: 1 })).toEqual([
      "1 folder of Day 1 wasn't copied, so it isn't handed in.",
    ]);
    expect(short({ filesRefused: 5, foldersRefused: 2 })).toEqual([
      "3 files and 2 folders of Day 1 weren't copied, so they aren't handed in.",
    ]);
    expect(short({ notOpen: 1 })).toEqual([
      "1 item of Day 1 wasn't copied, so it isn't handed in.",
    ]);
    expect(short({ filesRefused: 3, notOpen: 2 })).toEqual([
      "5 items of Day 1 weren't copied, so they aren't handed in.",
    ]);
  });

  it("says nothing of one file that is in, and one line for all links without a name", () => {
    const file = link({ kind: "file", files: 1, filesCopied: 1, state: "copying" });
    expect(handedInShort([file], false)).toEqual([]);
    const closed = link({ state: "private", name: null, filesCopied: 0 });
    expect(handedInShort([closed, closed, closed], true)).toEqual([
      "Nothing of 3 Drive links is copied, so they aren't handed in.",
    ]);
  });

  it("names every link that isn't in while Mark done waits for none: Drive is off, or the copier stopped", () => {
    expect(
      handedInShort(
        [
          link({ state: "done" }),
          link({}),
          link({ state: "verifying", filesCopied: 117 }),
          link({ state: "ready", started: false, filesCopied: 0, name: "Day 2" }),
          link({ state: "counting", filesCopied: 0, name: null }),
        ],
        false,
      ),
    ).toEqual([
      "Marigold shoot day 1: 34 of 118 files are copied. Only those are handed in.",
      "Marigold shoot day 1: 117 of 118 files are copied. Only those are handed in.",
      "Nothing of Day 2 is copied, so it isn't handed in.",
      "Nothing of the Drive link is copied, so it isn't handed in.",
    ]);
  });
});

describe("a link that was left out", () => {
  const out = (patch: Partial<DriveLink> = {}) =>
    link({ state: "left_out", stateBefore: "copying", ...patch });
  it("says how much it was, or only whose when nothing of it was counted yet", () => {
    const facts = (patch: Partial<DriveLink>) => {
      const one = { ...out(patch), by: "Rohan" };
      return linkFacts(one, said(one, CREW));
    };
    expect(facts({})).toBe("118 files · 64.2 GB · You");
    expect(facts({ name: null, kind: null, files: 0, bytes: 0, mine: false })).toBe("Rohan");
  });
  it("says where its copy is, and nothing when none was made", () => {
    expect(leftOutLinkNote(out({ filesCopied: 0 }))).toBeNull();
    expect(leftOutLinkNote(out({ trashedAt: "2026-12-22T10:00:00Z" }))).toBe(
      "In Drive's trash, where it can be restored for 30 days.",
    );
    expect(leftOutLinkNote(out({ cleanup: "untrash" }))).toBe("Putting it back…");
    expect(leftOutLinkNote(out({ cleanup: "trash" }))).toBe("On its way to Drive's trash…");
    expect(leftOutLinkNote(out({ cleanup: "trash", cleanupFailed: true }))).toBe(
      "Drive didn't move it to the trash yet.",
    );
    expect(leftOutLinkNote(out({ moved: true, cleanupFailed: true }))).toContain("moved elsewhere");
    expect(leftOutLinkNote(out({ gone: true, cleanupFailed: true }))).toContain(
      "No longer in Drive",
    );
  });
});

describe("asking the sender", () => {
  it("names what to change, with the link", () => {
    const url = "https://drive.google.com/drive/folders/x";
    expect(askTheSender({ problem: null }, url)).toContain('"Anyone with the link"');
    expect(askTheSender({ problem: "copy_off" }, url)).toContain("download and copy");
    expect(askTheSender({ problem: null }, url).endsWith(url)).toBe(true);
  });
});

describe("the window a link is pasted in", () => {
  const ready = { state: "ready", started: false, filesCopied: 0, canStart: true } as const;
  const next = (patch: Partial<DriveLink>) => startWords(link(patch));
  const found = (patch: Partial<DriveLink>) => {
    const one = link(patch);
    return foundWords(one, CREW);
  };

  it("has one next step, and a folder asks for the tick first", () => {
    expect(startWords(null)).toMatchObject({ words: "Copy the files", tick: false, wait: true });
    expect(next({ state: "checking", started: false })).toMatchObject({ wait: true });
    expect(next(ready)).toEqual({ does: "start", words: "Copy 118 files", tick: true });
    expect(next({ ...ready, filesRefused: 3 }).words).toBe("Copy 115 files");
    expect(next({ ...ready, kind: "file", files: 1 })).toEqual({
      does: "start",
      words: "Copy the file",
      tick: false,
    });
    expect(next({ ...ready, state: "counting" })).toMatchObject({
      words: "Copy the files",
      tick: true,
    });
    expect(next({ ...ready, state: "private", kind: null })).toMatchObject({
      words: "Copy when it opens",
      tick: true,
    });
    // Its room went since it was counted: the copy looks again and says so, and the Owner is told then.
    expect(next({ ...ready, fits: false })).toMatchObject({
      does: "start",
      words: "Copy 118 files",
    });
    // Folders nobody may open are refused too, and never were in the number.
    expect(next({ ...ready, files: 1, filesRefused: 2, foldersRefused: 2 }).words).toBe(
      "Copy the file",
    );
    expect(next({ ...ready, filesRefused: 5, foldersRefused: 2 }).words).toBe("Copy 115 files");
  });

  it("offers another link where trying again wouldn't help", () => {
    const failed = (problem: DriveLink["problem"], patch: Partial<DriveLink> = {}) =>
      next({ state: "failed", problem, started: false, ...patch });
    expect(failed("shortcut")).toMatchObject({ does: "another", words: "Paste another link" });
    expect(failed("studio_owned").does).toBe("another");
    expect(failed("no_room")).toMatchObject({ does: "retry", words: "Try again" });
    expect(failed("copy_off", { canStart: true, kind: "file" })).toEqual({
      does: "start",
      words: "Copy when it's allowed",
      tick: false,
    });
    // Asked for already, and looked at every day: nothing to do. After a week it is tried by hand.
    expect(failed("copy_off", { started: true, resumesAt: TOMORROW }).does).toBe("close");
    expect(failed("copy_off").does).toBe("retry");
  });

  it("has nothing more to do once it is started", () => {
    for (const state of ["checking", "counting", "copying", "private"] as const)
      expect(next({ state })).toMatchObject({ does: "close", words: "Done" });
  });

  it("goes on from where a link pasted once more had stopped", () => {
    for (const stands of [
      { stuck: true },
      { state: "counting", started: false, stuck: true },
      { state: "partly", filesCopied: 115, filesRefused: 3 },
      { state: "stopped" },
    ] as const) {
      expect(next({ ...stands, canRetry: true })).toMatchObject({
        does: "retry",
        words: "Try again",
      });
      expect(next(stands)).toMatchObject({ does: "close" });
    }
  });

  it("shows what the link is, and what to know before it is copied", () => {
    expect(found(ready)).toEqual({ title: null, line: "118 files · 64.2 GB", more: null });
    expect(found({ ...ready, filesRefused: 3, today: false })).toEqual({
      title: null,
      line: "118 files · 64.2 GB",
      more: "It may take until tomorrow.",
    });
    expect(cantCopyWords(link({ filesRefused: 3 }))).toBe("3 of them can't be copied.");
    expect(cantCopyWords(link({ filesRefused: 1, foldersRefused: 1 }))).toBe(
      "1 folder in it can't be copied.",
    );
    expect(cantCopyWords(link({ filesRefused: 5, foldersRefused: 2 }))).toBe(
      "3 of them and 2 folders can't be copied.",
    );
    expect(cantCopyWords(link({}))).toBeNull();
    expect(found({ state: "private", name: null, kind: null, filesCopied: 0 })).toMatchObject({
      title: "This link is private",
    });
    expect(found({ state: "failed", problem: "no_room", filesCopied: 0 })).toEqual({
      title: null,
      line: "118 files · 64.2 GB",
      more: "No room in the studio's Drive. The Owner has been told.",
    });
    const full = link({ state: "failed", problem: "no_room", filesCopied: 0 });
    expect(foundWords(full, OWNER).more).toContain("Free some space");
    const off = { state: "failed", problem: "copy_off", filesCopied: 0 } as const;
    expect(found({ ...off, started: false, canStart: true, resumesAt: TOMORROW })).toEqual({
      title: null,
      line: "Its owner turned copying off",
      more: null,
    });
    expect(found({ ...off, resumesAt: TOMORROW }).more).toContain("every day");
    expect(found(off).more).toContain("MaxOff has stopped looking");
    // A Google document has no size of its own.
    expect(found({ ...ready, kind: "doc", files: 1, bytes: 0 }).line).toBeNull();
    // Refused before it had a name.
    expect(found({ state: "failed", problem: "shortcut", name: null, filesCopied: 0 }).title).toBe(
      "A shortcut, not the folder",
    );
  });

  it("says that nothing of it needs this phone once it is started", () => {
    const said = (patch: Partial<DriveLink> = {}, connected = true) =>
      startedWords(link({ ...ready, ...patch }), connected);
    expect(said()).toBe("Copying 118 files. You can close MaxOff.");
    expect(said({ kind: "file", files: 1 })).toContain("Copying the file.");
    expect(said({ state: "counting" })).toContain("once it's counted");
    expect(said({ state: "private" })).toContain("once it opens");
    // Its row says "Paused" then.
    expect(said({}, false)).toContain("once Google Drive is connected again");
  });
});

describe("a version with many links", () => {
  const many = (count: number, patch: (index: number) => Partial<DriveLink> = () => ({})) =>
    Array.from({ length: count }, (_, index) => ({
      ...link({ state: "done", ...patch(index) }),
      id: String(index),
      by: "Rohan",
    }));
  it("names the first few, and never hides one the viewer has to put right", () => {
    expect(firstLinks(many(4), CREW).rest).toEqual([]);
    const { shown, rest } = firstLinks(
      many(7, (index) => (index === 6 ? { state: "private", canRetry: true } : {})),
      CREW,
    );
    expect(shown.map((one) => one.id)).toEqual(["0", "1", "6"]);
    expect(restLinkWords(rest, CREW)).toBeNull();
    // Nor a fourth one.
    expect(
      firstLinks(
        many(9, (index) => (index > 3 ? { state: "private", canRetry: true } : {})),
        CREW,
      ).shown.map((one) => one.id),
    ).toEqual(["4", "5", "6", "7", "8"]);
    expect(
      restLinkWords(
        many(2, () => ({ state: "copying" })),
        CREW,
      ),
    ).toBe("2 not in yet");
  });
});

describe("a link's name", () => {
  it("is its own, on the card and in the panel; the version it went to Drive with is Drive's", () => {
    expect(linkName(link({ driveName: "v1 - Marigold shoot day 1" }))).toBe("Marigold shoot day 1");
    const ready = {
      ...link({ state: "ready", started: false, filesCopied: 0 }),
      by: "Rohan",
      mine: false,
    };
    expect(linkFacts(ready, said(ready, CREW))).toBe(
      "118 files · 64.2 GB · Not copied yet · Rohan",
    );
  });
});
