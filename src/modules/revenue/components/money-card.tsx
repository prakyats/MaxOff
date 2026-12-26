import type { ReactNode } from "react";

import { GhostWords } from "@/core/ui/composites/ghost-words";
import { LandingCard } from "@/core/ui/composites/landing-card";

import { MoneyFigures, MoneyFiguresSkeleton, MoneyLoading } from "./money-card-parts";
import { MoneyCardShow } from "./money-card-show";
import { MoneyCloseRowSkeleton } from "./money-close-row";

/**
 * The Money card on the Owner's Reports landing (v3.7 "Reports landing, final", owner-approved
 * 3 Dec 2026): this month's Achieved of Potential, masked until Show, then the money bar, On hold
 * and Not priced, all from the Revenue page's own read of this month, read on the tap. The header
 * opens Revenue. **Reads nothing with the page**: drawn from the month's name alone, so no amount
 * is in `/reports`' HTML, payload, prefetch, cache or a screenshot. The page draws it only with
 * `finance.view` (the Owner); the address refuses anyone else (invariant 2). Its footer row is v3.5's
 * month close row (`MoneyCloseRow`, streamed by the page from its own read, `month_close_line`), in
 * the box v3.7 reserved for it.
 */

const REVENUE_LINK = { href: "/reports/revenue", label: "Revenue" } as const;

export function MoneyCard({
  month,
  closeRow,
}: {
  month: string;
  /** The month close row (`MoneyCloseRow` behind its `Suspense`), the card's one footer row. */
  closeRow: ReactNode;
}) {
  return (
    <LandingCard slot="landing-money" title="Money" link={REVENUE_LINK} footer={closeRow}>
      <MoneyCardShow month={month} loading={<MoneyLoading month={month} />}>
        <MoneyFigures month={month} totals={null} shown={false} />
      </MoneyCardShow>
    </LandingCard>
  );
}

/**
 * The Money card on a loading screen: the masked boxes exactly, nothing to tap, and every word a grey bar.
 * The outline goes to everybody who opens Reports (`ByRole`), and only the Owner's names money.
 */
export function MoneyCardSkeleton({ month }: { month: string }) {
  return (
    <LandingCard
      slot="landing-money"
      title={<GhostWords>Money</GhostWords>}
      link={{ href: "", label: <GhostWords>{REVENUE_LINK.label}</GhostWords> }}
      busy
      footer={<MoneyCloseRowSkeleton />}
    >
      <MoneyFiguresSkeleton month={month} />
    </LandingCard>
  );
}
