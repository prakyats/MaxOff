import { describe, expect, it } from "vitest";

import { dayWords, stripLabel, stripsOf, stripTally } from "../domain/people-days";

describe("the day strips (v3.6, on Month since the locked design)", () => {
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
    expect(stripLabel("Asha Rao", days)).toBe("Asha Rao: 2 late · 1 absent");
    expect(stripLabel("Ravi", [{ status: "in" as const }])).toBe(
      "Ravi: no late, absent, leave or waiting days",
    );
  });

  it("tallies the month's working days, those gone, and each person's so far", () => {
    const strip = (memberId: string, statuses: string[]) => ({
      memberId,
      days: statuses.map((status, index) => ({
        date: `2026-12-${String(index + 1).padStart(2, "0")}`,
        status: status as "in",
      })),
    });
    const tally = stripTally([
      strip("a", ["in", "off", "late", "ahead", "ahead"]),
      strip("b", ["none", "off", "absent", "ahead", "ahead"]),
    ]);
    expect(tally.working).toBe(4);
    expect(tally.gone).toBe(2);
    expect(tally.soFar.get("a")).toBe(2);
    expect(tally.soFarTotal).toBe(4);
    expect(stripTally([])).toEqual({ working: 0, gone: 0, soFar: new Map(), soFarTotal: 0 });
  });
});
