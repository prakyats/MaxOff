import { formatRupees } from "@/core/lib/rupees";
import { formatIST, istDayStart } from "@/core/time";

import { type RevenueMonth, totalsOf } from "./revenue";

/**
 * The Owner's **Today line** (v2.5 "Revenue every day", kickoff 9 R5): this IST month's Achieved
 * of its Potential at the end of Today's main column, its amounts **masked** ("₹ •••") until the
 * Owner taps it. The masked line is drawn from the month alone (no read: owner answer, v2.5
 * review, "Today's figures load on tap"); the tap reads the month, with what needs a look. Pure,
 * and **Owner only**: the read refuses anyone without `finance.view` (invariant 2).
 *
 * **One truth** (v3.1 spec, "v2.5: Today's money line matches Revenue's On hold"): the figures are
 * the Revenue page's own, the same read (`revenue_month_read`, this month) summed by the same
 * `totalsOf`, so the line's Achieved, Potential and On hold always equal the page's.
 */

/** The month's figures for the line, in the app's own names. */
export type MonthTotals = {
  /** The month's first day (IST). */
  month: string;
  potential: number;
  achieved: number;
  remaining: number;
  /** The part of Remaining whose project is on hold: the Revenue page's "On hold". */
  onHold: number;
  /** Deliverables added on top of a priced cycle and still without a price. */
  notPriced: number;
  /** Cycles and one-time projects of the month without an amount. */
  noAmount: number;
};

/** How a masked amount reads: the rupee sign and three dots, never a digit. */
export const MASKED_AMOUNT = "₹ •••";

/**
 * The line's figures from the Revenue page's own read of this month: the page's totals over every
 * line (the "All" view), the deliverables not priced yet, and the lines with no amount set.
 */
export function monthTotalsOf(read: Pick<RevenueMonth, "month" | "lines">): MonthTotals {
  const totals = totalsOf(read.lines);
  return {
    month: read.month,
    potential: totals.potential,
    achieved: totals.achieved,
    remaining: totals.remaining,
    onHold: totals.onHold,
    notPriced: read.lines.reduce(
      (sum, line) => sum + (line.kind === "cycle" ? line.notPricedCount : 0),
      0,
    ),
    noAmount: read.lines.filter((line) => line.amount === null).length,
  };
}

/** "November": the month of an IST date (its first day or any other). */
function monthWord(date: string): string {
  return formatIST(istDayStart(`${date.slice(0, 7)}-01`), "MMMM");
}

/**
 * The line before the tap: "November · ₹ ••• achieved of ₹ •••", from today's IST date alone. No
 * figure and no count: nothing of the money is read until the Owner asks for it.
 */
export function maskedTodayLine(today: string): string {
  return `${monthWord(today)} · ${MASKED_AMOUNT} achieved of ${MASKED_AMOUNT}`;
}

/**
 * "November · ₹45,000 achieved of ₹1,20,000 · On hold ₹12,000 · 2 not priced · 1 with no amount"
 * once tapped (or the same masked). On hold and the counts are left out at zero.
 */
export function todayRevenueLine(totals: MonthTotals, { masked }: { masked: boolean }): string {
  const money = (value: number) => (masked ? MASKED_AMOUNT : formatRupees(value));
  const month = monthWord(totals.month);
  return [
    `${month} · ${money(totals.achieved)} achieved of ${money(totals.potential)}`,
    totals.onHold > 0 ? `On hold ${money(totals.onHold)}` : null,
    totals.notPriced > 0 ? `${totals.notPriced} not priced` : null,
    totals.noAmount > 0 ? `${totals.noAmount} with no amount` : null,
  ]
    .filter((part): part is string => part !== null)
    .join(" · ");
}
