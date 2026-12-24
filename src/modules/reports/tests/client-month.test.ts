import { describe, expect, it } from "vitest";

import {
  monthCounts,
  monthFact,
  monthKey,
  monthTitle,
  sentBackTimes,
  stuckInAMonth,
} from "../domain/client-month";
import type { ClientSummary, ProjectPart } from "../domain/owner-reports";
import { monthOf } from "../domain/work-report";

const TODAY = "2026-12-22";

describe("a client's month, in words", () => {
  it("is named by its month, the year only when it is another one", () => {
    expect(monthTitle(monthOf(TODAY), TODAY)).toBe("December");
    expect(monthTitle(monthOf("2026-11-03"), TODAY)).toBe("November");
    expect(monthTitle(monthOf("2025-12-03"), TODAY)).toBe("December 2025");
    expect(monthTitle({ kind: "custom", from: "2026-12-01", to: "2026-12-15" }, TODAY)).toMatch(
      /1.*15 Dec/,
    );
  });

  it("says one fact on its line", () => {
    const summary = (done: number, planned: number) =>
      ({ client: { done, planned }, projects: [] }) as unknown as ClientSummary;
    expect(monthFact(summary(1, 6))).toBe("1 of 6 done");
    expect(monthFact(summary(0, 0))).toBe("Nothing planned");
    expect(monthFact(null)).toBe("Couldn't load");
  });

  it("lists only what is not zero", () => {
    expect(monthCounts({ overdue: 1, noDate: 2, onTrack: 2, held: 0 })).toEqual([
      { key: "late", label: "Late", count: 1 },
      { key: "no_date", label: "No date", count: 2 },
      { key: "on_track", label: "On track", count: 2 },
    ]);
    expect(monthCounts({ overdue: 0, noDate: 0, onTrack: 0, held: 0 })).toEqual([]);
  });

  it("gives a project one word, late first", () => {
    const part = (over: Partial<ProjectPart>) =>
      ({ planned: 4, done: 0, overdue: 0, noDate: 0, onTrack: 0, held: 0, ...over }) as ProjectPart;
    expect(monthKey(part({ overdue: 1, noDate: 2 }))).toEqual({ words: "1 late", tone: "danger" });
    expect(monthKey(part({ noDate: 2 }))).toEqual({ words: "2 no date", tone: "attention" });
    expect(monthKey(part({ held: 4 }))).toEqual({ words: "4 on hold", tone: "attention" });
    expect(monthKey(part({ onTrack: 1 }))).toEqual({ words: "1 on track", tone: null });
    expect(monthKey(part({ done: 4 }))).toEqual({ words: "All done", tone: null });
    expect(monthKey(part({ planned: 0 }))).toEqual({ words: "Nothing planned", tone: "attention" });
  });

  it("names what is stuck and sent back only when something is", () => {
    expect(stuckInAMonth({ stuck: 4, stuckOldestDays: 52.4, stuckOldestStage: "Idea" })).toBe(
      "4 · oldest 52 days at Idea",
    );
    expect(stuckInAMonth({ stuck: 1, stuckOldestDays: 1, stuckOldestStage: null })).toBe(
      "1 · oldest 1 day",
    );
    expect(stuckInAMonth({ stuck: 0, stuckOldestDays: null, stuckOldestStage: null })).toBeNull();
    expect(sentBackTimes(0)).toBeNull();
    expect(sentBackTimes(1)).toBe("Once");
    expect(sentBackTimes(3)).toBe("3 times");
  });
});
