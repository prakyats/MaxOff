import { describe, expect, it } from "vitest";

import { onHoldText, revenueView, toRevenueMonth } from "../domain/revenue";
import {
  MASKED_AMOUNT,
  maskedTodayLine,
  monthTotalsOf,
  type MonthTotals,
  todayRevenueLine,
} from "../domain/today";

const totals = (over: Partial<MonthTotals> = {}): MonthTotals => ({
  month: "2026-11-01",
  potential: 120000,
  achieved: 45000,
  remaining: 75000,
  onHold: 0,
  notPriced: 0,
  noAmount: 0,
  ...over,
});

describe("todayRevenueLine: the Owner's line at the end of Today (R5)", () => {
  it("masks both amounts until tapped: the rupee sign and dots, never a digit", () => {
    const line = todayRevenueLine(totals(), { masked: true });
    expect(line).toBe(`November · ${MASKED_AMOUNT} achieved of ${MASKED_AMOUNT}`);
    expect(line).not.toMatch(/\d/);
  });

  it("shows the real figures once tapped", () => {
    expect(todayRevenueLine(totals(), { masked: false })).toBe(
      "November · ₹45,000 achieved of ₹1,20,000",
    );
  });

  it("adds what needs a look, each only above zero", () => {
    expect(todayRevenueLine(totals({ notPriced: 2 }), { masked: true })).toBe(
      "November · ₹ ••• achieved of ₹ ••• · 2 not priced",
    );
    expect(todayRevenueLine(totals({ notPriced: 2, noAmount: 1 }), { masked: false })).toBe(
      "November · ₹45,000 achieved of ₹1,20,000 · 2 not priced · 1 with no amount",
    );
    expect(todayRevenueLine(totals({ noAmount: 3 }), { masked: true })).toBe(
      "November · ₹ ••• achieved of ₹ ••• · 3 with no amount",
    );
  });

  it("names the month of the read, from any day of it", () => {
    expect(todayRevenueLine(totals({ month: "2027-01-15" }), { masked: true })).toMatch(
      /^January · /,
    );
  });
});

describe("todayRevenueLine: On hold (one truth, v3.1 spec)", () => {
  it("names the month's On hold after the two amounts, masked like them, left out at zero", () => {
    expect(todayRevenueLine(totals({ onHold: 12000, notPriced: 2 }), { masked: false })).toBe(
      "November · ₹45,000 achieved of ₹1,20,000 · On hold ₹12,000 · 2 not priced",
    );
    expect(todayRevenueLine(totals({ onHold: 12000 }), { masked: true })).toBe(
      `November · ${MASKED_AMOUNT} achieved of ${MASKED_AMOUNT} · On hold ${MASKED_AMOUNT}`,
    );
    expect(todayRevenueLine(totals({ onHold: 0 }), { masked: false })).not.toMatch(/On hold/);
  });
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
    expect(todayRevenueLine(monthTotalsOf(month), { masked: false })).toContain(
      onHoldText(page.onHold) ?? "",
    );
  });

  it("is all zero for a month with no lines", () => {
    expect(monthTotalsOf({ month: "2026-12-01", lines: [] })).toEqual({
      month: "2026-12-01",
      potential: 0,
      achieved: 0,
      remaining: 0,
      onHold: 0,
      notPriced: 0,
      noAmount: 0,
    });
  });
});

describe("maskedTodayLine: the line before the tap, from the date alone (v2.5 review)", () => {
  it("names the IST month and masks both amounts: no digit, no count", () => {
    expect(maskedTodayLine("2026-11-25")).toBe(
      `November · ${MASKED_AMOUNT} achieved of ${MASKED_AMOUNT}`,
    );
    expect(maskedTodayLine("2026-12-01")).toBe(
      `December · ${MASKED_AMOUNT} achieved of ${MASKED_AMOUNT}`,
    );
    expect(maskedTodayLine("2026-11-25")).not.toMatch(/\d/);
  });

  it("is the read's masked line without its counts", () => {
    expect(maskedTodayLine("2026-11-25")).toBe(
      todayRevenueLine(totals({ notPriced: 0, noAmount: 0 }), { masked: true }),
    );
  });
});
