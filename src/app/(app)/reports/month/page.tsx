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
  monthRange,
  TeamMonthGlance,
  TeamMonthList,
} from "@/modules/attendance";
import { formatRupees } from "@/core/lib/rupees";
import { listApprovedInMonth } from "@/modules/expenses";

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
  const [summaries, approved, days] = await Promise.all([
    getMonthSummary(month, undefined, { hours: true }),
    seesExpenses ? listApprovedInMonth(range) : Promise.resolve([]),
    listPeopleDays(range.first, range.last),
  ]);
  const today = todayIST();
  const personStrips = stripsOf(days);
  const tally = stripTally(personStrips);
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
  const title = month === current ? `${monthName} so far` : monthName;

  // Paise as integers, so a column of amounts adds up exactly; the count beside the total
  // (kickoff 3b decision 18: approved-and-unpaid, total and count).
  const unpaid = new Map<string, { paise: number; count: number }>();
  for (const claim of approved) {
    const sum = unpaid.get(claim.memberId) ?? { paise: 0, count: 0 };
    unpaid.set(claim.memberId, {
      paise: sum.paise + Math.round(claim.amount * 100),
      count: sum.count + 1,
    });
  }
  const extra = Object.fromEntries(
    [...unpaid].map(([memberId, { paise, count }]) => [
      memberId,
      <span key={memberId} data-slot="team-month-unpaid" className="tabular-nums">
        {formatRupees(paise / 100)} to pay · {count} {count === 1 ? "claim" : "claims"}
      </span>,
    ]),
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
          <TeamMonthGlance summaries={summaries} title={title} days={tally} />
        ) : null}
        <TeamMonthList summaries={summaries} month={month} extra={extra} strips={strips} />
        {summaries.length > 0 ? <DayStripLegend /> : null}
      </div>
    </>
  );
}
