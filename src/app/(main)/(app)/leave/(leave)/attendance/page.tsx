import type { Metadata } from "next";

import { checkThenRead } from "@/core/lib/start-early";
import { withSessionUserId } from "@/core/auth/server";
import { requirePermission } from "@/core/permissions/server";
import { addISTDays, todayIST, toISTDate } from "@/core/time";
import { getNoteDays, historyMonth, listDays, monthLabel, monthOf } from "@/modules/attendance";
import { OwnAttendanceDays } from "@/modules/attendance/components/own-attendance-days";
import { getOwnMember } from "@/modules/team";

import { LeavePager } from "../../leave-nav";

/** The Owner has no day: an old link opens the Owner's own screen (v7.5 G5). */
const OWNER_INSTEAD = { owner: "/today/people" } as const;

export const metadata: Metadata = { title: "Attendance" };

/**
 * The member's own attendance, one IST month at a time, from the month of their first
 * attendance day to this one (owner decision 2026-09-24): a line a day, its times and a word only when it
 * was not an ordinary one (owner 23 Dec 2026). The last 7 days carry **Add overtime note** (or "I worked
 * that day" on a day off, 3b.2) in the day a tap opens, since the strip on the home screen is one line.
 */
export default async function LeaveAttendancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const today = todayIST();
  // Keyed by the session's id, so they start with the session read (ARCHITECTURE §19).
  const noteDaysRead = getNoteDays(today);
  const [viewer, [{ month: requested }, own]] = await checkThenRead(
    requirePermission("attendance.self", OWNER_INSTEAD),
    Promise.all([searchParams, withSessionUserId(getOwnMember), noteDaysRead]),
  );
  // Attendance starts the IST day after joining (WORKFLOWS §1, 2.2).
  const firstDay = own?.joinedAt ? addISTDays(toISTDate(own.joinedAt), 1) : today;
  const { month, previous, next } = historyMonth(requested, {
    first: monthOf(firstDay),
    current: monthOf(today),
  });
  const [days, noteDays] = await Promise.all([listDays(viewer.id, month), noteDaysRead]);
  const href = (m: string) => `/leave/attendance?month=${m}`;

  return (
    <>
      <LeavePager
        label={monthLabel(month)}
        previous={previous ? href(previous) : null}
        next={next ? href(next) : null}
        previousLabel="Previous month"
        nextLabel="Next month"
        compact
      />
      <OwnAttendanceDays
        days={days}
        monthName={monthLabel(month)}
        today={today}
        noteDays={noteDays}
      />
    </>
  );
}
