import { ArrowRightIcon } from "lucide-react";

import { getCurrentMember } from "@/core/auth/server";
import { can } from "@/core/permissions";
import { formatIST, istDayStart, todayIST } from "@/core/time";
import { PageHeader } from "@/core/ui/composites/page-header";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { TeamCardSkeleton } from "@/modules/attendance";
import {
  DeliverablesSitSkeleton,
  LoadThisWeekSkeleton,
  monthOf,
  MyClientsCardSkeleton,
  previousPeriod,
  TasksCardSkeleton,
  TaskTilesSkeleton,
  WorkCardSkeleton,
} from "@/modules/reports";
import { MoneyCardSkeleton } from "@/modules/revenue";

import { ADMIN_COLUMN_CLASS, ADMIN_GRID_CLASS, tasksVersusWords } from "./admin-layout";
import { ADMIN_REPORT_DESCRIPTION, REPORTS_DESCRIPTION } from "./copy";
import {
  LANDING_GRID_CLASS,
  MORE_REPORTS,
  MoreReportsHeading,
  REPORT_LINES_CLASS,
  REPORT_ROW_CLASS,
  REPORTS_LIST_CLASS,
  showsReport,
} from "./list-row";
import { PendingPeriodControls } from "@/modules/reports/components/pending-period-controls";

/**
 * Reports: the Owner's landing (v3.7): the four cards in the page's own grid (Work, Tasks, Team
 * and, with `finance.view`, Money), each its card's own skeleton, then "More reports" traced in the
 * page's row geometry (`list-row.tsx`): the label over the description's lines (its own words,
 * unseen, so it wraps as the page does) and the arrow. The Admin's Reports (v3.14), traced: the
 * period control and its pager row, then its four cards in their two columns. The `(app)`
 * layout already read the member for this request (`cache()`).
 */
export default async function Loading() {
  const member = await getCurrentMember();
  const owner = member !== null && can(member.role, "attendance.view_all");
  if (owner) {
    const today = todayIST();
    const month = formatIST(istDayStart(monthOf(today).from), "MMMM");
    return (
      <>
        <PageHeader title="Reports" description={REPORTS_DESCRIPTION} help={REPORTS_DESCRIPTION} />
        <div role="status" aria-busy="true" aria-label="Loading reports">
          <div data-slot="loading-reports-landing" className={LANDING_GRID_CLASS}>
            <WorkCardSkeleton month={month} />
            <TasksCardSkeleton />
            <TeamCardSkeleton />
            {can(member.role, "finance.view") ? <MoneyCardSkeleton month={month} /> : null}
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <MoreReportsHeading />
            <ul aria-hidden data-slot="loading-reports-list" className={REPORTS_LIST_CLASS}>
              {MORE_REPORTS.filter((report) => showsReport(member.role, report)).map((report) => (
                <li key={report.key} className={REPORT_ROW_CLASS}>
                  <span className={REPORT_LINES_CLASS}>
                    <span className="flex h-5 items-center">
                      <Skeleton className="h-3.5 w-24" />
                    </span>
                    {/* The description's own words, unseen, each line a bar: it wraps to exactly
                        the page's lines at every width and text size. */}
                    <span className="text-sm">
                      <span className="bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse">
                        {report.description}
                      </span>
                    </span>
                  </span>
                  <ArrowRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
                </li>
              ))}
            </ul>
          </div>
          <span className="sr-only">Loading reports</span>
        </div>
      </>
    );
  }
  // v3.14 the Admin's Reports (locked page 13), traced: the period control (this month, as the
  // page opens), then the two columns with each card's own skeleton. Neutral words only.
  const today = todayIST();
  const before = previousPeriod(monthOf(today));
  return (
    <>
      <PageHeader title="Reports" description={ADMIN_REPORT_DESCRIPTION} />
      <PendingPeriodControls today={today} fallback="month" />
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading your report"
        data-slot="loading-admin-reports"
        className={ADMIN_GRID_CLASS}
      >
        <div className={ADMIN_COLUMN_CLASS}>
          <MyClientsCardSkeleton periodName={formatIST(istDayStart(monthOf(today).from), "MMMM")} />
          <DeliverablesSitSkeleton />
        </div>
        <div className={ADMIN_COLUMN_CLASS}>
          <TaskTilesSkeleton versus={tasksVersusWords(monthOf(today), before, today)} />
          <LoadThisWeekSkeleton />
        </div>
        <span className="sr-only">Loading your report</span>
      </div>
    </>
  );
}
