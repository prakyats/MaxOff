import { ChevronRightIcon } from "lucide-react";

import { cn } from "@/core/lib/utils";
import { istWeekday, todayIST } from "@/core/time";
import { PageHeader } from "@/core/ui/composites/page-header";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { END_OF_DAY_DESCRIPTION } from "./copy";
import { EodCalendarLegend, EOD_WEEKDAYS } from "./eod-key";
import {
  EOD_CALENDAR_CLASS,
  EOD_CELL_BARS_CLASS,
  EOD_CELL_CLASS,
  EOD_COLUMNS_CLASS,
  EOD_LIST_CLASS,
  EOD_PACE_BARS_CLASS,
  EOD_PACE_CLASS,
  EOD_ROW_CLASS,
  EOD_WEEKDAY_CLASS,
} from "./list-row";

/**
 * Reports → End of day, traced (§14.1) in the page's own geometry (`list-row.ts`): the header with
 * its back; on the left the Today and Yesterday rows and the pace card (its title, the figure, the
 * 14 bars and the note); on the right the month arrows and the calendar of this month, Monday
 * first, a cell a day with its bars' box, then the key.
 */
export default function Loading() {
  const today = todayIST();
  const first = `${today.slice(0, 7)}-01`;
  const blanks = (istWeekday(first) + 6) % 7;
  const next = new Date(`${first}T00:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  next.setUTCDate(0);
  const days = next.getUTCDate();
  return (
    <>
      <PageHeader
        back={{ href: "/reports", label: "Reports" }}
        title="End of day"
        description={END_OF_DAY_DESCRIPTION}
        help={END_OF_DAY_DESCRIPTION}
      />
      <div role="status" aria-busy="true" aria-label="Loading the reports">
        <div aria-hidden className={EOD_COLUMNS_CLASS}>
          <div className="flex min-w-0 flex-col gap-4">
            <ul data-slot="loading-eod-list" className={EOD_LIST_CLASS}>
              {[0, 1].map((row) => (
                <li key={row} className={EOD_ROW_CLASS}>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex h-5 items-center">
                      <Skeleton className="h-3.5 w-40 max-w-full" />
                    </span>
                    <span className="flex h-5 items-center">
                      <Skeleton className="h-3 w-28 max-w-full" />
                    </span>
                  </span>
                  <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" />
                </li>
              ))}
            </ul>
            <div data-slot="loading-eod-pace" className={EOD_PACE_CLASS}>
              <div className="flex h-4 items-center">
                <Skeleton className="h-3 w-64 max-w-full" />
              </div>
              <div className="mt-1 flex h-8 items-center">
                <Skeleton className="h-6 w-56 max-w-full" />
              </div>
              <div className={EOD_PACE_BARS_CLASS}>
                {Array.from({ length: 14 }, (_, i) => (
                  <Skeleton key={i} className="h-1/2 flex-1 rounded-t-sm rounded-b-none" />
                ))}
              </div>
              <div className="mt-2 flex h-4 items-center">
                <Skeleton className="h-3 w-72 max-w-full" />
              </div>
            </div>
          </div>
          <div className="min-w-0">
            <div
              data-slot="loading-leave-pager"
              className="mb-3 flex min-h-11 items-center justify-between gap-2"
            >
              <Skeleton className="size-11 rounded-md md:size-8" />
              <Skeleton className="h-4 w-28" />
              <Skeleton className="size-11 rounded-md md:size-8" />
            </div>
            <div data-slot="loading-eod-calendar" className={EOD_CALENDAR_CLASS}>
              {EOD_WEEKDAYS.map((name) => (
                <span key={name} className={EOD_WEEKDAY_CLASS}>
                  {name}
                </span>
              ))}
              {Array.from({ length: blanks }, (_, i) => (
                <span key={`blank-${i}`} />
              ))}
              {Array.from({ length: days }, (_, i) => (
                <span key={i} className={cn(EOD_CELL_CLASS, "border-border")}>
                  <span className="flex h-4 items-center">
                    <Skeleton className="h-3 w-4" />
                  </span>
                  <span className={EOD_CELL_BARS_CLASS} />
                </span>
              ))}
            </div>
            <EodCalendarLegend slot="loading-eod-calendar-key" />
          </div>
        </div>
        <span className="sr-only">Loading the reports</span>
      </div>
    </>
  );
}
