import { describe, expect, it } from "vitest";

import {
  chartBars,
  daysPast,
  freelancersApartWords,
  lateCharts,
  lateCounts,
  lateForRows,
  lateHeadingWords,
  lateRowWords,
  lateFoldWords,
  seeAllWords,
  sortLate,
  splitLate,
} from "../domain/late-tasks";
import type { DelayFact } from "../domain/owner-reports";
import { type PersonTasks, subtotal } from "../domain/tasks-by-person";

const NOW = new Date("2026-11-08T12:30:00Z");

function delay(over: Partial<DelayFact>): DelayFact {
  return {
    taskId: "t",
    title: "Task",
    primaryOwnerId: "a",
    typeName: "Edit",
    clientName: "Delta Motors",
    dueAt: "2026-11-05T12:30:00Z",
    handedInAt: null,
    open: true,
    lateReason: null,
    ...over,
  };
}

describe("Late and overdue tasks (v3.11, as drawn)", () => {
  it("days past the deadline: to the hand-in, or to now while open; at least 1", () => {
    expect(daysPast(delay({}), NOW)).toBe(3);
    expect(daysPast(delay({ open: false, handedInAt: "2026-11-07T12:30:00Z" }), NOW)).toBe(2);
    expect(daysPast(delay({ open: false, handedInAt: "2026-11-05T13:30:00Z" }), NOW)).toBe(1);
    // Overdue again after a send-back: counted to now, not to the old hand-in.
    expect(daysPast(delay({ handedInAt: "2026-11-06T12:30:00Z" }), NOW)).toBe(3);
  });

  it("the row's words as drawn, the late reason in quotes, no type or label left out", () => {
    expect(lateRowWords(delay({}), "Arjun", NOW)).toBe(
      "Arjun · Edit · Delta Motors · overdue 3 days",
    );
    expect(
      lateRowWords(
        delay({
          typeName: "Script",
          clientName: null,
          open: false,
          handedInAt: "2026-11-07T12:30:00Z",
          lateReason: "Brief changed on the 9th",
        }),
        "Meera",
        NOW,
      ),
    ).toBe("Meera · Script · handed in 2 days late · “Brief changed on the 9th”");
  });

  it("freelancers apart; counts, overdue first then late, longest past first", () => {
    const facts = [
      delay({ taskId: "1", title: "Late one", open: false, handedInAt: "2026-11-06T12:30:00Z" }),
      delay({ taskId: "2", title: "Overdue short", dueAt: "2026-11-07T12:30:00Z" }),
      delay({ taskId: "3", title: "Overdue long" }),
      delay({ taskId: "4", title: "Freelance", primaryOwnerId: "f" }),
    ];
    const split = splitLate(facts, (id) => (id === "f" ? "freelance" : "permanent"));
    expect(split.freelancers.map((fact) => fact.taskId)).toEqual(["4"]);
    expect(sortLate(split.employees, NOW).map((fact) => fact.title)).toEqual([
      "Overdue long",
      "Overdue short",
      "Late one",
    ]);
    const counts = lateCounts(split.employees);
    // A closed month's saved figures (22 Dec 2026).
    expect(lateHeadingWords(counts, true)).toMatch(/ completed late · \d+ overdue at close$/);
    expect(lateHeadingWords(counts)).toBe(
      "Employees · 3 in the period: 1 completed late · 2 overdue now",
    );
    expect(freelancersApartWords(lateCounts(split.freelancers))).toBe(
      "Freelancers apart: 0 completed late · 1 overdue",
    );
  });

  it("charts: most first, at most five bars, the rest as Other; no label reads No label", () => {
    const groups = [6, 5, 4, 3, 2, 1].map((count, index) => ({
      key: `k${index}`,
      label: `T${index}`,
      count,
    }));
    expect(chartBars(groups).map((bar) => [bar.label, bar.count])).toEqual([
      ["T0", 6],
      ["T1", 5],
      ["T2", 4],
      ["T3", 3],
      ["Other", 3],
    ]);
    const charts = lateCharts([delay({}), delay({ taskId: "2", clientName: null })]);
    expect(charts.byLabel.map((bar) => bar.label)).toEqual(["Delta Motors", "No label"]);
    expect(charts.byType).toEqual([{ key: "Edit", label: "Edit", count: 2 }]);
  });

  it("the heading's counts equal the blocks' subtotals; the Owner's own tasks are never listed", () => {
    const row = (memberId: string, over: Partial<PersonTasks>): PersonTasks => ({
      memberId,
      fullName: memberId,
      engagement: "permanent",
      due: 0,
      dueDone: 0,
      ownedCompleted: 0,
      onTime: 0,
      completedLate: 0,
      helped: 0,
      revisionLoops: 0,
      handInHours: null,
      notedInHours: null,
      openNow: 0,
      overdueNow: 0,
      ...over,
    });
    const rows = [
      row("a", { ownedCompleted: 1, completedLate: 1, openNow: 1, overdueNow: 1 }),
      row("f", { engagement: "freelance", openNow: 1, overdueNow: 1 }),
    ];
    const facts = [
      delay({ taskId: "1", primaryOwnerId: "a", open: false, handedInAt: "2026-11-06T12:30:00Z" }),
      delay({ taskId: "2", primaryOwnerId: "a" }),
      delay({ taskId: "3", primaryOwnerId: "f" }),
      delay({ taskId: "4", primaryOwnerId: "owner" }),
    ];
    const split = lateForRows(facts, rows);
    const employees = subtotal(rows.filter((r) => r.engagement === "permanent"));
    const freelancers = subtotal(rows.filter((r) => r.engagement === "freelance"));
    expect(lateCounts(split.employees)).toEqual({
      total: 2,
      late: employees.completedLate,
      overdue: employees.overdueNow,
    });
    expect(lateCounts(split.freelancers).overdue).toBe(freelancers.overdueNow);
    expect([...split.employees, ...split.freelancers].map((fact) => fact.taskId)).not.toContain(
      "4",
    );
  });
});

describe("the see-the-rest row (v3.15 T2)", () => {
  it("names one task, says both for two, counts from three", () => {
    expect(seeAllWords([delay({})])).toBe("See the overdue task");
    expect(seeAllWords([delay({ open: false, handedInAt: "2026-11-06T05:00:00Z" })])).toBe(
      "See the late task",
    );
    expect(seeAllWords([delay({ taskId: "a" }), delay({ taskId: "b" })])).toBe("See both tasks");
    expect(seeAllWords([delay({}), delay({}), delay({})])).toBe("See all 3");
  });

  it("names the freelancers' tasks when they are all there is, never See all 0", () => {
    const apart = [delay({ taskId: "f" })];
    expect(seeAllWords([], apart)).toBe("See the overdue task");
    expect(seeAllWords([], [...apart, delay({ taskId: "g" })])).toBe("See both tasks");
    expect(seeAllWords([delay({}), delay({}), delay({})], apart)).toBe("See all 3");
  });

  it("says the charts in one line by the biggest client label", () => {
    const labels = [
      { key: "m", label: "Maple & Moss Florists", count: 3 },
      { key: "", label: "No label", count: 2 },
    ];
    expect(lateFoldWords(labels)).toBe("most: Maple & Moss Florists, 3");
    // The chart's first bar, whichever it is: tasks without a label too.
    expect(lateFoldWords([{ key: "", label: "No label", count: 6 }, ...labels])).toBe(
      "most: No label, 6",
    );
    expect(lateFoldWords([])).toBe("");
  });
});
