import type { Metadata } from "next";

import { can } from "@/core/permissions";
import { requirePermission } from "@/core/permissions/server";
import { todayIST } from "@/core/time";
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

export const metadata: Metadata = { title: "Month" };

const DESCRIPTION =
  "Each person's IST month, live: days worked, additional leave (leave + ½ × half days + absent), comp leave, overtime and approved expenses not yet paid. MaxOff holds no salary; pay is worked out from these.";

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
  const [summaries, approved] = await Promise.all([
    getMonthSummary(month, undefined, { hours: true }),
    seesExpenses ? listApprovedInMonth(monthRange(month)) : Promise.resolve([]),
  ]);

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
        description={DESCRIPTION}
        help={DESCRIPTION}
      />
      <LeavePager
        label={monthLabel(month)}
        previous={previous ? href(previous) : null}
        next={next ? href(next) : null}
        previousLabel="Previous month"
        nextLabel="Next month"
      />
      <div className="flex flex-col gap-4">
        {summaries.length > 0 ? <TeamMonthGlance summaries={summaries} /> : null}
        <TeamMonthList summaries={summaries} month={month} extra={extra} />
      </div>
    </>
  );
}
