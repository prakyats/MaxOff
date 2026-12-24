import { describe, expect, it } from "vitest";

import { onHoldText, revenueView, toRevenueMonth } from "../domain/revenue";
import {
  MASKED_AMOUNT,
  monthTotalsOf,
  type MonthTotals,
  revenueAmounts,
  todayRevenueLine,
  todayRevenueNote,
} from "../domain/today";

const totals = (over: Partial<MonthTotals> = {}): MonthTotals => ({
  month: "2026-11-01",
  potential: 120000,
  achieved: 45000,
  remaining: 75000,
  onHold: 0,
  closedNotAchieved: 0,
  notPriced: 0,
  noAmount: 0,
  ...over,
});

const C1 = "11111111-1111-4111-8111-111111111111";
const C2 = "22222222-2222-4222-8222-222222222222";
const P1 = "33333333-3333-4333-8333-333333333333";
const P2 = "44444444-4444-4444-8444-444444444444";
const P3 = "55555555-5555-4555-8555-555555555555";
const Y1 = "77777777-7777-4777-8777-777777777777";
const Y2 = "88888888-8888-4888-8888-888888888888";

const cycle = (over: Record<string, unknown> = {}) => ({
  client_id: C1,
  client_name: "Zeta Foods",
  project_id: P1,
  project_name: "Monthly reels",
  cycle_id: Y1,
  label: "November 2026",
  category: "retainer",
  amount: 40000,
  potential: 42718,
  achieved: 13333.34,
  achieved_calculated: 13333.34,
  closed_not_achieved: 0,
  remaining: 29384.66,
  added_value: 2718,
  added_count: 2,
  not_priced_count: 1,
  plan_count: 12,
  done_count: 4,
  held: false,
  ...over,
});

const project = (over: Record<string, unknown> = {}) => ({
  client_id: C2,
  client_name: "acme Studio",
  project_id: P2,
  project_name: "Brand film",
  category: "project",
  state: "in_progress",
  delivery_date: "2026-11-15",
  amount: 60000,
  potential: 60000,
  achieved: 0,
  achieved_calculated: 0,
  closed_not_achieved: 0,
  was_due: false,
  ready_to_complete: false,
  held: false,
  advances_kept: 0,
  ...over,
});

const month = toRevenueMonth({
  month: "2026-11-01",
  this_month: "2026-11-01",
  months: ["2026-11-01"],
  cycles: [
    cycle({ held: true }),
    cycle({ cycle_id: Y2, amount: null, potential: 0, remaining: 0, not_priced_count: 2 }),
  ],
  projects: [
    project({ held: true, potential: 60000, achieved: 0 }),
    project({
      project_id: P3,
      amount: 25000,
      potential: 25000,
      achieved: 25000,
      state: "completed",
    }),
  ],
  advances: [],
});

describe("monthTotalsOf: the Today line's figures are the Revenue page's (one truth)", () => {
  it("equals the Revenue page's month summary (All): Potential, Achieved, Remaining and On hold", () => {
    const line = monthTotalsOf(month);
    const page = revenueView(month, "all").totals;
    expect(line.month).toBe("2026-11-01");
    expect(line.potential).toBe(page.potential);
    expect(line.achieved).toBe(page.achieved);
    expect(line.remaining).toBe(page.remaining);
    expect(line.onHold).toBe(page.onHold);
    expect(line.onHold).toBe(89384.66);
  });

  it("counts the deliverables not priced and the lines with no amount, as the page's Needs a look", () => {
    expect(monthTotalsOf(month)).toMatchObject({ notPriced: 3, noAmount: 1 });
  });

  it("says the page's own On hold words once tapped", () => {
    const page = revenueView(month, "all").totals;
    expect(todayRevenueNote(monthTotalsOf(month))).toContain(onHoldText(page.onHold) ?? "");
  });

  it("is all zero for a month with no lines", () => {
    expect(monthTotalsOf({ month: "2026-12-01", lines: [] })).toEqual({
      month: "2026-12-01",
      potential: 0,
      achieved: 0,
      remaining: 0,
      onHold: 0,
      closedNotAchieved: 0,
      notPriced: 0,
      noAmount: 0,
    });
  });
});

describe("the Today line (one line, owner 22 Dec 2026)", () => {
  it("masks both amounts before the tap: no digit, no count, from the date alone", () => {
    expect(todayRevenueLine("2026-12-01", null)).toEqual({
      label: "December revenue",
      amounts: `${MASKED_AMOUNT} of ${MASKED_AMOUNT}`,
    });
    const line = todayRevenueLine("2026-11-20", null);
    expect(line.label).toBe("November revenue");
    expect(`${line.label} ${line.amounts}`).not.toMatch(/\d/);
  });

  it("shows the figures once tapped, named by their own month", () => {
    expect(todayRevenueLine("2026-11-20", totals())).toEqual({
      label: "November revenue",
      amounts: "₹45,000 of ₹1,20,000",
    });
    expect(todayRevenueLine("2026-12-01", totals()).label).toBe("November revenue");
  });

  it("says what needs a look, and nothing when nothing does", () => {
    expect(todayRevenueNote(totals())).toBeNull();
    expect(todayRevenueNote(totals({ notPriced: 1 }))).toBe("1 not priced");
    expect(todayRevenueNote(totals({ onHold: 12000, notPriced: 2, noAmount: 1 }))).toBe(
      "On hold ₹12,000 · 2 not priced · 1 with no amount",
    );
  });
});

describe("a client's money line (v4.16)", () => {
  it("says the same amounts as Today's line, masked while hidden", () => {
    expect(revenueAmounts(null)).toBe("₹ ••• of ₹ •••");
    expect(revenueAmounts(totals())).toBe("₹45,000 of ₹1,20,000");
    expect(todayRevenueLine("2026-11-20", totals()).amounts).toBe(revenueAmounts(totals()));
  });
});
