import { describe, expect, it } from "vitest";

import {
  comparedPeriod,
  comparedWords,
  monthOf,
  periodClockCaption,
  weekOf,
  workingDaysBetween,
  workingShare,
} from "../domain/work-report";

/** The drawing's month: Sundays off, 18 Dec 2026 is working day 16 of 27. */
const SUNDAYS = { weeklyOffDays: [0] as const };
const TODAY = "2026-12-18";

describe("owner 10 Dec 2026: the tiles compare with the same point, in working days", () => {
  it("counts working days, Sundays and holidays left out", () => {
    expect(workingDaysBetween("2026-12-01", TODAY, SUNDAYS)).toBe(16);
    expect(workingDaysBetween("2026-12-01", "2026-12-31", SUNDAYS)).toBe(27);
    expect(workingDaysBetween("2026-12-01", TODAY, { ...SUNDAYS, holidays: ["2026-12-03"] })).toBe(
      15,
    );
  });

  it("cuts the month before at the same working day", () => {
    const point = comparedPeriod(monthOf(TODAY), TODAY, SUNDAYS);
    expect(point.workingDay).toBe(16);
    expect(point.before).toEqual({ kind: "month", from: "2026-11-01", to: "2026-11-19" });
    // A holiday in November moves its 16th working day a day later.
    expect(
      comparedPeriod(monthOf(TODAY), TODAY, { ...SUNDAYS, holidays: ["2026-11-16"] }).before.to,
    ).toBe("2026-11-20");
    // November has 25 working days: December's 27th ends at November's end.
    expect(comparedPeriod(monthOf(TODAY), "2026-12-31", SUNDAYS).before.to).toBe("2026-11-30");
    // The 1st before any working day still compares with day 1.
    expect(comparedPeriod(monthOf("2026-11-01"), "2026-11-01", SUNDAYS).workingDay).toBe(1);
  });

  it("compares a past month, a week and a custom range with the whole period before", () => {
    expect(comparedPeriod(monthOf("2026-11-05"), TODAY, SUNDAYS)).toEqual({
      before: { kind: "month", from: "2026-10-01", to: "2026-10-31" },
      workingDay: null,
    });
    expect(comparedPeriod(weekOf(TODAY), TODAY, SUNDAYS).workingDay).toBeNull();
  });

  it("says what it compares with", () => {
    expect(comparedWords(monthOf(TODAY), TODAY, 16)).toBe(
      "Compared with the same point in November (working day 16).",
    );
    expect(comparedWords(monthOf("2026-11-05"), TODAY, null)).toBe("Compared with October.");
    expect(comparedWords(weekOf(TODAY), TODAY, null)).toBe("Compared with last week.");
    expect(
      comparedWords({ kind: "custom", from: "2026-12-01", to: "2026-12-10" }, TODAY, null),
    ).toBe("Compared with the same number of days before.");
  });

  it("the clock's caption counts working days gone, today not counted", () => {
    const share = workingShare(monthOf(TODAY), TODAY, SUNDAYS);
    expect(share).toBeCloseTo((15 / 27) * 100);
    expect(periodClockCaption(share, { done: 31, planned: 64 })).toBe(
      "56% of working days gone · 48% done",
    );
    expect(workingShare(monthOf("2026-11-05"), TODAY, SUNDAYS)).toBeNull();
    expect(periodClockCaption(null, { done: 1, planned: 2 })).toBeNull();
  });
});
