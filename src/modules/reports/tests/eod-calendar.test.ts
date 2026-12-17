import { describe, expect, it } from "vitest";

import { addISTDays } from "@/core/time";

import {
  eodBarHeight,
  eodScales,
  cellLabel,
  eodCalendar,
  eodPaceAverage,
  eodPaceNeeded,
  type EodSavedDay,
  eodSavedDay,
  neededWords,
  paceNote,
  paceWindowWords,
  workingDaysAfter,
} from "../domain/eod-calendar";

/** Sundays off, as the locked design's December. */
const SUNDAYS = { weeklyOffDays: [0] };

function day(date: string, done: number, extra: Partial<EodSavedDay> = {}): EodSavedDay {
  return {
    date,
    generatedAt: `${addISTDays(date, 1)}T05:00:00+05:30`,
    bars: { done, tasks: 5, overdue: 1 },
    off: false,
    ...extra,
  };
}

describe("eodSavedDay", () => {
  it("reads the strip and the day off", () => {
    expect(
      eodSavedDay({
        date: "2026-12-17",
        generatedAt: "x",
        strip: { deliverables_done: 5, tasks_completed: 7, overdue_now: 5, wait_for_you: 6 },
        dayOff: { holiday: null, weekly_off: false },
      }),
    ).toEqual({
      date: "2026-12-17",
      generatedAt: "x",
      bars: { done: 5, tasks: 7, overdue: 5 },
      off: false,
    });
  });

  it("a report saved before v3.1 has no bars; a holiday or weekly off day is off", () => {
    const old = eodSavedDay({ date: "2026-11-20", generatedAt: "x", strip: null, dayOff: null });
    expect(old.bars).toBeNull();
    expect(old.off).toBe(false);
    expect(
      eodSavedDay({
        date: "2026-12-25",
        generatedAt: "x",
        strip: null,
        dayOff: { holiday: "Christmas", weekly_off: false },
      }).off,
    ).toBe(true);
  });
});

describe("eodBarHeight and eodScales (v3.15 E2: two scales, never capped)", () => {
  it("scales a bar to its month's highest, never past the box", () => {
    expect(eodBarHeight(22, 22)).toBe(100);
    expect(eodBarHeight(11, 22)).toBe(50);
    expect(eodBarHeight(30, 22)).toBe(100);
    expect(eodBarHeight(0, 0)).toBe(0);
  });

  it("keeps done and completed on one scale and overdue on its own", () => {
    const bars = (done: number, tasks: number, overdue: number) => ({
      bars: { done, tasks, overdue },
    });
    expect(eodScales([bars(3, 5, 20), bars(6, 2, 22), { bars: null }])).toEqual({
      work: 6,
      overdue: 22,
    });
    expect(eodScales([])).toEqual({ work: 1, overdue: 1 });
  });
});

describe("eodCalendar", () => {
  const saved = [
    day("2026-12-17", 5),
    day("2026-12-13", 0, { off: true, bars: null }),
    day("2026-12-02", 1, { bars: null }),
  ];
  const { blanks, cells } = eodCalendar({
    from: "2026-12-01",
    to: "2026-12-31",
    today: "2026-12-18",
    saved,
    rules: SUNDAYS,
  });

  it("starts on Monday: 1 Dec 2026 is a Tuesday, one blank", () => {
    expect(blanks).toBe(1);
    expect(cells).toHaveLength(31);
  });

  it("marks each day: saved with bars, today live, future, missing, off", () => {
    const at = (d: number) => cells[d - 1]!;
    expect(at(17)).toMatchObject({ state: "saved", bars: { done: 5, tasks: 5, overdue: 1 } });
    expect(at(17).label).toBe(
      "Thu 17 Dec: 5 deliverables done, 5 tasks completed, 1 overdue at close",
    );
    expect(cellLabel("2026-12-17", "saved", false, { done: 1, tasks: 1, overdue: 0 })).toBe(
      "Thu 17 Dec: 1 deliverable done, 1 task completed, 0 overdue at close",
    );
    expect(at(18)).toMatchObject({ state: "today", bars: null });
    expect(at(19)).toMatchObject({ state: "future" });
    expect(at(16)).toMatchObject({ state: "missing", off: false });
    expect(at(13)).toMatchObject({ state: "saved", off: true, bars: null });
    // Unsaved Sunday: the rules say off.
    expect(at(20)).toMatchObject({ state: "future", off: true });
    // Saved before v3.1: a plain cell that still opens.
    expect(at(2)).toMatchObject({ state: "saved", bars: null, label: "Wed 2 Dec: saved" });
  });
});

describe("the pace card", () => {
  // The locked design: 14 closed working days 2–17 Dec (Sundays off), 28 done.
  const done = [2, 1, 3, 2, 2, 3, 1, 1, 2, 0, 3, 1, 2, 5];
  const working: string[] = [];
  for (let d = "2026-12-02"; working.length < 14; d = addISTDays(d, 1)) {
    if (new Date(`${d}T00:00:00Z`).getUTCDay() !== 0) working.push(d);
  }
  const saved = [
    ...working.map((date, i) => day(date, done[i]!)),
    day("2026-12-06", 9, { off: true }),
    day("2026-12-01", 7),
    day("2026-11-30", 4, { bars: null }),
  ];

  it("averages the last 14 closed working days, today left out", () => {
    const average = eodPaceAverage([...saved, day("2026-12-18", 9)], "2026-12-18");
    expect(average.days).toHaveLength(14);
    expect(average.days[0]?.date).toBe("2026-12-02");
    expect(average.days[13]?.date).toBe("2026-12-17");
    expect(average.total).toBe(28);
    expect(average.perDay).toBe(2);
    expect(paceWindowWords(average.days)).toBe("last 14 closed working days (2–17 Dec)");
  });

  it("until 14 exist, counts the days there are; none gives no rate", () => {
    const few = eodPaceAverage(
      [day("2026-12-01", 3), day("2026-11-30", 1, { bars: null })],
      "2026-12-02",
    );
    expect(few.days).toHaveLength(1);
    expect(paceWindowWords(few.days)).toBe("last closed working day (1 Dec)");
    expect(eodPaceAverage([], "2026-12-02").perDay).toBeNull();
  });

  it("needed = not done ÷ working days left after today (Sundays off)", () => {
    const left = workingDaysAfter("2026-12-18", "2026-12-31", SUNDAYS);
    expect(left).toBe(11);
    const needed = eodPaceNeeded(30, left);
    expect(needed?.toFixed(1)).toBe("2.7");
    expect(neededWords(needed, 30, "December")).toBe("2.7 a day needed to finish December");
    expect(
      paceNote({ days: Array(14).fill({ date: "x", done: 2 }), total: 28, perDay: 2 }, 30, 11),
    ).toBe("28 done in 14 days. Needed = 30 not done ÷ 11 working days left after today.");
  });

  it("holidays are not working days; nothing left or no days left say so", () => {
    expect(
      workingDaysAfter("2026-12-18", "2026-12-31", { ...SUNDAYS, holidays: ["2026-12-25"] }),
    ).toBe(10);
    expect(workingDaysAfter("2026-12-31", "2026-12-31", SUNDAYS)).toBe(0);
    expect(eodPaceNeeded(5, 0)).toBeNull();
    expect(neededWords(null, 5, "December")).toBe("No working days left in December");
    expect(neededWords(0, 0, "December")).toBe("Nothing left to finish December");
  });
});
