import { describe, expect, it } from "vitest";

import {
  chartBars,
  daysPast,
  freelancersApartWords,
  lateCharts,
  lateCounts,
  lateHeadingWords,
  lateRowWords,
  sortLate,
  splitLate,
} from "../domain/late-tasks";
import type { DelayFact } from "../domain/owner-reports";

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
});
