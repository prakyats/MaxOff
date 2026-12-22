import { getCurrentMember } from "@/core/auth/server";
import { can } from "@/core/permissions";
import { ApprovalRowsSkeleton } from "@/core/ui/composites/approval-group-skeleton";
import { PageHeader } from "@/core/ui/composites/page-header";
import { TodayAttendanceRowSkeleton, TodayAttendanceStripSkeleton } from "@/modules/attendance";
import { todayIST } from "@/core/time";
import {
  dateLine,
  DashSectionHeadingSkeleton,
  DayColumns,
  dayContext,
  PhoneDateLine,
  RowList,
  ThisWeekSkeleton,
} from "@/modules/dashboards";
import { TodayRevenueLineSkeleton } from "@/modules/revenue";
import { TaskRowsSkeleton } from "@/modules/tasks";

import { ClientWorkRowsSkeleton } from "./client-work-skeleton";
import { TeamTodayPlace, TeamTodaySkeleton } from "./team-today";

/**
 * Today as it renders (6.2, 6.3), traced per role (ARCHITECTURE §14.1; the calm rows since the
 * owner's 22 Dec 2026). **The Owner's:** "Needs you", its heading and two approval rows (the photo,
 * the name and its one fact, the one outlined button), then the attendance line and the month's
 * revenue line in one card (the revenue's own words: they hold no figure). Attention, shown only
 * when something is there, comes in between once the data arrives. **An Admin's:** the one-line
 * attendance strip, "Needs you" with two `TaskRow`s (led by the primary owner's photo), then Client
 * work (7.3) with two items. A Crew member who types the address is taken to My Day, whose shape this
 * is too (the strip and a section). **Two columns** (`DayColumns`, V5b major change 1): from an 896 px
 * content width Team today and "This week" are the right column; below that Team today follows Needs
 * you and This week sits under the rest, out of the first screen. The `(app)` layout already read the
 * member for this request (`cache()`), so asking costs no query.
 */
export default async function Loading() {
  const member = await getCurrentMember();
  const owner = member !== null && can(member.role, "attendance.view_all");
  const strip = member !== null && can(member.role, "attendance.self");
  // v6.5 S1: the Team today card, for whoever reads the team's availability (the Owner and Admins).
  const team = member !== null && can(member.role, "availability.view");
  const revenue = member !== null && can(member.role, "finance.view");
  const today = todayIST();
  return (
    <>
      <PageHeader title="Today" description={dayContext(today, member?.name)} />
      <PhoneDateLine line={dateLine(today)} />
      {strip ? <TodayAttendanceStripSkeleton /> : null}
      <DayColumns
        slot="loading-today"
        loading="Loading Today"
        week={
          <>
            {team ? (
              <TeamTodayPlace narrow={false}>
                <TeamTodaySkeleton slot="team-today" forOwner={owner} />
              </TeamTodayPlace>
            ) : null}
            <ThisWeekSkeleton variant="agenda" />
          </>
        }
        main={
          <>
            <section className="flex min-w-0 flex-col gap-2">
              <DashSectionHeadingSkeleton />
              {owner ? (
                <ApprovalRowsSkeleton rows={2} avatars />
              ) : (
                <TaskRowsSkeleton rows={2} label="Needs you" avatars />
              )}
            </section>
            {team ? (
              <TeamTodayPlace narrow>
                <TeamTodaySkeleton slot="team-today-narrow" forOwner={owner} />
              </TeamTodayPlace>
            ) : null}
            {owner ? (
              <RowList label="Attendance and revenue" slot="loading-today-glance">
                <TodayAttendanceRowSkeleton />
                {revenue ? <TodayRevenueLineSkeleton today={today} /> : null}
              </RowList>
            ) : (
              <section
                className="flex min-w-0 flex-col gap-2"
                data-slot="loading-today-client-work"
              >
                <DashSectionHeadingSkeleton width="w-24" />
                <ClientWorkRowsSkeleton rows={2} />
              </section>
            )}
            <span className="sr-only">Loading Today</span>
          </>
        }
      />
    </>
  );
}
