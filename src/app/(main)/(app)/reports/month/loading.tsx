import { PageHeader } from "@/core/ui/composites/page-header";
import { ghostText } from "@/core/lib/ghost-text";
import { cn } from "@/core/lib/utils";
import { buttonVariants } from "@/core/ui/primitives/button-variants";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { TeamMonthGlanceSkeleton, TeamMonthListSkeleton } from "@/modules/attendance";
import { DayStripLegend } from "@/core/ui/composites/day-strip";

import { PAY_CARD, PAY_HEAD, PAY_LIST, PAY_MORE, PAY_ROW, PAY_WHO } from "@/modules/expenses";

import { MONTH_DESCRIPTION } from "../copy";
import { MONTH_EXPENSES, MONTH_GRID, MONTH_PEOPLE, MONTH_TEAM } from "./month-layout";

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
        className="mb-3 flex min-h-11 items-center justify-between gap-2 md:justify-start md:gap-1"
      >
        <Skeleton className="size-11 rounded-md md:size-(--button-h)" />
        <Skeleton className="h-4 w-28" />
        <Skeleton className="size-11 rounded-md md:size-(--button-h)" />
      </div>
      {/* The page's grid: Team, then (a laptop) Expenses beside it; a phone puts Expenses last. */}
      <div className={MONTH_GRID}>
        <div className={MONTH_TEAM}>
          {/* v3.6: the team's month at a glance (its header, the ring, its counts and the bar);
              v3.12 its four boxes and the waiting row. */}
          <TeamMonthGlanceSkeleton />
        </div>
        <div className={MONTH_EXPENSES}>
          {/* v3.12: Expenses to pay (the page is the Owner's alone): the total, then the four drawn rows and the "+ n more" line. */}
          <div aria-hidden className={PAY_CARD} data-slot="loading-month-expenses">
            <div className={PAY_HEAD}>
              <span className="flex min-w-0 flex-col">
                <span className="text-xs">
                  <span className="bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse">
                    {ghostText("Expenses to pay")}
                  </span>
                </span>
                <span className="text-xl leading-tight font-semibold">
                  <span className="bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse">
                    {ghostText("0,000")}
                  </span>
                </span>
              </span>
              <span className="text-right text-xs">
                <span className="bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse">
                  {ghostText("4 claims · 2 earlier")}
                </span>
              </span>
            </div>
            {/* Four rows' room and no more on a laptop: at 1024 px the unseen words wrap the button. */}
            <div className={cn(PAY_LIST, "lg:max-h-[calc(16rem+3px)] lg:overflow-hidden")}>
              {/* Each row's words drawn unseen, so it grows and wraps as a real row does. */}
              {[0, 1, 2, 3].map((row) => (
                <div key={row} className={PAY_ROW}>
                  <span className={PAY_WHO}>
                    <Skeleton className="soft:size-8.5 size-7 shrink-0 rounded-full" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="bg-muted block w-fit max-w-full truncate rounded-md font-medium text-transparent select-none motion-safe:animate-pulse">
                        {ghostText("Someone Name")}
                      </span>
                      <span className="bg-muted block w-fit max-w-full truncate rounded-md text-xs text-transparent select-none motion-safe:animate-pulse">
                        {ghostText("0,000 · 2 claims")}
                      </span>
                    </span>
                  </span>
                  {/* The real button's own size, its word unseen. */}
                  <span
                    className={cn(
                      buttonVariants({ variant: "secondary" }),
                      "bg-muted border-transparent text-transparent motion-safe:animate-pulse",
                    )}
                  >
                    {ghostText("Mark paid")}
                  </span>
                </div>
              ))}
            </div>
            {/* "+ n more", or its spacer: the same height either way. */}
            <div className={PAY_MORE}>
              <span className="font-medium">
                <span className="bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse">
                  {ghostText("+ 3 more")}
                </span>
              </span>
            </div>
          </div>
        </div>
        {/* By person: the heading, the laptop header, five rows and the strips' key. */}
        <div className={MONTH_PEOPLE}>
          <TeamMonthListSkeleton legend={<DayStripLegend slot="loading-day-strip-key" />} />
        </div>
        <span className="sr-only">Loading the team&apos;s month</span>
      </div>
    </>
  );
}
