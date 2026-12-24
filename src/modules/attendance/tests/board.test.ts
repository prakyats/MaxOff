import { describe, expect, it } from "vitest";

import { boardPlaces, todayWords, yesterdayFact } from "../domain/board";
import type { HoursToday } from "../domain/hours";
import { summariseToday, type TodayPerson } from "../domain/review";

/** 9:52 am and 6:10 pm IST. */
const START = "2026-12-23T04:22:00Z";
const END = "2026-12-23T12:40:00Z";

/** Expected, nothing yet. */
const nobody = (name: string, over: Partial<TodayPerson> = {}): TodayPerson => ({
  memberId: name.toLowerCase(),
  name,
  jobTitle: "Photographer",
  started: true,
  dayId: null,
  state: null,
  finalStatus: null,
  submittedChoice: null,
  startedAt: null,
  endedAt: null,
  endNotRecorded: false,
  overtimeFlag: false,
  isDayOff: false,
  onLeave: false,
  leaveType: null,
  ...over,
});
const chose = (
  name: string,
  submittedChoice: TodayPerson["submittedChoice"],
  over: Partial<TodayPerson> = {},
) => nobody(name, { dayId: "d", state: "pending_review", submittedChoice, ...over });
const decided = (
  name: string,
  finalStatus: TodayPerson["finalStatus"],
  over: Partial<TodayPerson> = {},
) => nobody(name, { dayId: "d", state: "approved", finalStatus, ...over });

const hours = (over: Partial<HoursToday>): HoursToday => ({
  memberId: "m",
  rulesOn: true,
  startedAt: START,
  endedAt: null,
  lateMinutes: null,
  lateReason: null,
  endAt: END,
  endSource: "work",
  stayUntil: null,
  earlyLeaveState: null,
  leftEarly: false,
  endedAfterEnd: false,
  ...over,
});

function places(people: TodayPerson[], own: Record<string, HoursToday> = {}, isDayOff = false) {
  return Object.fromEntries(
    boardPlaces(summariseToday(people, isDayOff).board, own).map(({ place, rows }) => [
      place,
      rows.map((row) =>
        [row.person.name, row.fact, row.marked && `! ${row.marked}`, row.waiting && "waits"]
          .filter(Boolean)
          .join(" | "),
      ),
    ]),
  );
}

describe("Everyone today: where each person is (owner 23 Dec 2026)", () => {
  it("puts who isn't in first, then who is in, by name, whatever waits for the Owner", () => {
    const board = boardPlaces(
      summariseToday(
        [
          chose("Vikram", "present", { startedAt: START }),
          decided("Asha", "present", { startedAt: START, endedAt: END }),
          nobody("Rohan"),
          nobody("Divya", { onLeave: true, leaveType: "leave" }),
          chose("Kiran", null, { finalStatus: "absent" }),
          decided("Joel", "absent"),
          decided("Meera", "present"),
        ],
        false,
      ).board,
      {},
    );
    expect(board.map(({ place }) => place)).toEqual([
      "not_started",
      "on_leave",
      "proposed",
      "absent",
      "present",
      "in",
    ]);
    expect(board.at(-1)?.rows.map((row) => [row.person.name, row.fact])).toEqual([
      ["Asha", "9:52 am – 6:10 pm"],
      ["Vikram", "9:52 am"],
    ]);
  });

  it("agrees with Today's line on who is in", () => {
    const people = [
      chose("Half", "half_day", { startedAt: START }),
      decided("Off", "half_day", { startedAt: START }),
      decided("Sent home", "absent", { startedAt: START }),
      chose("On a leave day", "present", { startedAt: START, onLeave: true, leaveType: "leave" }),
    ];
    const summary = summariseToday(people, false);
    expect(summary.in).toBe(3);
    expect(places(people)).toEqual({
      absent: ["Sent home | 9:52 am"],
      in: ["Half | 9:52 am · Half day", "Off | 9:52 am · Half day", "On a leave day | 9:52 am"],
    });
  });

  it("keeps a choice to be away under On leave until he decides it, never as absent", () => {
    expect(
      places([
        chose("A", "leave"),
        chose("B", "half_day"),
        chose("C", "comp_leave"),
        nobody("D", { onLeave: true, leaveType: "leave" }),
        decided("E", "comp_leave"),
        chose("F", null),
      ]),
    ).toEqual({
      on_leave: [
        "A | Photographer · Leave | waits",
        "B | Photographer · Half day | waits",
        "C | Photographer · Comp leave | waits",
        "D | Photographer",
        "E | Photographer · Comp leave",
      ],
      proposed: ["F | Photographer"],
    });
  });

  it("opens the attendance where he decides, and leave only once it is leave", () => {
    const opens = (person: TodayPerson) =>
      boardPlaces(summariseToday([person], false).board, {})[0]?.rows[0]?.opens;
    expect(opens(chose("A", "leave"))).toBe("attendance");
    expect(opens(decided("B", "leave"))).toBe("leave");
    expect(opens(nobody("C", { onLeave: true, leaveType: "leave" }))).toBe("leave");
    expect(opens(decided("D", "half_day", { startedAt: START }))).toBe("attendance");
    expect(opens(decided("E", "absent"))).toBe("attendance");
  });

  it("says after the time only what applies, and marks only what wants a look", () => {
    const at = { startedAt: START };
    expect(
      places(
        [
          chose("A", "present", { ...at, overtimeFlag: true }),
          chose("B", "present", at),
          chose("C", "present", at),
          chose("D", "present", { ...at, endedAt: END }),
          chose("E", "present", { ...at, isDayOff: true }),
        ],
        {
          a: hours({ stayUntil: END }),
          b: hours({ lateMinutes: 22, lateReason: "Bus" }),
          c: hours({ earlyLeaveState: "waiting" }),
          d: hours({ endedAt: END, endedAfterEnd: true, earlyLeaveState: "approved" }),
        },
      ),
    ).toEqual({
      in: [
        "A | 9:52 am · Overtime · Stay until 6:10 pm",
        "B | 9:52 am | ! Late 22 min",
        "C | 9:52 am | ! Asked to leave early",
        "D | 9:52 am – 6:10 pm · Stayed past end time · Left early, approved",
        "E | 9:52 am · Day off",
      ],
    });
  });

  it("says when somebody started who didn't end yesterday", () => {
    expect(yesterdayFact(chose("A", "present", { startedAt: START, endNotRecorded: true }))).toBe(
      "Started 9:52 am",
    );
    expect(yesterdayFact(chose("A", "half_day", { startedAt: START }))).toBe(
      "Started 9:52 am · Half day",
    );
  });
});

describe("a person's today, above their tabs", () => {
  const words = (person: TodayPerson | null) => todayWords(person)?.words;

  it("is one phrase, with what is not ordinary after it", () => {
    const at = { startedAt: START };
    expect(words(chose("A", "present", at))).toBe("In since 9:52 am");
    expect(words(chose("A", "present", { ...at, endedAt: END }))).toBe("9:52 am – 6:10 pm");
    expect(words(chose("A", "half_day", { ...at, overtimeFlag: true }))).toBe(
      "In since 9:52 am · Half day · Overtime",
    );
    expect(words(chose("A", "present", { ...at, isDayOff: true, endNotRecorded: true }))).toBe(
      "In since 9:52 am · Day off · End not recorded",
    );
    expect(words(nobody("A"))).toBe("Not started");
    expect(words(nobody("A", { onLeave: true, leaveType: "leave" }))).toBe("On leave");
    expect(words(decided("A", "comp_leave"))).toBe("Comp leave");
    expect(words(decided("A", "half_day"))).toBe("Half day");
    expect(words(decided("A", "absent", at))).toBe("Absent · 9:52 am");
    expect(words(chose("A", null))).toBe("Absent (proposed)");
  });

  it("has a dot only for somebody not started or absent, and the hourglass on what he decides", () => {
    expect(todayWords(nobody("A"))).toMatchObject({ tone: "attention", waiting: false });
    expect(todayWords(decided("A", "absent"))).toMatchObject({ tone: "danger", waiting: false });
    // An ordinary day waiting for him has no colour here (owner 19 Dec 2026).
    expect(todayWords(chose("A", "present", { startedAt: START }))).toMatchObject({
      tone: null,
      waiting: false,
    });
    expect(todayWords(chose("A", "leave"))).toEqual({ words: "Leave", tone: null, waiting: true });
    expect(todayWords(chose("A", null))).toMatchObject({ tone: null, waiting: true });
  });

  it("says nothing of somebody who isn't expected", () => {
    expect(todayWords(null)).toBeNull();
    expect(todayWords(nobody("A", { isDayOff: true }))).toBeNull();
    expect(todayWords(nobody("A", { started: false }))).toBeNull();
  });
});
