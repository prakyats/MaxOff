import { PageHeader } from "@/core/ui/composites/page-header";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { TeamMonthGlanceSkeleton, TeamMonthListSkeleton } from "@/modules/attendance";
import { DayStripLegend } from "@/core/ui/composites/day-strip";

import { MONTH_DESCRIPTION } from "../copy";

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
        {/* v3.6: the team's month at a glance (its header, the ring, its counts and the bar). */}
        <TeamMonthGlanceSkeleton />
        {/* By person: the heading, the laptop header, five rows and the strips' key. */}
        <TeamMonthListSkeleton legend={<DayStripLegend slot="loading-day-strip-key" />} />
        <span className="sr-only">Loading the team&apos;s month</span>
      </div>
    </>
  );
}
