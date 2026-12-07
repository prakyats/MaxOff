import { PageHeader } from "@/core/ui/composites/page-header";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { TeamMonthGlanceSkeleton, TeamMonthListSkeleton } from "@/modules/attendance";
import { DayStripLegend } from "@/core/ui/composites/day-strip";

import { PAY_CARD, PAY_HEAD, PAY_ROW } from "@/modules/expenses";

import { MONTH_DESCRIPTION } from "../copy";
import { MONTH_TOP } from "./month-layout";

/**
 * The team's month (3b.4): the header with its back, the month switcher row, the team's month at a
 * glance (v3.6), then By person traced as `TeamMonthList` draws it (the locked design with the
 * owner's declutter, 3 Dec 2026): avatar and name, the worked figure, the strip, the laptop columns.
 */
export default function Loading() {
  return (
    <>
      <PageHeader
        back={{ href: "/reports", label: "Reports" }}
        title="Month"
        description={MONTH_DESCRIPTION}
        help={MONTH_DESCRIPTION}
      />
      <div
        data-slot="loading-leave-pager"
        aria-hidden
        className="mb-3 flex min-h-11 items-center justify-between gap-2"
      >
        <Skeleton className="size-11 rounded-md md:size-8" />
        <Skeleton className="h-4 w-28" />
        <Skeleton className="size-11 rounded-md md:size-8" />
      </div>
      <div className="flex flex-col gap-4">
        <div className={MONTH_TOP}>
          {/* v3.6: the team's month at a glance (its header, the ring, its counts and the bar);
              v3.12 its four boxes and the waiting row. */}
          <TeamMonthGlanceSkeleton />
          {/* v3.12: Expenses to pay (the page is the Owner's alone): the total, then two people. */}
          <div aria-hidden className={PAY_CARD} data-slot="loading-month-expenses">
            <div className={PAY_HEAD}>
              <span className="flex flex-col gap-1">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-6 w-28" />
              </span>
              <Skeleton className="h-3 w-32" />
            </div>
            {[0, 1].map((row) => (
              <div key={row} className={PAY_ROW}>
                <Skeleton className="size-7 shrink-0 rounded-full" />
                <span className="flex flex-1 flex-col gap-1.5">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-3 w-32" />
                </span>
                <Skeleton className="h-11 w-24 shrink-0 rounded-lg md:h-9" />
              </div>
            ))}
          </div>
        </div>
        {/* By person: the heading, the laptop header, five rows and the strips' key. */}
        <TeamMonthListSkeleton legend={<DayStripLegend slot="loading-day-strip-key" />} />
        <span className="sr-only">Loading the team&apos;s month</span>
      </div>
    </>
  );
}
