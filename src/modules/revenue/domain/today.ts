import { formatRupees } from "@/core/lib/rupees";
import { formatIST, istDayStart } from "@/core/time";

import { type RevenueMonth, totalsOf } from "./revenue";

/**
 * The Owner's **Today line** (v2.5 "Revenue every day", kickoff 9 R5): this IST month's Achieved
 * of its Potential on Today, its amounts **masked** ("₹ •••") until the Owner taps Show. The masked line is drawn from the month alone (no read: owner answer, v2.5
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
  /** v3.7: work with a value that was closed, not achieved (the money bar's red part). */
  closedNotAchieved: number;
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
    closedNotAchieved: totals.closedNotAchieved,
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
 * The Today line's two ends (owner 22 Dec 2026, one line): "December revenue" and "₹ ••• of ₹ •••"
 * before the tap (from today's IST date alone, no figure read), "₹45,000 of ₹1,20,000" once shown.
 */
export function todayRevenueLine(
  today: string,
  totals: MonthTotals | null,
): { label: string; amounts: string } {
  return {
    label: `${monthWord(totals?.month ?? today)} revenue`,
    amounts: revenueAmounts(totals),
  };
}

/** "₹45,000 of ₹1,20,000", or "₹ ••• of ₹ •••" while hidden: Today's line and a client's. */
export function revenueAmounts(totals: MonthTotals | null): string {
  return totals
    ? `${formatRupees(totals.achieved)} of ${formatRupees(totals.potential)}`
    : `${MASKED_AMOUNT} of ${MASKED_AMOUNT}`;
}

/**
 * What needs a look once the figures are shown, each only above zero ("On hold ₹12,000 · 2 not
 * priced · 1 with no amount"); null when nothing does.
 */
export function todayRevenueNote(totals: MonthTotals): string | null {
  const parts = [
    totals.onHold > 0 ? `On hold ${formatRupees(totals.onHold)}` : null,
    totals.notPriced > 0 ? `${totals.notPriced} not priced` : null,
    totals.noAmount > 0 ? `${totals.noAmount} with no amount` : null,
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(" · ") : null;
}
