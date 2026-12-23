import type { ReactNode } from "react";

import { Fact, FactLine, FactLineSkeleton } from "@/core/ui/composites/fact-line";
import {
  LANDING_CELLS,
  LANDING_LINE,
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

/** The colour of each part of the away line (the locked design's colour rule). */
const AWAY_TONE = {
  leave: "text-muted-foreground",
  absent: "text-danger",
  waiting: "text-attention",
} as const;

export function TeamCard({
  summaries,
  calendar,
  footer,
}: {
  /** The month's people, with their counts (`getMonthSummary(month, undefined, { hours: true })`). */
  summaries: readonly MonthSummary[];
  /** This IST month's working days, all and up to today (`report_landing_work`). */
  calendar: { working: number; soFarDays: number };
  /** The expenses row (the Owner's, from `modules/expenses`). */
  footer: ReactNode;
}) {
  const team = teamMonth(summaries, calendar);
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
        <p className="text-xs" data-slot="team-away">
          {team.away.map((part, index) => (
            <span key={part.key}>
              {index > 0 ? <span className="text-muted-foreground"> · </span> : null}
              <span
                className={part.zero ? "text-muted-foreground" : AWAY_TONE[part.key]}
                data-part={part.key}
              >
                {part.words}
              </span>
            </span>
          ))}
        </p>
        <FactLine slot="team-line" className={LANDING_LINE}>
          <Fact figure={team.late.days}>
            {team.late.days === 1 ? " late start" : " late starts"}
            {team.late.second ? <> · {team.late.second}</> : null}
          </Fact>
          <Fact figure={team.overtime.notes}>
            {team.overtime.notes === 1 ? " overtime note" : " overtime notes"}
            {team.overtime.second ? <> · {team.overtime.second}</> : null}
          </Fact>
        </FactLine>
      </div>
      <div className={LANDING_CELLS}>
        <LandingCell
          slot="team-late"
          figure={team.late.days}
          label={team.late.days === 1 ? "Late start" : "Late starts"}
          second={team.late.second}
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
        <span className="flex h-4 items-center">
          <Skeleton className="h-3 w-52 max-w-full" />
        </span>
        <FactLineSkeleton
          className={LANDING_LINE}
          words={["9 late starts · most: Ravi Kumar 2", "2 overtime notes · 2 earned comp leave"]}
        />
      </div>
      <div className={LANDING_CELLS}>
        <LandingCellSkeleton />
        <LandingCellSkeleton />
      </div>
    </LandingCard>
  );
}
