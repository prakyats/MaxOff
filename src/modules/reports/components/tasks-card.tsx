import {
  LANDING_CELLS,
  LandingBar,
  LandingBarSkeleton,
  LandingCard,
  LandingCell,
  LandingCellSkeleton,
  LandingHero,
  LandingHeroSkeleton,
  LandingRow,
  LandingRowSkeleton,
} from "@/core/ui/composites/landing-card";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import {
  lastMonthOnTime,
  lateWords,
  mostOpenWords,
  percent,
  type TasksMonth,
} from "../domain/tasks-month";

/**
 * The Tasks card (v3.7 "Reports landing, final", owner-approved 3 Dec 2026): staff tasks only,
 * never summed with client work, and only employees' (freelancers stay on People). How many of the
 * tasks due this month are done, how many were completed late, the share on time against last
 * month and the revision loops (People's own definitions), then the two people with the most open
 * tasks, one tap to People. No "overdue now": Today holds it. A server component;
 * `TasksCardSkeleton` traces it.
 */

const PEOPLE_LINK = { href: "/reports/people", label: "People" } as const;

export function TasksCard({ month, lastMonthName }: { month: TasksMonth; lastMonthName: string }) {
  const onTime = percent(month.onTime, month.ownedCompleted);
  return (
    <LandingCard
      slot="landing-tasks"
      title="Tasks"
      link={PEOPLE_LINK}
      footer={
        <LandingRow
          href="/reports/people"
          slot="tasks-most-open"
          quiet={month.openTop.length === 0}
          page="People"
        >
          {mostOpenWords(month.openTop)}
        </LandingRow>
      }
    >
      <div className="flex flex-col gap-1.5">
        <LandingHero slot="tasks-due" figure={month.dueDone}>
          of {month.due} due this month done
        </LandingHero>
        <LandingBar
          slot="tasks-due-bar"
          share={percent(month.dueDone, month.due) ?? 0}
          label={`${month.dueDone} of ${month.due} due this month done`}
        />
        <p className="text-muted-foreground text-sm" data-slot="tasks-late">
          {lateWords(month.completedLate)}
        </p>
      </div>
      <div className={LANDING_CELLS}>
        <LandingCell
          slot="tasks-on-time"
          figure={onTime === null ? "—" : `${onTime}%`}
          label="On time"
          second={lastMonthOnTime(month, lastMonthName)}
        />
        <LandingCell
          slot="tasks-loops"
          figure={month.revisionLoops}
          label={month.revisionLoops === 1 ? "Revision loop" : "Revision loops"}
          second="on tasks done this month"
        />
      </div>
    </LandingCard>
  );
}

/** The Tasks card while it reads: the header, the hero, its bar and line, two cells, one row. */
export function TasksCardSkeleton() {
  return (
    <LandingCard
      slot="landing-tasks"
      title="Tasks"
      link={PEOPLE_LINK}
      busy
      footer={<LandingRowSkeleton width="w-48" />}
    >
      <div aria-hidden className="flex flex-col gap-1.5">
        <LandingHeroSkeleton />
        <LandingBarSkeleton />
        <span className="flex h-5 items-center">
          <Skeleton className="h-3.5 w-48 max-w-full" />
        </span>
      </div>
      <div className={LANDING_CELLS}>
        <LandingCellSkeleton />
        <LandingCellSkeleton />
      </div>
    </LandingCard>
  );
}
