import { ArrowRightIcon } from "lucide-react";

import { getCurrentMember } from "@/core/auth/server";
import { can } from "@/core/permissions";
import { formatIST, istDayStart, todayIST } from "@/core/time";
import { PageHeader } from "@/core/ui/composites/page-header";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { TeamCardSkeleton } from "@/modules/attendance";
import {
  KpiCardSkeleton,
  daysLeftIn,
  monthOf,
  TasksCardSkeleton,
  WorkCardSkeleton,
} from "@/modules/reports";
import { MoneyCardSkeleton } from "@/modules/revenue";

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
 * unseen, so it wraps as the page does) and the arrow. An Admin's work report (6.3), traced: the
 * period control and its pager row, the four KPI cards, and the load list's heading. The `(app)`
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
            <WorkCardSkeleton month={month} daysLeft={daysLeftIn(monthOf(today), today)} />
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
  return (
    <>
      <PageHeader title="Reports" description={ADMIN_REPORT_DESCRIPTION} />
      <PendingPeriodControls today={todayIST()} />
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading your report"
        data-slot="loading-work-report"
        className="flex min-w-0 flex-col gap-6"
      >
        <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
          {[0, 1, 2, 3].map((card) => (
            <KpiCardSkeleton key={card} />
          ))}
        </div>
        {/* The item KPIs (7.4): the heading and the first two cards. */}
        <div className="flex flex-col gap-2">
          <div className="flex h-5 items-center">
            <Skeleton className="h-4 w-24" />
          </div>
          <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
            {[0, 1].map((card) => (
              <KpiCardSkeleton key={card} />
            ))}
          </div>
        </div>
        <div className="flex h-5 items-center">
          <Skeleton className="h-4 w-44" />
        </div>
        <span className="sr-only">Loading your report</span>
      </div>
    </>
  );
}
