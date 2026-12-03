import { ChevronRightIcon } from "lucide-react";

import { formatRupees, formatRupeesShort } from "@/core/lib/rupees";
import { cn } from "@/core/lib/utils";
import { captureException } from "@/core/observability/capture";
import { GlanceBar } from "@/core/ui/composites/glance";
import { ViewLink } from "@/core/ui/composites/view-link";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { moneyGlance, type MonthTotalsRow, revenueHref, shortMonth } from "../domain/revenue";

import { REVENUE_CARD, REVENUE_SECTION } from "./revenue-layout";

const FILLS = {
  achieved: "bg-success",
  remaining: "bg-neutral/40",
  onHold: "held-stripes",
  notAchieved: "bg-danger",
} as const;

const ROW =
  "grid min-h-11 grid-cols-[minmax(0,4.5rem)_minmax(0,1fr)_auto_auto] items-center gap-3 px-4 py-2 text-sm";

/**
 * The six months up to the shown one (v3.6 "Reports at a glance" part 2, the owner-approved
 * sample): one row each, the month, the bar of Achieved, Remaining, On hold and Not achieved (the
 * card's own parts), and "₹3.2 L of ₹3.6 L". A row opens that month on this page: a view control
 * (`ViewLink`, it replaces the entry, §14.2 d). All categories, whatever the filter. Owner only,
 * from `revenue_months_summary`, streamed in its own boundary; a failed read hides the rows.
 */
export async function RevenueMonths({
  read,
  shown,
  thisMonth,
}: {
  read: Promise<MonthTotalsRow[]>;
  /** The month the page shows: its first day. */
  shown: string;
  thisMonth: string;
}) {
  let rows: MonthTotalsRow[];
  try {
    rows = await read;
  } catch (error) {
    captureException(error);
    return null;
  }
  return (
    <section
      aria-labelledby="revenue-months"
      className={REVENUE_SECTION}
      data-slot="revenue-months"
    >
      <h2 id="revenue-months" className="text-sm font-medium">
        Last six months
      </h2>
      <ul className={REVENUE_CARD}>
        {rows.map((row) => {
          const glance = moneyGlance(row.totals);
          const current = row.month.slice(0, 7) === shown.slice(0, 7);
          return (
            <li key={row.month} data-slot="revenue-month-row">
              <ViewLink
                href={revenueHref({ month: row.month, category: "all" }, thisMonth)}
                scroll={false}
                aria-current={current ? "page" : undefined}
                aria-label={`${shortMonth(row.month, shown)}: ${formatRupees(row.totals.achieved)} achieved of ${formatRupees(row.totals.potential)}`}
                className="active:bg-muted/60 focus-visible:ring-ring grid outline-none focus-visible:ring-2 focus-visible:ring-inset"
              >
                {/* ViewLink wraps its words in one span: the row's grid is this inner one. */}
                <span className={cn(ROW, current && "bg-muted/40 font-medium")}>
                  <span className="truncate">{shortMonth(row.month, shown)}</span>
                  <GlanceBar
                    slot="revenue-month-bar"
                    className="h-1.5"
                    parts={glance.parts.map((part) => ({ ...part, fill: FILLS[part.part] }))}
                  />
                  <span className="text-muted-foreground text-right whitespace-nowrap tabular-nums">
                    {formatRupeesShort(row.totals.achieved)} of{" "}
                    {formatRupeesShort(row.totals.potential)}
                  </span>
                  <ChevronRightIcon aria-hidden className="text-muted-foreground size-4" />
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
        <Skeleton className="h-3.5 w-28" />
      </span>
      <div className={REVENUE_CARD}>
        {/* Each row in its own box, as the list item's: the divider sits outside the row's 44 px. */}
        {[0, 1, 2, 3, 4, 5].map((row) => (
          <div key={row}>
            <div className={ROW}>
              <span className="flex h-5 items-center">
                <Skeleton className="h-3.5 w-8" />
              </span>
              <Skeleton className="h-1.5 w-full rounded-full" />
              <span className="flex h-5 items-center justify-end">
                <Skeleton className="h-3.5 w-20" />
              </span>
              <Skeleton className="size-4 rounded-sm" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
