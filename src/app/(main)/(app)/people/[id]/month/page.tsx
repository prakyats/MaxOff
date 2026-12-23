import { ArrowRightIcon, CalendarRangeIcon } from "lucide-react";
import type { Metadata } from "next";

import { displayName } from "@/core/lib/display-name";

import { can } from "@/core/permissions";
import { addISTDays, formatTime, todayIST, toISTDate } from "@/core/time";
import { EmptyState } from "@/core/ui/composites/empty-state";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { DayCalendar } from "@/core/ui/composites/day-calendar";
import {
  getMonthSummary,
  historyMonth,
  listLateStarts,
  monthLabel,
  monthOf,
  monthRange,
  PersonMonthGlance,
  workingSoFar,
} from "@/modules/attendance";
import {
  calendarDays,
  listPeopleDays,
  listPeopleTasks,
  stripsOf,
  stripTally,
} from "@/modules/reports";
import { listMemberMonthClaims, listMemberUnpaidClaims, personClaims } from "@/modules/expenses";
import { MemberMonthClaims } from "@/modules/expenses/components/member-month-claims";

import { LeavePager } from "../../../leave/leave-nav";
import { loadHistoryPerson, loadPerson } from "../person";
import { PERSON_MONTH_GRID } from "./month-layout";

/**
 * The tab names the person, then this view ("Prishit Shetty · Month · MaxOff"), from
 * `loadHistoryPerson` (`loadPerson` and the session's member row).
 * Next resolves metadata on a prefetch too; the layout's header makes the same `cache()`d
 * `loadPerson` on it, so the title adds no read to a prefetch (P2 item 6).
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const person = await loadHistoryPerson((await params).id);
  return { title: `${displayName(person.fullName)} · Month` };
}

/**
 * One person's month for the Owner (PRODUCT §4.18, WORKFLOWS §2b, 3b.4): the live summary of an
 * IST month (days worked, additional leave, comp leave, overtime and credits), then, for
 * `expenses.decide`, the month's expense claims with the approved-and-unpaid total and Mark
 * paid. One month at a time from the person's first; the switcher replaces the entry
 * (ARCHITECTURE §14.2 d). Admins never reach it (`attendance.view_all`, 404 otherwise).
 */
export default async function PersonMonthPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, { month: requested }] = await Promise.all([params, searchParams]);
  const person = await loadHistoryPerson(id);
  const { viewer } = await loadPerson(id);
  const today = todayIST();
  const firstDay = person.joinedAt ? addISTDays(toISTDate(person.joinedAt), 1) : today;
  const { month, previous, next } = historyMonth(requested, {
    first: monthOf(firstDay),
    current: monthOf(today),
  });
  const seesExpenses = can(viewer.role, "expenses.decide");
  const range = monthRange(month);
  // v3.12 (locked design): the month calendar reads the day strips' words (the Month row's own
  // read, so the two agree; a closed month's row keeps the words it saved, 22 Dec 2026) and the
  // late starts' clock times, beside the summary.
  // Claims (owner, 8 Dec): the month's, plus every approved claim still unpaid from other months.
  // v3.15 M2 (owner, 10 Dec 2026): "1 open · 1 overdue" on their tasks card, from Tasks by
  // person's own read (`report_people_v2`, the Owner's), so the two always agree.
  const seesTasks = can(viewer.role, "reports.all");
  const [summaries, monthClaims, unpaidClaims, peopleDays, lateStarts, tasks] = await Promise.all([
    getMonthSummary(month, person.id, { hours: true }),
    seesExpenses ? listMemberMonthClaims(person.id, range) : Promise.resolve(null),
    seesExpenses ? listMemberUnpaidClaims(person.id) : Promise.resolve([]),
    listPeopleDays(range.first, range.last),
    listLateStarts(person.id, month),
    seesTasks
      ? listPeopleTasks(range.first, range.last).then(
          (rows) => rows.find((row) => row.memberId === person.id) ?? null,
        )
      : Promise.resolve(null),
  ]);
  const summary = summaries[0] ?? null;
  const claims = monthClaims ? personClaims(monthClaims, unpaidClaims) : null;
  const strips = stripsOf(peopleDays);
  const own = strips.find((strip) => strip.memberId === person.id) ?? null;
  const tally = stripTally(own ? [own] : strips, today);
  const soFar = summary
    ? month === monthOf(today)
      ? workingSoFar(summary.workingDays, tally)
      : summary.workingDays
    : 0;
  const startTimes = new Map(lateStarts.map((start) => [start.date, formatTime(start.startedAt)]));
  const name = displayName(person.fullName);
  const href = (m: string) => `/people/${person.id}/month?month=${m}`;

  return (
    <>
      <LeavePager
        compact
        label={monthLabel(month)}
        previous={previous ? href(previous) : null}
        next={next ? href(next) : null}
        previousLabel="Previous month"
        nextLabel="Next month"
      />
      {/* v3.12 (locked design): the month on the left, what to pay and their tasks on the right. */}
      <div className={PERSON_MONTH_GRID}>
        {summary ? (
          <PersonMonthGlance
            summary={summary}
            workingSoFar={soFar}
            calendar={
              own ? (
                <DayCalendar
                  days={calendarDays(own.days, startTimes)}
                  today={today}
                  label={`${name}'s ${monthLabel(month)}, day by day`}
                  href={(date) => `/people/${person.id}/attendance?month=${month}&day=${date}`}
                />
              ) : null
            }
          />
        ) : (
          <EmptyState
            icon={CalendarRangeIcon}
            title="No month to show"
            description={`${person.fullName} was not on the team in ${monthLabel(month)}.`}
          />
        )}
        <div className="flex min-w-0 flex-col gap-4">
          {claims ? (
            <MemberMonthClaims groups={claims} today={today} personName={person.fullName} />
          ) : null}
          {/* v3.12 (locked design): their tasks are one tap away; v3.15 M2: with their open and overdue now. */}
          <DrillLink
            href={`/reports/people#person-${person.id}`}
            data-slot="person-month-tasks"
            className="border-border bg-card shadow-raised active:bg-muted/60 focus-visible:ring-ring flex min-h-16 items-center gap-3 rounded-lg border px-4 py-2 outline-none focus-visible:ring-2"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-medium break-words">{name}&apos;s tasks</span>
              <span className="text-muted-foreground text-xs" data-slot="person-month-tasks-counts">
                {tasks ? (
                  <>
                    {tasks.openNow} open ·{" "}
                    <span className={tasks.overdueNow > 0 ? "text-danger font-medium" : undefined}>
                      {tasks.overdueNow} overdue
                    </span>
                  </>
                ) : (
                  "Completed, open and overdue for the period"
                )}
              </span>
            </span>
            <span className="text-muted-foreground shrink-0 text-xs">Tasks by person</span>
            <ArrowRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
          </DrillLink>
        </div>
      </div>
    </>
  );
}
