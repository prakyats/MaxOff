import { ChevronRightIcon } from "lucide-react";
import type { Metadata } from "next";

import { checkThenRead } from "@/core/lib/start-early";
import { cn } from "@/core/lib/utils";
import { requirePermission } from "@/core/permissions/server";
import { addISTDays, formatIST, istDayStart, systemClock, todayIST } from "@/core/time";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { PageHeader } from "@/core/ui/composites/page-header";
import { historyMonth, monthLabel, monthOf, monthRange } from "@/modules/attendance";
import {
  eodCalendar,
  eodHref,
  eodListEntries,
  eodPaceAverage,
  eodPaceNeeded,
  firstEodDate,
  listClientBoard,
  listEodDays,
  monthOf as periodMonthOf,
  previousPeriod,
  sumBoard,
  workingDaysAfter,
} from "@/modules/reports";
import { getSettings, listHolidays } from "@/modules/settings";

import { LeavePager } from "../../leave/leave-nav";
import { END_OF_DAY_DESCRIPTION } from "./copy";
import { EodCalendar } from "./eod-calendar";
import { EodPace } from "./eod-pace";
import { EOD_COLUMNS_CLASS, EOD_LIST_CLASS, EOD_ROW_CLASS } from "./list-row";

export const metadata: Metadata = { title: "End of day" };

/** How far back the average may reach for 14 closed working days (with days off and holidays). */
const PACE_LOOKBACK_DAYS = 40;

/**
 * Reports → End of day (6.5; Kickoff 6 decision 17; WORKFLOWS §8a; v3.13 locked design page 9):
 * today (live, so far) and yesterday (live until the End-day cutoff, then saved) on top, the pace
 * card (deliverables done a day over the last 14 closed working days against what finishing this
 * month needs), and the month as a calendar, each day opening its report (a drill-down). The month
 * arrows move the calendar only and replace the entry (a view control, §14.2). `reports.all`.
 */
export default async function EndOfDayListPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const today = todayIST();
  const thisMonth = periodMonthOf(today);
  const lookback = addISTDays(today, -PACE_LOOKBACK_DAYS);
  const recentFrom = lookback < thisMonth.from ? lookback : thisMonth.from;
  const before = previousPeriod(thisMonth);
  const [, [params, settings, holidays, recent, first, board]] = await checkThenRead(
    requirePermission("reports.all"),
    Promise.all([
      searchParams,
      getSettings(),
      listHolidays(),
      listEodDays(recentFrom, today),
      firstEodDate(),
      listClientBoard(thisMonth.from, thisMonth.to, before.from, before.to),
    ]),
  );
  const current = monthOf(today);
  const { month, previous, next } = historyMonth(params.month, {
    first: first ? monthOf(first) : current,
    current,
  });
  const range = monthRange(month);
  // A past month is one more read of its own days; the current one is already in `recent`.
  const monthDays = range.first >= recentFrom ? recent : await listEodDays(range.first, range.last);
  const rules = {
    weeklyOffDays: settings.weeklyOffDays,
    holidays: holidays.map((holiday) => holiday.date),
  };

  const entries = eodListEntries({
    today,
    cutoff: settings.endDayCutoffTime,
    now: systemClock(),
    saved: recent.filter((day) => day.date >= addISTDays(today, -1)),
  }).slice(0, 2);
  const average = eodPaceAverage(recent, today);
  const totals = sumBoard(board);
  const notDone = Math.max(0, totals.planned - totals.done - totals.held);
  const daysLeft = workingDaysAfter(today, thisMonth.to, rules);
  const calendar = eodCalendar({
    from: range.first,
    to: range.last,
    today,
    saved: monthDays,
    rules,
  });
  const href = (m: string) =>
    m === current ? "/reports/end-of-day" : `/reports/end-of-day?month=${m}`;

  return (
    <>
      <PageHeader
        back={{ href: "/reports", label: "Reports" }}
        title="End of day"
        description={END_OF_DAY_DESCRIPTION}
        help={END_OF_DAY_DESCRIPTION}
      />
      <div className={EOD_COLUMNS_CLASS}>
        <div className="flex min-w-0 flex-col gap-4">
          <ul data-slot="eod-list" className={EOD_LIST_CLASS}>
            {entries.map((entry) => (
              <li key={entry.date}>
                <DrillLink
                  href={eodHref(entry.date)}
                  data-slot="eod-list-row"
                  data-state={entry.state}
                  data-date={entry.date}
                  className={cn(
                    EOD_ROW_CLASS,
                    "active:bg-muted/60 focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset",
                  )}
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm font-medium">{entry.heading}</span>
                    <span className="text-muted-foreground text-sm">{entry.detail}</span>
                  </span>
                  <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
                </DrillLink>
              </li>
            ))}
          </ul>
          <EodPace
            average={average}
            notDone={notDone}
            daysLeft={daysLeft}
            needed={eodPaceNeeded(notDone, daysLeft)}
            month={formatIST(istDayStart(thisMonth.from), "MMMM")}
          />
        </div>
        <section aria-label="The month's reports" className="min-w-0">
          <LeavePager
            label={monthLabel(month)}
            previous={previous ? href(previous) : null}
            next={next ? href(next) : null}
            previousLabel="Previous month"
            nextLabel="Next month"
          />
          <EodCalendar blanks={calendar.blanks} cells={calendar.cells} />
        </section>
      </div>
    </>
  );
}
