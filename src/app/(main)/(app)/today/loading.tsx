import { getCurrentMember } from "@/core/auth/server";
import { can } from "@/core/permissions";
import { ApprovalRowsSkeleton } from "@/core/ui/composites/approval-group-skeleton";
import { PageHeader } from "@/core/ui/composites/page-header";
import { TodayAttendanceStripSkeleton, TodayCardSkeleton } from "@/modules/attendance";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { todayIST } from "@/core/time";
import {
  dateLine,
  DashSectionHeadingSkeleton,
  DayColumns,
  dayContext,
  PhoneDateLine,
  ThisWeekSkeleton,
} from "@/modules/dashboards";
import { TaskRowsSkeleton } from "@/modules/tasks";

import { TeamTodaySkeleton } from "./team-today";

/**
 * Today as it renders (6.2, 6.3), traced per role (ARCHITECTURE §14.1). **The Owner's** (v3.2, one
 * truth spec §A): "Needs you", its heading and two one-line approval rows (the same row height, the
 * kind label from `sm`, the person's photo, the name and detail, the one outlined button), then the
 * attendance card (`TodayCardSkeleton`: its heading and the three counts; M4). Attention, shown only
 * when something is there, comes between them once the data arrives. **An Admin's:** the one-line attendance strip, then "Needs
 * you": its heading and two `TaskRow`s (led by the primary owner's photo), then Client work (7.3): its heading and two rows. A Crew
 * member who types the address is taken to My Day, whose shape this is too (the strip and a
 * section). **V5b major change 1:** the header's date line (and the phone's), and the two
 * columns (`DayColumns`): from an 896 px content width "This week" is the right column, traced
 * (`ThisWeekSkeleton`); below that it sits under the rest, out of the first screen. The `(app)`
 * layout already read the member for this request (`cache()`), so asking costs no query.
 */
export default async function Loading() {
  const member = await getCurrentMember();
  const owner = member !== null && can(member.role, "attendance.view_all");
  const strip = member !== null && can(member.role, "attendance.self");
  // v6.5 S1: the Team today card, for whoever reads the team's availability (the Owner and Admins).
  const team = member !== null && can(member.role, "availability.view");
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
              <div className="hidden @min-[56rem]:mb-6 @min-[56rem]:block">
                <TeamTodaySkeleton slot="team-today" />
              </div>
            ) : null}
            <ThisWeekSkeleton />
          </>
        }
        main={
          <>
            <section className="flex min-w-0 flex-col gap-2">
              <DashSectionHeadingSkeleton />
              {owner ? (
                <ApprovalRowsSkeleton rows={2} avatars />
              ) : (
                <TaskRowsSkeleton rows={2} notes={2} label="Needs you" avatars />
              )}
            </section>
            {team ? (
              <div className="@min-[56rem]:hidden">
                <TeamTodaySkeleton slot="team-today-narrow" />
              </div>
            ) : null}
            {/* v3.2 (M4): the Owner's attendance card after Needs you. Attention, only when something
                is there, comes in between once the data arrives. */}
            {owner ? <TodayCardSkeleton /> : null}
            {owner ? null : (
              // The Admin's Client work (7.3): its heading and two item rows (title over the project ·
              // client · date line and the stages in miniature, 6b.11) with their Mark done.
              <section
                className="flex min-w-0 flex-col gap-2"
                data-slot="loading-today-client-work"
              >
                <DashSectionHeadingSkeleton width="w-24" />
                <ul className="border-border divide-border bg-card shadow-raised divide-y rounded-lg border">
                  {[0, 1].map((row) => (
                    <li key={row} className="flex items-center gap-3 px-4 py-2">
                      <span className="flex min-h-11 min-w-0 flex-1 flex-col justify-center gap-1.5">
                        <Skeleton className="h-4 w-1/2" />
                        <Skeleton className="h-3 w-2/3" />
                        <span className="flex items-center gap-2">
                          <Skeleton className="h-1.5 w-20 rounded-full" />
                          <Skeleton className="h-3 w-6" />
                        </span>
                      </span>
                      <Skeleton className="h-11 w-24 shrink-0 rounded-lg md:h-7" />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <span className="sr-only">Loading Today</span>
          </>
        }
      />
    </>
  );
}
