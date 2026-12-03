import type { Metadata } from "next";

import { requirePermission } from "@/core/permissions/server";
import { todayIST } from "@/core/time";
import { PageHeader } from "@/core/ui/composites/page-header";
import { Suspense } from "react";

import {
  parseCategory,
  parseMonth,
  readRevenueMonth,
  readRevenueMonths,
  RevenueMonths,
  RevenueMonthsSkeleton,
  RevenueReport,
} from "@/modules/revenue";

import { REVENUE_DESCRIPTION } from "./copy";

export const metadata: Metadata = { title: "Revenue" };

/**
 * The Owner's Revenue page (9.2, v2.1 "Money in"; More → Reports → Revenue): one IST month's
 * Potential · Achieved · Remaining, the advances received, what needs a look, and each client's
 * lines. `?month=YYYY-MM` (this IST month by default) and `?category=` are view controls: they
 * replace the entry, so one back returns to Reports.
 *
 * **Owner only, and the money read waits for the check** (ARCHITECTURE §19; invariant 2): the
 * role is not in the JWT, so the read is started only once `finance.view` is known, never beside
 * the session read. An Admin who types the address is sent to the not-allowed page and no money
 * read is ever sent for them (the function would refuse it as well).
 */
export default async function RevenuePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [, params] = await Promise.all([requirePermission("finance.view"), searchParams]);
  const month = parseMonth(params.month);
  const read = readRevenueMonth(month);
  // v3.6: the six month rows, their own read beside the month's (both after the check).
  const months = readRevenueMonths(month);
  const today = todayIST();
  const thisMonth = `${today.slice(0, 7)}-01`;
  return (
    <>
      <PageHeader
        back={{ href: "/reports", label: "Reports" }}
        title="Revenue"
        description={REVENUE_DESCRIPTION}
        help={REVENUE_DESCRIPTION}
      />
      <RevenueReport
        read={read}
        category={parseCategory(params.category)}
        today={today}
        months={
          <Suspense
            fallback={
              // Its own marker: the route's loading screen draws the same skeleton (v3.6 trace).
              <div data-slot="revenue-months-pending">
                <RevenueMonthsSkeleton />
              </div>
            }
          >
            <RevenueMonths read={months} shown={month ?? thisMonth} thisMonth={thisMonth} />
          </Suspense>
        }
      />
    </>
  );
}
