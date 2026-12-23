import { ghostText } from "@/core/lib/ghost-text";
import { formatRupees } from "@/core/lib/rupees";
import { cn } from "@/core/lib/utils";
import { captureException } from "@/core/observability/capture";
import { formatIST, istDayStart } from "@/core/time";
import { Badge } from "@/core/ui/primitives/badge";
import { ViewLink } from "@/core/ui/composites/view-link";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import type { MonthCloseStates } from "../domain/month-close";
import { monthRowState, savedMonthRows } from "../domain/month-close-view";
import {
  foldEmptyMonths,
  lakhs,
  type MonthTotalsRow,
  noRevenueWords,
  revenueHref,
} from "../domain/revenue";

import { REVENUE_CARD, REVENUE_SECTION } from "./revenue-layout";

/** Each row: the month and its state, the figures, then a bar the width of the whole list's scale. */
const ROW =
  "grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-2.5 text-sm";

/** "December 2026". */
function monthWords(month: string): string {
  return formatIST(istDayStart(`${month.slice(0, 7)}-01`), "MMMM yyyy");
}

/**
 * The last six months (v3.6; the locked Reports design, 3 Dec 2026), newest first, under By client:
 * the month with its state ("So far" for this one; v3.5: "Closed 4 Nov · v2", or "Not closed" in
 * amber for an ended month from the first priced month on, `month_close_states`), "₹4.1 L of
 * ₹7.6 L", and a bar on one scale for all six (the largest Potential): Achieved filled, Potential
 * marked. A row opens that month on this page: a view control (`ViewLink`, it replaces the entry,
 * §14.2 d). All categories, whatever the filter. Owner only, from `revenue_months_summary`,
 * streamed in its own boundary; a failed read hides the rows, a failed close-state read only the
 * close words. A closed month says its saved figures (22 Dec 2026), as the page it opens does.
 */
export async function RevenueMonths({
  read,
  states,
  shown,
  thisMonth,
}: {
  read: Promise<MonthTotalsRow[]>;
  /** The six months' close states (v3.5), read beside the rows. */
  states: Promise<MonthCloseStates>;
  /** The month the page shows: its first day. */
  shown: string;
  thisMonth: string;
}) {
  const closeStates = states.catch((error: unknown) => {
    captureException(error);
    return null;
  });
  let live: MonthTotalsRow[];
  try {
    live = await read;
  } catch (error) {
    captureException(error);
    return null;
  }
  const close = await closeStates;
  const rows = savedMonthRows(live, close);
  const newest = [...rows].reverse();
  const scale = Math.max(
    1,
    ...rows.map((row) => Math.max(row.totals.potential, row.totals.achieved)),
  );
  const width = (amount: number) => `${Math.min(100, (Math.max(0, amount) / scale) * 100)}%`;
  return (
    <section
      aria-labelledby="revenue-months"
      className={REVENUE_SECTION}
      data-slot="revenue-months"
    >
      <h2 id="revenue-months" className="flex flex-wrap items-baseline gap-x-2 text-sm font-medium">
        Last 6 months
        <span className="text-muted-foreground text-xs font-normal">opens the month</span>
      </h2>
      {/* v3.15 V1 (owner, 10 Dec 2026): what the bar and its mark mean, in plain words. */}
      <p className="text-muted-foreground -mt-1 text-xs" data-slot="revenue-months-key">
        Filled: earned · Mark: could have earned
      </p>
      <ul className={REVENUE_CARD}>
        {foldEmptyMonths(newest, shown).map((entry) => {
          // v3.15 V1: months in a row with nothing priced and nothing achieved, as one line.
          if (entry.kind === "none") {
            return (
              <li
                key={`none-${entry.from}`}
                data-slot="revenue-months-none"
                className="text-muted-foreground flex min-h-11 items-center px-4 py-2.5 text-sm"
              >
                {noRevenueWords(entry.from, entry.to)}
              </li>
            );
          }
          const row = entry.row;
          const current = row.month.slice(0, 7) === shown.slice(0, 7);
          const name = monthWords(row.month);
          const state = monthRowState(row.month, thisMonth, close);
          return (
            <li key={row.month} data-slot="revenue-month-row">
              <ViewLink
                href={revenueHref({ month: row.month, category: "all" }, thisMonth)}
                scroll={false}
                aria-current={current ? "page" : undefined}
                aria-label={`${name}${state ? `, ${state.text}` : ""}: ${formatRupees(row.totals.achieved)} achieved of ${formatRupees(row.totals.potential)}`}
                className="active:bg-muted/60 focus-visible:ring-ring grid outline-none focus-visible:ring-2 focus-visible:ring-inset"
              >
                {/* ViewLink wraps its words in one span: the row's grid is this inner one. */}
                <span className={cn(ROW, current && "bg-muted/40")}>
                  {/* The drawn row (`.hb .nm small`): the month, then its close state on a line under it. */}
                  <span className="flex min-w-0 flex-col items-start gap-0.5">
                    <span className={cn("max-w-full truncate", current && "font-medium")}>
                      {name}
                    </span>
                    {state ? (
                      <Badge
                        data-slot="revenue-month-state"
                        data-state={state.key}
                        className={
                          state.tone === "attention"
                            ? "bg-attention-soft text-attention"
                            : undefined
                        }
                      >
                        {state.text}
                      </Badge>
                    ) : (
                      // Every drawn row has its chip line: kept, unseen, so all rows are one height.
                      <Badge aria-hidden className="invisible">
                        {ghostText("So far")}
                      </Badge>
                    )}
                  </span>
                  <span className="text-right whitespace-nowrap tabular-nums">
                    {lakhs(row.totals.achieved)}{" "}
                    <span className="text-muted-foreground text-xs">
                      of {lakhs(row.totals.potential)}
                    </span>
                  </span>
                  <span
                    aria-hidden
                    data-slot="revenue-month-bar"
                    className="bg-neutral-soft relative col-span-2 block h-1.5 rounded-full"
                  >
                    <span
                      className="bg-success absolute inset-y-0 left-0 rounded-full"
                      style={{ width: width(row.totals.achieved) }}
                    />
                    <span
                      className="bg-foreground absolute -top-1 h-3.5 w-0.5 rounded-sm"
                      style={{ left: `calc(${width(row.totals.potential)} - 1px)` }}
                    />
                  </span>
                </span>
              </ViewLink>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The six rows while they read, in the rows' own boxes; no word and no figure. */
export function RevenueMonthsSkeleton() {
  return (
    <div aria-hidden className={REVENUE_SECTION} data-slot="loading-revenue-months">
      <span className="flex h-5 items-center">
        <Skeleton className="h-3.5 w-40" />
      </span>
      {/* v3.15 V1: the key's line, its words unseen. */}
      <p className="-mt-1 text-xs">
        <span className="bg-muted rounded-md text-transparent select-none motion-safe:animate-pulse">
          {ghostText("Filled: earned · Mark: could have earned")}
        </span>
      </p>
      <div className={REVENUE_CARD}>
        {/* Each row in its own box, as the list item's: the divider sits outside the row. */}
        {[0, 1, 2, 3, 4, 5].map((row) => (
          <div key={row}>
            <div className={ROW}>
              <span className="flex min-w-0 flex-col items-start gap-0.5">
                <span className="flex h-5 items-center">
                  <Skeleton className="h-3.5 w-28" />
                </span>
                {/* The state chip's own box, its word unseen. */}
                <Badge className="bg-muted text-transparent motion-safe:animate-pulse">
                  {ghostText("Not closed")}
                </Badge>
              </span>
              <span className="flex h-5 items-center justify-end">
                <Skeleton className="h-3.5 w-24" />
              </span>
              <Skeleton className="col-span-2 h-1.5 w-full rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
