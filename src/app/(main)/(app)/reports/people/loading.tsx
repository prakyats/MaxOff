import { todayIST } from "@/core/time";
import { PageHeader } from "@/core/ui/composites/page-header";
import { PendingNumbers } from "@/modules/reports/components/pending-numbers";
import { PendingPeriodControls } from "@/modules/reports/components/pending-period-controls";
import { OWNER_CUSTOM_MAX_DAYS, LateTasksSkeleton } from "@/modules/reports";

import { PEOPLE_DESCRIPTION } from "../copy";
import { PeopleSkeleton } from "./people-skeleton";

/**
 * Tasks by person, traced (ARCHITECTURE §14.1): the same header, the period switch (the period the
 * address asks for) and its pager row, the employees' block (its
 * heading with Sort, four rows of the row's shape, the subtotal line), then Late and overdue tasks (its
 * heading, three rows, the charts' line), or the same with every number when the address asks for it.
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
      <PendingNumbers lines={<Sections />} all={<Sections all />} />
    </>
  );
}

function Sections({ all = false }: { all?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-6" data-slot="loading-people-route-sections">
      <div className="flex min-w-0 flex-col gap-2">
        <PeopleSkeleton slot="loading-people-route" all={all} />
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <LateTasksSkeleton all={all} />
      </div>
    </div>
  );
}
