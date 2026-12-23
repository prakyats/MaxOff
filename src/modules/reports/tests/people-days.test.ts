import { describe, expect, it } from "vitest";

import {
  calendarDays,
  dayWords,
  daysFrom,
  stripLabel,
  stripsOf,
  stripTally,
} from "../domain/people-days";

describe("the day strips (v3.6, on Month since the locked design)", () => {
  it("spreads each person's day words from the month's first day on", () => {
    expect(
      daysFrom("2026-11-01", [
        { memberId: "a", statuses: ["off", "in"] },
        { memberId: "b", statuses: [] },
      ]),
    ).toEqual([
      { memberId: "a", date: "2026-11-01", status: "off" },
      { memberId: "a", date: "2026-11-02", status: "in" },
    ]);
  });

  it("groups the rows per person, days in order, an unknown word as none", () => {
    expect(
      stripsOf([
        { memberId: "a", date: "2026-12-02", status: "late" },
        { memberId: "a", date: "2026-12-01", status: "in" },
        { memberId: "b", date: "2026-12-01", status: "strange" },
      ]),
    ).toEqual([
      {
        memberId: "a",
        days: [
          { date: "2026-12-01", status: "in" },
          { date: "2026-12-02", status: "late" },
        ],
      },
      { memberId: "b", days: [{ date: "2026-12-01", status: "none" }] },
    ]);
  });

  it("says the days that need a word, and a strip's spoken label", () => {
    const days = [
      { status: "late" as const },
      { status: "late" as const },
      { status: "absent" as const },
      { status: "in" as const },
    ];
    expect(dayWords(days)).toEqual(["2 late", "1 absent"]);
    expect(
      dayWords([
        { status: "waiting" as const },
        { status: "waiting_half" as const },
        { status: "half" as const },
      ]),
    ).toEqual(["1½ waiting"]);
    expect(dayWords([{ status: "waiting_half" as const }])).toEqual(["½ waiting"]);
    expect(stripLabel("Asha Rao", days)).toBe("Asha Rao: 2 late · 1 absent");
    expect(stripLabel("Ravi", [{ status: "in" as const }])).toBe(
      "Ravi: no late, absent, leave or waiting days",
    );
  });

  it("reads the month's calendar from the strips, today counted as so far", () => {
    const strip = (memberId: string, statuses: string[]) => ({
      memberId,
      days: statuses.map((status, index) => ({
        date: `2026-12-${String(index + 1).padStart(2, "0")}`,
        status: status as "in",
      })),
    });
    // The 2nd is a day off (b's strip says so, though a came in); today is the 4th.
    const tally = stripTally(
      [
        strip("a", ["in", "in", "late", "ahead", "ahead"]),
        strip("b", ["none", "off", "absent", "ahead", "ahead"]),
      ],
      "2026-12-04",
    );
    expect(tally).toEqual({ working: 4, gone: 2, soFarDays: 3, todayWorking: true });
    expect(stripTally([], "2026-12-04")).toEqual({
      working: 0,
      gone: 0,
      soFarDays: 0,
      todayWorking: false,
    });
  });
});

describe("v3.12 the person's month calendar words", () => {
  it("says each state in a word, and a late start's clock time", () => {
    const days = calendarDays(
      [
        { date: "2026-12-01", status: "in" },
        { date: "2026-12-02", status: "late" },
        { date: "2026-12-03", status: "late" },
        { date: "2026-12-04", status: "absent" },
        { date: "2026-12-05", status: "leave" },
        { date: "2026-12-06", status: "off" },
        { date: "2026-12-07", status: "waiting_half" },
        { date: "2026-12-08", status: "ahead" },
      ],
      new Map([["2026-12-02", "10:42"]]),
    );
    expect(days.map((day) => day.word)).toEqual([
      "In",
      "10:42",
      "Late",
      "Absent",
      "Leave",
      "Off",
      "Not decided",
      "",
    ]);
  });
});
