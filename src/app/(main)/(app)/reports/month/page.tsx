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
import { listApprovedUnpaidClaims } from "@/modules/expenses";
import { ExpensesToPayCard } from "@/modules/expenses/components/expenses-to-pay-card";

import { LeavePager } from "../../leave/leave-nav";
import { MONTH_DESCRIPTION } from "../copy";
import { readDirectory } from "../../tasks/reads";
import { MONTH_EXPENSES, MONTH_GRID, MONTH_PEOPLE, MONTH_TEAM } from "./month-layout";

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
  // v3.12: every approved claim not yet paid (the Expenses to pay card); the rows' "To pay" is its
  // part dated in this month, so Month still makes one expenses read.
  // Owner rule (8 Dec): a person's photo wherever they have one, initials otherwise. The
  // directory read is the one Tasks and Stages already share (cached per request), in parallel.
  const [summaries, unpaidClaims, days, directory] = await Promise.all([
    getMonthSummary(month, undefined, { hours: true }),
    seesExpenses ? listApprovedUnpaidClaims() : Promise.resolve(null),
    listPeopleDays(range.first, range.last),
    readDirectory(),
  ]);
  const avatars = Object.fromEntries(
    directory.map((person) => [person.id, person.avatarFileId] as const),
  );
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
  const approved = (unpaidClaims ?? []).filter(
    (claim) => claim.expenseDate >= range.first && claim.expenseDate <= range.last,
  );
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
        compact
        label={monthLabel(month)}
        previous={previous ? href(previous) : null}
        next={next ? href(next) : null}
        previousLabel="Previous month"
        nextLabel="Next month"
      />
      {/* v3.12 (locked design): the team card beside Expenses to pay on a laptop; on a phone
          Expenses to pay comes after By person (owner's phone walk, 10 Dec 2026). */}
      <div className={MONTH_GRID}>
        <div className={MONTH_TEAM}>
          {summaries.length > 0 ? (
            <TeamMonthGlance
              summaries={summaries}
              title={title}
              days={{ ...calendar, soFarTotal }}
            />
          ) : null}
        </div>
        <div className={MONTH_EXPENSES}>
          {unpaidClaims ? (
            <ExpensesToPayCard
              claims={unpaidClaims}
              monthFirst={`${current}-01`}
              month={month}
              today={today}
              avatars={avatars}
            />
          ) : null}
        </div>
        <div className={MONTH_PEOPLE}>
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
      </div>
    </>
  );
}
