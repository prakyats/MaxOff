import { getCurrentMember } from "@/core/auth/server";
import { can } from "@/core/permissions";
import { DayCalendarSkeleton } from "@/core/ui/composites/day-calendar";
import { PersonMonthGlanceSkeleton } from "@/modules/attendance";

import { PERSON_MONTH_GRID } from "./month-layout";
import { Skeleton } from "@/core/ui/primitives/skeleton";

/**
 * A person's month (3b.4; v3.12 the locked design) under the layout's header and tabs: the month
 * switcher row, the month card (ring and counts, the calendar, three boxes), then for the Owner
 * "Approved, not paid" with its total and two claim rows, and the link to their tasks, in the
 * page's grid.
 */
export default async function Loading() {
  const member = await getCurrentMember();
  const seesExpenses = member !== null && can(member.role, "expenses.decide");
  return (
    <>
      <div
        data-slot="loading-leave-pager"
        aria-hidden
        className="mb-3 flex min-h-11 items-center justify-between gap-2 md:justify-start md:gap-1"
      >
        <Skeleton className="size-11 rounded-md md:size-8" />
        <Skeleton className="h-4 w-28" />
        <Skeleton className="size-11 rounded-md md:size-8" />
      </div>
      <div className={PERSON_MONTH_GRID}>
        <PersonMonthGlanceSkeleton calendar={<DayCalendarSkeleton />} />
        <div aria-hidden className="flex min-w-0 flex-col gap-4">
          {seesExpenses ? (
            <div className="flex flex-col gap-3">
              <div className="flex min-h-11 items-center justify-between gap-3">
                <span className="flex flex-col gap-1">
                  <Skeleton className="h-3 w-28" />
                  <Skeleton className="h-6 w-32" />
                </span>
                <Skeleton className="h-11 w-24 rounded-lg md:h-9" />
              </div>
              <div className="border-border bg-card divide-border divide-y rounded-lg border">
                {[0, 1].map((i) => (
                  <div key={i} className="flex min-h-16 items-start gap-3 px-4 py-3">
                    <span className="flex flex-1 flex-col gap-1.5">
                      <Skeleton className="h-4 w-2/5" />
                      <Skeleton className="h-3.5 w-3/5" />
                    </span>
                    <span className="flex flex-col items-end gap-1.5">
                      <Skeleton className="h-4 w-16" />
                      <Skeleton className="h-3.5 w-28" />
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
          <div className="border-border bg-card flex min-h-16 items-center gap-3 rounded-lg border px-4 py-2">
            <span className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3 w-48 max-w-full" />
            </span>
            <Skeleton className="h-3 w-24" />
          </div>
        </div>
      </div>
      <span className="sr-only">Loading their month</span>
    </>
  );
}
