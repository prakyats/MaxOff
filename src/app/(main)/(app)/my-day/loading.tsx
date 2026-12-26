import { can } from "@/core/permissions";
import { PageHeader } from "@/core/ui/composites/page-header";
import { TodayAttendanceStripSkeleton } from "@/modules/attendance";
import { todayIST } from "@/core/time";
import { ByRole } from "@/core/ui/shell/by-role";
import type { ShellRole } from "@/core/ui/shell/viewer";
import { ViewerFirstName } from "@/core/ui/shell/viewer-role";
import {
  dateLine,
  DashSectionHeadingSkeleton,
  DayColumns,
  PhoneDateLine,
  ThisWeekSkeleton,
} from "@/modules/dashboards";
import { TaskRowsSkeleton } from "@/modules/tasks";

/**
 * My Day as it renders (6.1), traced (ARCHITECTURE §14.1): the one-line attendance strip first
 * (`TodayAttendanceStripSkeleton`, ROADMAP 6.1), then the first exception section: its heading
 * and two `TaskRow`s (`TaskRowsSkeleton`) with their third line (who is with them, what to hand in),
 * the shape every section under the strip shares; the date line, and "This week" as the right column
 * from an 896 px content width (`DayColumns`, V5b major change 1).
 */
export default function Loading() {
  return <ByRole outline={MyDayOutline} />;
}

function MyDayOutline({ role }: { role: ShellRole }) {
  const strip = can(role, "attendance.self");
  const today = todayIST();
  return (
    <>
      <PageHeader
        title="My Day"
        description={
          // `dayContext`, its name from the shell.
          <>
            {dateLine(today)} · Hello, <ViewerFirstName />
          </>
        }
      />
      <PhoneDateLine line={dateLine(today)} />
      {strip ? <TodayAttendanceStripSkeleton /> : null}
      <DayColumns
        slot="loading-my-day"
        loading="Loading My Day"
        week={<ThisWeekSkeleton />}
        main={
          <>
            <section className="flex min-w-0 flex-col gap-2">
              <DashSectionHeadingSkeleton />
              <TaskRowsSkeleton rows={2} notes={2} label="Your tasks" />
            </section>
            <span className="sr-only">Loading My Day</span>
          </>
        }
      />
    </>
  );
}
