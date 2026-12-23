import { describe, expect, it } from "vitest";

import type { UploadChoices } from "@/modules/handin";

import {
  countWays,
  emptyWords,
  heldWords,
  keepOpenWords,
  receivedWords,
  redoChoice,
  waysOf,
  withoutFiles,
} from "./uploads-words";

const none = { shown: false, reason: null } as const;
const shown = { shown: true, reason: null } as const;
const choices = (more: Partial<UploadChoices> = {}): UploadChoices => ({
  files: none,
  link: none,
  drive: none,
  ...more,
});

describe("the empty card names the choice, or lets the one button speak", () => {
  it.each([
    ["the Crew", choices({ files: shown }), "No files yet."],
    [
      "the Crew, once Drive links are copied",
      choices({ files: shown, drive: shown }),
      "Upload your files, or paste a Drive link.",
    ],
    [
      "the task's Admin, once Drive links are copied",
      choices({ files: shown, link: shown, drive: shown }),
      "Upload files, send someone a link, or paste a Drive link.",
    ],
    [
      "the task's Admin",
      choices({ files: shown, link: shown }),
      "Upload files, or send someone a link.",
    ],
    ["the Owner, not on the task", choices({ link: shown }), "No files yet."],
  ])("%s", (_, given, words) => {
    expect(emptyWords(waysOf(given, "connected"))).toBe(words);
  });

  it("asks only when there is a choice", () => {
    const ways = (more: Partial<UploadChoices>) => countWays(waysOf(choices(more), "connected"));
    expect([ways({}), ways({ link: shown }), ways({ files: shown, drive: shown })]).toEqual([
      0, 1, 2,
    ]);
    // Drive waits to be reconnected: none of them.
    expect(countWays(waysOf(choices({ files: shown, drive: shown }), "needs_reconnect"))).toBe(0);
  });
});

describe("one quiet line where the button would be", () => {
  const off = { shown: false, reason: "drive_off" } as const;
  const closed = { shown: false, reason: "task_closed" } as const;
  const base = { managesDrive: false, working: true, toDecide: false, drive: "connected" } as const;

  it("says nothing while there is a way, or when none was ever theirs", () => {
    expect(heldWords({ ...base, choices: choices({ files: shown }) })).toBeNull();
    expect(heldWords({ ...base, choices: choices() })).toBeNull();
  });

  it("says why there is no way to paste an eleventh Drive link", () => {
    const given = choices({ files: shown, drive: { shown: false, reason: "too_many" } });
    expect(heldWords({ ...base, choices: given })?.words).toBe(
      "A version holds at most 10 Drive links.",
    );
  });

  it("says who reconnects Google Drive, and takes the Owner there", () => {
    const given = choices({ files: off, link: off });
    expect(heldWords({ ...base, choices: given, drive: "needs_reconnect" })).toEqual({
      words: "Uploads start again once the Owner reconnects Google Drive.",
      href: null,
      link: null,
      more: "You can still mark the task done.",
    });
    expect(
      heldWords({ ...base, managesDrive: true, choices: given, drive: "needs_reconnect" }),
    ).toEqual({
      words: "Google Drive needs reconnecting.",
      href: "/settings/drive",
      link: "Reconnect",
      more: "You can still mark the task done.",
    });
    expect(heldWords({ ...base, managesDrive: true, choices: given, drive: "never" })?.link).toBe(
      "Connect",
    );
    // Only whoever has it to mark: never a reviewer, nor after it was.
    for (const other of [{ working: false }, { toDecide: true }])
      expect(
        heldWords({ ...base, ...other, choices: given, drive: "needs_reconnect" })?.more,
      ).toBeNull();
  });

  it("says it to the Owner too where only the upload link is theirs, and offers no way meanwhile", () => {
    // The database takes a link while Drive waits to be reconnected; nobody could send with it.
    const given = choices({ link: shown });
    expect(waysOf(given, "needs_reconnect")).toEqual({ files: false, link: false, drive: false });
    expect(waysOf(given, "connected")).toEqual({ files: false, link: true, drive: false });
    expect(
      heldWords({
        ...base,
        managesDrive: true,
        working: false,
        choices: given,
        drive: "needs_reconnect",
      })?.link,
    ).toBe("Reconnect");
  });

  it("tells whoever did the work how to add more after Mark done, and nobody else", () => {
    const given = { ...base, toDecide: true, choices: choices({ files: closed, link: closed }) };
    expect(heldWords(given)?.words).toBe("To add more, ask for changes.");
    expect(heldWords({ ...given, working: false })).toBeNull();
    // Completed or cancelled: nobody is asked for changes any more.
    expect(heldWords({ ...given, toDecide: false })).toBeNull();
  });
});

describe("the Crew's one line for the upload link", () => {
  it("is a number", () => {
    expect(receivedWords(1)).toBe("1 file received by link");
    expect(receivedWords(30)).toBe("30 files received by link");
  });
});

describe("the line of whoever's device is sending", () => {
  const said = (...args: Parameters<typeof keepOpenWords>) => {
    const { lead, text, soFar } = keepOpenWords(...args);
    // Read out as they come: never with the count, which changes several times a second.
    expect(`${lead} ${text}`).not.toMatch(/\d/);
    return [lead, text, soFar].filter(Boolean).join(" ");
  };

  it("counts, in files and in size, only when there is something to count", () => {
    const amount = "3.1 of 5.4 GB";
    expect(said(null, { done: 0, total: 1, amount })).toBe("Keep MaxOff open until it's in.");
    expect(said(null, { done: 8, total: 12, amount })).toBe(
      "Keep MaxOff open until they're in. 8 of 12 so far · 3.1 of 5.4 GB.",
    );
    expect(said(null, { done: 0, total: 12, amount: null })).toBe(
      "Keep MaxOff open until they're in. 0 of 12 so far.",
    );
  });

  it("says when Google takes no more, and that it carries on by itself", () => {
    const amount = "3.1 of 5.4 GB";
    const limit = said("daily_limit", { done: 8, total: 12, amount });
    expect(limit).toContain("carry on by themselves");
    expect(limit).toContain("8 of 12 so far · 3.1 of 5.4 GB.");
    expect(said("busy", { done: 8, total: 12, amount })).toBe(
      "Google is busy. Keep MaxOff open: the files carry on in a moment. 8 of 12 so far · 3.1 of 5.4 GB.",
    );
    expect(said("busy", { done: 0, total: 1, amount })).toBe(
      "Google is busy. Keep MaxOff open: the files carry on in a moment.",
    );
  });
});

describe("Request changes' list tells two files of one name apart", () => {
  it("by who sent it, and by its folder", () => {
    const file = { id: "1", name: "C0001.MP4", driveName: null };
    expect(redoChoice({ ...file, relativePath: "Sam", link: { sender: "Sam" } })).toEqual({
      id: "1",
      name: "Sam - C0001.MP4",
      folder: null,
    });
    expect(
      redoChoice({ ...file, relativePath: "Alex/Day 1/Cam B", link: { sender: "Alex" } }),
    ).toMatchObject({ name: "Alex - C0001.MP4", folder: "Day 1/Cam B" });
    expect(
      redoChoice({ ...file, driveName: "v1 - C0001.MP4", relativePath: "Day 2", link: null }),
    ).toMatchObject({ name: "v1 - C0001.MP4", folder: "Day 2" });
  });
});

describe("a version nobody added a file to", () => {
  it("says what it was handed in with", () => {
    expect(withoutFiles("The caption is in the brief")).toBe("Handed in with a note only.");
    for (const none of [null, undefined, "", "  "])
      expect(withoutFiles(none)).toBe("Handed in without files.");
  });
});
