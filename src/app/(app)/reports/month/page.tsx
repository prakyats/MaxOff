import type { Metadata } from "next";

import { can } from "@/core/permissions";
import { requirePermission } from "@/core/permissions/server";
import { formatIST, istDayStart, todayIST } from "@/core/time";
import { DayStrip, DayStripLegend } from "@/core/ui/composites/day-strip";
import { listPeopleDays, stripLabel, stripTally, stripsOf } from "@/modules/reports";
import { PageHeader } from "@/core/ui/composites/page-header";
import {
  addMonths,
  getMonthSummary,
  historyMonth,
  monthLabel,
  monthOf,
  monthDaysWords,
  monthRange,
  TeamMonthGlance,
  TeamMonthList,
  workingSoFar,
} from "@/modules/attendance";
import { formatRupees } from "@/core/lib/rupees";
import { listApprovedInMonth } from "@/modules/expenses";
import { listDirectory } from "@/modules/team";

import { LeavePager } from "../../leave/leave-nav";
import { MONTH_DESCRIPTION } from "../copy";

export const metadata: Metadata = { title: "Month" };

/** How far back the pager goes: two years of months. */
const MONTHS_BACK = 23;

/**
 * The team's month for the Owner (PRODUCT §4.18, WORKFLOWS §2b, kickoff 3b decision 30: More →
 * Reports → Month; 3b.4): one row per Admin and Staff member, days worked of the working days,
 * additional leave, days waiting for review, and with `expenses.decide` the approved expenses
 * not yet paid. A row opens that person's month. The month switcher replaces the entry.
 */
export default async function TeamMonthPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [viewer, { month: requested }] = await Promise.all([
    requirePermission("attendance.view_all"),
    searchParams,
  ]);
  const current = monthOf(todayIST());
  const { month, previous, next } = historyMonth(requested, {
    first: addMonths(current, -MONTHS_BACK),
    current,
  });
  const seesExpenses = can(viewer.role, "expenses.decide");
  const range = monthRange(month);
  // v3.6 (locked design): each person's day strip, moved here from People; one more read.
  // The decluttered rows (owner, 3 Dec 2026) draw each person's photo: the directory, in parallel
  // (advisor 3 Dec, Q4 (b), declared in the A/B).
  const [summaries, approved, days, directory] = await Promise.all([
    getMonthSummary(month, undefined, { hours: true }),
    seesExpenses ? listApprovedInMonth(range) : Promise.resolve([]),
    listPeopleDays(range.first, range.last),
    listDirectory(),
  ]);
  const avatars = Object.fromEntries(directory.map((member) => [member.id, member.avatarFileId]));
  const today = todayIST();
  const personStrips = stripsOf(days);
  const calendar = {
    ...stripTally(personStrips, today),
    current: month === current,
  };
  // Each person's working days so far (the row's "of 16"; the ring's total).
  const soFar = new Map(
    summaries.map((summary) => [summary.memberId, workingSoFar(summary.workingDays, calendar)]),
  );
  const soFarTotal = [...soFar.values()].reduce((total, n) => total + n, 0);
  const strips = Object.fromEntries(
    personStrips.map((strip) => {
      const name = summaries.find((summary) => summary.memberId === strip.memberId)?.fullName;
      return [
        strip.memberId,
        <DayStrip
          key={strip.memberId}
          days={strip.days}
          today={today}
          label={stripLabel(name ?? "Someone", strip.days)}
        />,
      ];
    }),
  );
  const monthName = formatIST(istDayStart(range.first), "MMMM");
  const title = calendar.current ? `${monthName} so far` : monthName;
  const daysWords = monthDaysWords(
    range.first,
    calendar.current ? today : range.last,
    calendar.current ? calendar.soFarDays : calendar.working,
  );

  // Paise as integers, so a person's claims add up exactly (kickoff 3b decision 18).
  const unpaid = new Map<string, number>();
  for (const claim of approved) {
    unpaid.set(claim.memberId, (unpaid.get(claim.memberId) ?? 0) + Math.round(claim.amount * 100));
  }
  const toPay = Object.fromEntries(
    [...unpaid].map(([memberId, paise]) => [memberId, formatRupees(paise / 100)]),
  );
  const href = (m: string) => `/reports/month?month=${m}`;

  return (
    <>
      <PageHeader
        back={{ href: "/reports", label: "Reports" }}
        title="Month"
        description={MONTH_DESCRIPTION}
        help={MONTH_DESCRIPTION}
      />
      <LeavePager
        label={monthLabel(month)}
        previous={previous ? href(previous) : null}
        next={next ? href(next) : null}
        previousLabel="Previous month"
        nextLabel="Next month"
      />
      <div className="flex flex-col gap-4">
        {summaries.length > 0 ? (
          <TeamMonthGlance summaries={summaries} title={title} days={{ ...calendar, soFarTotal }} />
        ) : null}
        <TeamMonthList
          summaries={summaries}
          month={month}
          days={daysWords}
          soFar={soFar}
          toPay={toPay}
          strips={strips}
          avatars={avatars}
          legend={<DayStripLegend />}
        />
      </div>
    </>
  );
}
