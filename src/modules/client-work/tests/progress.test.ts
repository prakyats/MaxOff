import { describe, expect, it } from "vitest";

import {
  celebratedKey,
  celebrateNow,
  cycleMeter,
  itemMeter,
  meterLine,
  percentOf,
  type MeterItem,
} from "../domain/progress";
import type { ItemState } from "../domain/types";
import type { DueStatus } from "../domain/due-words";
import { finishedWords, orderDeliverables } from "../domain/views";

const ticks = (done: number, total: number) =>
  Array.from({ length: total }, (_, index) => ({ done: index < done }));
const item = (state: ItemState, done: number, total: number): MeterItem => ({
  state,
  stages: ticks(done, total),
});

describe("the cycle's progress indicator (6b.11 (5))", () => {
  it("moves with every tick, not only with deliverables done", () => {
    const before = cycleMeter([item("open", 0, 3), item("open", 0, 3)]);
    const after = cycleMeter([item("open", 1, 3), item("open", 0, 3)]);
    expect(before.percent).toBe(0);
    expect(after.percent).toBe(17);
    expect(after.done).toBe(1);
    expect(meterLine(after)).toBe("1 of 6 stages · 0 of 2 deliverables done");
  });

  it("counts a done deliverable whole, leaves closed and carried ones out", () => {
    const meter = cycleMeter([
      item("approved", 1, 4),
      item("done", 0, 2),
      item("open", 2, 4),
      item("cancelled", 0, 5),
      item("carried", 3, 3),
    ]);
    expect(meter.units).toBe(10);
    expect(meter.done).toBe(8);
    expect(meter.next).toBe(1);
    expect(meter.stages).toEqual({ done: 8, total: 10 });
    expect(meter.deliverables).toEqual({ done: 2, total: 3 });
    expect(meter.percent).toBe(80);
    expect(meter.complete).toBe(false);
  });

  it("gives a deliverable without stages one segment", () => {
    const meter = cycleMeter([item("open", 0, 0), item("approved", 0, 0)]);
    expect(meter.units).toBe(2);
    expect(meter.done).toBe(1);
    expect(meter.next).toBe(0);
    expect(meterLine(meter)).toBe("1 of 2 deliverables done");
  });

  it("never reads 100% before everything is done, nor 0% after a tick", () => {
    expect(percentOf(199, 200)).toBe(99);
    expect(percentOf(1, 300)).toBe(1);
    expect(percentOf(0, 0)).toBe(0);
    expect(percentOf(5, 5)).toBe(100);
  });

  it("is complete only when every counted deliverable is done, and says so", () => {
    const complete = cycleMeter([item("approved", 2, 2), item("cancelled", 0, 1)]);
    expect(complete.complete).toBe(true);
    expect(complete.percent).toBe(100);
    expect(cycleMeter([]).complete).toBe(false);
    expect(meterLine(cycleMeter([]))).toBe("No deliverables in this cycle.");
  });

  it("says a cancelled project is cancelled, with its closed deliverables (B8)", () => {
    const closed = { state: "cancelled" as const, stages: [] };
    const done = { state: "approved" as const, stages: [] };
    const at = "2026-10-21T06:00:00Z";
    expect(meterLine(cycleMeter([closed]), at)).toBe("Cancelled 21 Oct · 1 deliverable closed");
    expect(meterLine(cycleMeter([closed, closed]), at)).toBe(
      "Cancelled 21 Oct · 2 deliverables closed",
    );
    expect(meterLine(cycleMeter([done]), at)).toBe("Cancelled 21 Oct · 1 deliverable done");
    expect(meterLine(cycleMeter([closed, closed, done]), at)).toBe(
      "Cancelled 21 Oct · 1 deliverable done, 2 closed",
    );
    expect(meterLine(cycleMeter([]), at)).toBe("Cancelled 21 Oct");
    expect(cycleMeter([closed, done]).closed).toBe(1);
  });

  it("plays the 100% moment once per cycle per device", () => {
    expect(celebratedKey("c1")).toBe("maxoff.cycle-complete.c1");
    expect(celebrateNow(true, null)).toBe(true);
    expect(celebrateNow(true, "2026-10-08")).toBe(false);
    expect(celebrateNow(false, null)).toBe(false);
  });

  it("draws one deliverable's own stages in miniature", () => {
    expect(itemMeter(item("open", 1, 3))).toEqual({ done: 1, next: 1, total: 3 });
    expect(itemMeter(item("open", 3, 3))).toEqual({ done: 3, next: 0, total: 3 });
    expect(itemMeter(item("approved", 0, 3))).toEqual({ done: 3, next: 0, total: 3 });
    expect(itemMeter(item("cancelled", 1, 3))).toEqual({ done: 1, next: 0, total: 3 });
  });
});

describe("the project page's order (6b.11 (1))", () => {
  const row = (
    id: string,
    state: ItemState,
    plannedDate: string | null,
    status: DueStatus = plannedDate ? "dated" : "no_date",
  ) => ({ id, state, plannedDate, due: { status, when: null, late: null } });

  it("puts open ones first, late at the top, then by date; the rest apart in list order", () => {
    const { open, finished } = orderDeliverables([
      row("closed", "cancelled", "2026-10-01"),
      row("undated", "open", null),
      row("later", "open", "2026-10-20"),
      row("late", "open", "2026-10-02", "late"),
      row("done", "approved", "2026-10-03"),
      row("soon", "open", "2026-10-09"),
      row("carried", "carried", null),
      row("undated 2", "open", null),
    ]);
    expect(open.map((item) => item.id)).toEqual(["late", "soon", "later", "undated", "undated 2"]);
    expect(finished.map((item) => item.id)).toEqual(["closed", "done", "carried"]);
  });

  it("an undated one of an ended month is late too, after the ones whose own day has passed", () => {
    const { open } = orderDeliverables([
      row("ended month", "open", null, "late"),
      row("its day", "open", "2026-10-02", "late"),
    ]);
    expect(open.map((item) => item.id)).toEqual(["its day", "ended month"]);
  });

  it("a held project's go by their dates: none of them is late", () => {
    const { open } = orderDeliverables([
      row("undated", "open", null, "on_hold"),
      row("dated", "open", "2026-10-02", "on_hold"),
    ]);
    expect(open.map((item) => item.id)).toEqual(["dated", "undated"]);
  });

  it("folds the finished ones under what they are", () => {
    const states = (...all: ItemState[]) => all.map((state) => ({ state }));
    expect(finishedWords(states("approved"))).toBe("1 done");
    expect(finishedWords(states("approved", "done", "cancelled"))).toBe("2 done · 1 closed");
    expect(finishedWords(states("carried", "cancelled"))).toBe("1 closed · 1 carried");
    expect(finishedWords([])).toBe("");
  });
});
