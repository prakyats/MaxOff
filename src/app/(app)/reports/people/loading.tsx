import { todayIST } from "@/core/time";
import { PageHeader } from "@/core/ui/composites/page-header";
import { PendingPeriodControls } from "@/modules/reports/components/pending-period-controls";
import {
  OWNER_CUSTOM_MAX_DAYS,
  DelayReportSkeleton,
  PeopleSortControl,
  ReportHeading,
} from "@/modules/reports";

import { PEOPLE_DESCRIPTION } from "../copy";
import { PeopleSkeleton } from "./people-skeleton";

/**
 * Tasks by person, traced (ARCHITECTURE §14.1): the same header, the period switch (the period the
 * address asks for) and its pager row, the Sort row (nothing chosen yet), the employees' block (its
 * heading, four rows of the row's shape, the subtotal line), then the delays' heading and its three
 * pattern cards.
 */
export default function Loading() {
  return (
    <>
      <PageHeader
        back={{ href: "/reports", label: "Reports" }}
        title="Tasks by person"
        description={PEOPLE_DESCRIPTION}
        help={PEOPLE_DESCRIPTION}
      />
      <PendingPeriodControls
        today={todayIST()}
        base="/reports/people"
        maxDays={OWNER_CUSTOM_MAX_DAYS}
        fallback="month"
      />
      <div className="flex min-w-0 flex-col gap-6" data-slot="loading-people-route-sections">
        <div className="flex min-w-0 flex-col gap-2">
          <PeopleSortControl period={null} sort={null} />
          <PeopleSkeleton slot="loading-people-route" />
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <ReportHeading id="loading-delays-title">Late and overdue tasks</ReportHeading>
          <DelayReportSkeleton />
        </div>
      </div>
    </>
  );
}
