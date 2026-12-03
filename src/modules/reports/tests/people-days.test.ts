import { describe, expect, it } from "vitest";

import { showsStrip, stripsOf, stripWords } from "../domain/people-days";

describe("the People report's day strips (v3.6)", () => {
  it("draws for Week and Month, and Custom up to 31 days", () => {
    expect(showsStrip({ from: "2026-12-01", to: "2026-12-31" })).toBe(true);
    expect(showsStrip({ from: "2026-12-01", to: "2027-01-01" })).toBe(false);
    expect(showsStrip({ from: "2026-12-07", to: "2026-12-13" })).toBe(true);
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

  it("says the days that need a word, then the tasks", () => {
    const days = [
      { status: "late" as const },
      { status: "late" as const },
      { status: "absent" as const },
      { status: "in" as const },
    ];
    expect(stripWords(days, { completed: 7, onTime: 6 })).toBe(
      "2 late · 1 absent · 7 tasks · 6 on time",
    );
    expect(stripWords([{ status: "in" as const }], null)).toBe("No tasks");
    expect(stripWords([], { completed: 1, onTime: 1 })).toBe("1 task · 1 on time");
  });
});
