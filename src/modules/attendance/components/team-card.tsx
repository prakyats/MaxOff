import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import {
  LANDING_CELLS,
  LandingBar,
  LandingBarSkeleton,
  LandingCard,
  LandingCell,
  LandingCellSkeleton,
  LandingHero,
  LandingHeroSkeleton,
  LandingRowSkeleton,
} from "@/core/ui/composites/landing-card";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import type { MonthSummary } from "../domain/summary";
import { teamMonth } from "../domain/team-card";

/**
 * The Team card (v3.7 "Reports landing, final", owner-approved 3 Dec 2026): the team's IST month
 * from the Month report's own reads (`month_summary` and its counts, `month_summary_hours`): days
 * worked of the working days so far, the leave, absence and days not decided yet, late starts with
 * the person who had the most, and the overtime notes with the comp leave they earned. Its footer
 * row (expenses to pay) comes from `modules/expenses`, handed in by the page: money never passes
 * through here. The header opens Month. `TeamCardSkeleton` traces it.
 */

const MONTH_LINK = { href: "/reports/month", label: "Month" } as const;

export function TeamCard({
  summaries,
  footer,
}: {
  /** The month's people, with their counts (`getMonthSummary(month, undefined, { hours: true })`). */
  summaries: readonly MonthSummary[];
  /** The expenses row (the Owner's, from `modules/expenses`). */
  footer: ReactNode;
}) {
  const team = teamMonth(summaries);
  return (
    <LandingCard slot="landing-team" title="Team" link={MONTH_LINK} footer={footer}>
      <div className="flex flex-col gap-1.5">
        <LandingHero slot="team-worked" figure={team.worked}>
          of {team.working} days worked
        </LandingHero>
        <LandingBar
          slot="team-worked-bar"
          share={team.workedShare}
          label={`${team.worked} of ${team.working} days worked`}
        />
        <p
          className={cn(
            "text-sm",
            team.away.attention ? "text-attention" : "text-muted-foreground",
          )}
          data-slot="team-away"
        >
          {team.away.words}
        </p>
      </div>
      <div className={LANDING_CELLS}>
        <LandingCell
          slot="team-late"
          figure={team.late.days}
          label={team.late.days === 1 ? "Late start" : "Late starts"}
          second={team.late.second}
          tone={team.late.days > 0 ? "warn" : undefined}
        />
        <LandingCell
          slot="team-overtime"
          figure={team.overtime.notes}
          label={team.overtime.notes === 1 ? "Overtime note" : "Overtime notes"}
          second={team.overtime.second}
        />
      </div>
    </LandingCard>
  );
}

/** The Team card while it reads: the header, the hero, its bar and line, two cells, one row. */
export function TeamCardSkeleton() {
  return (
    <LandingCard
      slot="landing-team"
      title="Team"
      link={MONTH_LINK}
      busy
      footer={<LandingRowSkeleton width="w-40" />}
    >
      <div aria-hidden className="flex flex-col gap-1.5">
        <LandingHeroSkeleton />
        <LandingBarSkeleton />
        <span className="flex h-5 items-center">
          <Skeleton className="h-3.5 w-52 max-w-full" />
        </span>
      </div>
      <div className={LANDING_CELLS}>
        <LandingCellSkeleton />
        <LandingCellSkeleton />
      </div>
    </LandingCard>
  );
}
