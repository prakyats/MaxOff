import { describe, expect, it } from "vitest";

import {
  ackLagHours,
  clientsWords,
  handedInOnTime,
  higherIsBetterWords,
  longestWords,
  lowerIsBetterWords,
  type MyClientRow,
  myRowKey,
  myStuck,
  oldestStuckClient,
  onTimeTrendWords,
  overdueByOwner,
  overdueNamesWords,
  reworkShare,
  shortHours,
  tileNote,
} from "../domain/admin-reports";
import { EMPTY_BOARD, sumBoard } from "../domain/owner-reports";
import { monthOf } from "../domain/work-report";

const row = (over: Partial<MyClientRow>): MyClientRow => ({
  ...EMPTY_BOARD,
  clientId: "c",
  clientName: "Client",
  adminId: "a",
  adminName: "Kiran",
  active: true,
  stuck: 0,
  stuckOldestDays: null,
  stuckOldestStage: null,
  sentBack: 0,
  heldSince: null,
  ...over,
});

describe("the Admin's clients card", () => {
  it("names the clients", () => {
    expect(clientsWords(1)).toBe("1 client");
    expect(clientsWords(3)).toBe("3 clients");
  });

  it("gives each row the drawing's one number, held ones with since when", () => {
    expect(myRowKey(row({ planned: 7, done: 3, onTrack: 4 })).text).toBe("4 on track");
    expect(
      myRowKey(row({ planned: 9, done: 4, onTrack: 2, held: 3, heldSince: "2026-12-08" })).text,
    ).toBe("3 on hold · since 8 Dec");
    expect(myRowKey(row({ planned: 3, overdue: 1, onTrack: 2 }))).toEqual({
      text: "1 overdue",
      tone: "bad",
    });
    expect(myRowKey(row({ planned: 0 })).text).toBe("Nothing planned");
  });

  it("adds the stuck count from the rows and finds the longest wait", () => {
    const rows = [
      row({ clientId: "a", stuck: 1, stuckOldestDays: 4.2 }),
      row({ clientId: "b", stuck: 2, stuckOldestDays: 6.5 }),
      row({ clientId: "c" }),
    ];
    expect(myStuck(rows)).toBe(3);
    expect(oldestStuckClient(rows)?.clientId).toBe("b");
    expect(oldestStuckClient([row({})])).toBeNull();
  });

  it("the card's totals are the sum of its rows (landing total == Σ rows)", () => {
    const rows = [
      row({ planned: 8, done: 4, onTrack: 4 }),
      row({ planned: 5, done: 2, overdue: 3 }),
    ];
    const totals = sumBoard(rows);
    expect(totals.planned).toBe(13);
    expect(totals.done + totals.overdue + totals.onTrack).toBe(13);
  });

  it("words the on-time trend in points against the period before", () => {
    const base = { done: 10, doneOnTime: 9, prevDone: 10, prevDoneOnTime: 9 };
    expect(onTimeTrendWords(base, "Nov")).toBe("On time · same as Nov");
    expect(onTimeTrendWords({ ...base, prevDoneOnTime: 5 }, "Nov")).toBe(
      "On time · 40 pts better than Nov",
    );
    expect(onTimeTrendWords({ ...base, doneOnTime: 8 }, "Nov")).toBe(
      "On time · 10 pts worse than Nov",
    );
    expect(onTimeTrendWords({ ...base, prevDone: 0 }, "Nov")).toBe("On time");
  });

  it("words hours short and compares lower-is-better figures", () => {
    expect(shortHours(null)).toBe("—");
    expect(shortHours(6.2)).toBe("6 h");
    expect(shortHours(36)).toBe("1.5 d");
    expect(lowerIsBetterWords(6, 9, shortHours)).toBe("better, was 9 h");
    expect(lowerIsBetterWords(12, 9, shortHours)).toBe("worse, was 9 h");
    expect(lowerIsBetterWords(9, 9.2, shortHours)).toBe("same as before");
    expect(lowerIsBetterWords(null, 9, shortHours)).toBeNull();
    // A tile's words: never "Nothing handed in" under a figure (live until 23 Dec 2026).
    expect(tileNote("better, was 60%", 77, "Nothing handed in")).toBe("better, was 60%");
    expect(tileNote(null, 77, "Nothing handed in")).toBe("nothing to compare with yet");
    expect(tileNote(null, 0, "Nothing handed in")).toBe("nothing to compare with yet");
    expect(tileNote(null, null, "Nothing handed in")).toBe("Nothing handed in");
    expect(tileNote(null, 12, "Nothing handed in", "of what was handed in")).toBe(
      "of what was handed in",
    );
    expect(higherIsBetterWords(86, 81, (v) => `${v}%`)).toBe("better, was 81%");
    expect(higherIsBetterWords(70, 81, (v) => `${v}%`)).toBe("worse, was 81%");
  });
});

describe("the Admin's task tiles", () => {
  const period = monthOf("2026-12-18");

  const facts = {
    submissions: [
      // t1: first hand-in on time, a second one later (counted once, by the first).
      {
        taskId: "t1",
        at: "2026-12-02T05:00:00.000Z",
        primaryOwnerId: "a",
        dueAt: "2026-12-02T12:30:00.000Z",
      },
      {
        taskId: "t1",
        at: "2026-12-04T05:00:00.000Z",
        primaryOwnerId: "a",
        dueAt: "2026-12-02T12:30:00.000Z",
      },
      // t2: late.
      {
        taskId: "t2",
        at: "2026-12-05T05:00:00.000Z",
        primaryOwnerId: "b",
        dueAt: "2026-12-03T12:30:00.000Z",
      },
      // t3: on time, last month.
      {
        taskId: "t3",
        at: "2026-11-05T05:00:00.000Z",
        primaryOwnerId: "b",
        dueAt: "2026-11-06T12:30:00.000Z",
      },
    ],
    reviews: [
      {
        taskId: "t1",
        step: "admin" as const,
        decision: "rejected" as const,
        reviewerId: "k",
        at: "2026-12-03T05:00:00.000Z",
        handedInAt: "2026-12-02T05:00:00.000Z",
        primaryOwnerId: "a",
      },
    ],
    notes: [
      {
        taskId: "t1",
        memberId: "a",
        assignedAt: "2026-12-01T05:00:00.000Z",
        acknowledgedAt: "2026-12-01T07:00:00.000Z",
      },
      {
        taskId: "t2",
        memberId: "b",
        assignedAt: "2026-12-01T05:00:00.000Z",
        acknowledgedAt: "2026-12-01T09:00:00.000Z",
      },
    ],
  };

  it("counts rework, acknowledgement lag and handed in on time over every task seen", () => {
    expect(reworkShare(facts, period)).toBe(33);
    expect(reworkShare(facts, { from: "2026-10-01", to: "2026-10-31" })).toBeNull();
    expect(ackLagHours(facts, period)).toBe(3);
    expect(handedInOnTime(facts, period)).toBe(50);
    expect(handedInOnTime(facts, { from: "2026-11-01", to: "2026-11-30" })).toBe(100);
  });

  it("names who holds the overdue tasks, most first, never a held one or one still being copied", () => {
    const now = new Date("2026-12-18T06:00:00.000Z");
    const task = (
      id: string,
      owner: string,
      due: string,
      heldAt: string | null = null,
      copyingSince: string | null = null,
    ) => ({
      id,
      state: "in_progress",
      dueAt: due,
      primaryOwnerId: owner,
      assigneeIds: [owner],
      heldAt,
      copyingSince,
    });
    const names: Record<string, string> = { a: "Arjun Rao", d: "Dev Shah" };
    const overdue = overdueByOwner(
      [
        task("1", "a", "2026-12-10T12:30:00.000Z"),
        task("2", "a", "2026-12-11T12:30:00.000Z"),
        task("3", "a", "2026-12-12T12:30:00.000Z"),
        task("4", "d", "2026-12-12T12:30:00.000Z"),
        task("5", "d", "2026-12-12T12:30:00.000Z", "2026-12-13T00:00:00.000Z"),
        task("7", "d", "2026-12-12T12:30:00.000Z", null, "2026-12-12T12:00:00.000Z"),
        task("6", "d", "2026-12-20T12:30:00.000Z"),
      ],
      now,
      (id) => names[id] ?? "Someone",
    );
    expect(overdue.total).toBe(4);
    expect(overdueNamesWords(overdue.people)).toBe("Arjun 3 · Dev 1");
    expect(overdueNamesWords([])).toBe("None overdue");
  });
});

describe("where the deliverables sit", () => {
  it("words the longest wait in whole days, nothing under a day", () => {
    expect(longestWords(3.4)).toBe("longest 3 days");
    expect(longestWords(1.2)).toBe("longest 1 day");
    expect(longestWords(0.6)).toBe("");
  });
});
