import { LandingCard } from "@/core/ui/composites/landing-card";

import { MoneyFigures, MoneyFiguresSkeleton, MoneyLoading } from "./money-card-parts";
import { MoneyCardShow } from "./money-card-show";

/**
 * The Money card on the Owner's Reports landing (v3.7 "Reports landing, final", owner-approved
 * 3 Dec 2026): this month's Achieved of Potential, masked until Show, then the money bar, On hold
 * and Not priced, all from the Revenue page's own read of this month, read on the tap. The header
 * opens Revenue. **Reads nothing with the page**: drawn from the month's name alone, so no amount
 * is in `/reports`' HTML, payload, prefetch, cache or a screenshot. The page draws it only with
 * `finance.view` (the Owner); the address refuses anyone else (invariant 2). Its footer row is kept
 * for v3.5's month-close reminder.
 */

const REVENUE_LINK = { href: "/reports/revenue", label: "Revenue" } as const;

export function MoneyCard({ month }: { month: string }) {
  return (
    <LandingCard slot="landing-money" title="Money" link={REVENUE_LINK}>
      <MoneyCardShow month={month} loading={<MoneyLoading month={month} />}>
        <MoneyFigures month={month} totals={null} shown={false} />
      </MoneyCardShow>
    </LandingCard>
  );
}

/** The Money card on a loading screen: the masked boxes exactly, nothing to tap. */
export function MoneyCardSkeleton({ month }: { month: string }) {
  return (
    <LandingCard slot="landing-money" title="Money" link={REVENUE_LINK} busy>
      <MoneyFiguresSkeleton month={month} />
    </LandingCard>
  );
}
