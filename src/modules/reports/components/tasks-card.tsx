import { ghostText } from "@/core/lib/ghost-text";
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
  LandingRow,
  LandingRowSkeleton,
} from "@/core/ui/composites/landing-card";

import {
  lateWords,
  mostOpenWords,
  onTimeWords,
  percent,
  type TasksMonth,
} from "../domain/tasks-month";

/**
 * The Tasks card (v3.7 "Reports landing, final", owner-approved 3 Dec 2026): staff tasks only,
 * never summed with client work, and only employees' (freelancers stay on People). How many of the
 * tasks due this month are done, how many were completed late, the share on time against last
 * month at the same working day and the revision loops, every task counted once for its primary
 * owner (the measurement review, 3 Dec), then the two people with the most open tasks, one tap to
 * Tasks by person. No "overdue now": Today holds it. A server component;
 * `TasksCardSkeleton` traces it.
 */

const PEOPLE_LINK = { href: "/reports/people", label: "Tasks by person" } as const;

export function TasksCard({
  month,
  lastMonthShort,
}: {
  month: TasksMonth;
  /** "Nov": the On time cell compares with last month at the same working day. */
  lastMonthShort: string;
}) {
  const onTime = percent(month.onTime, month.ownedCompleted);
  return (
    <LandingCard
      slot="landing-tasks"
      title="Tasks"
      footerFollows
      link={PEOPLE_LINK}
      footer={
        <LandingRow
          href="/reports/people"
          slot="tasks-most-open"
          quiet={month.openTop.length === 0}
          page="Tasks by person"
          lines={2}
          label={`${mostOpenWords(month.openTop)}, Tasks by person`}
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
        <p className="text-muted-foreground text-xs" data-slot="tasks-late">
          <LateLine late={month.completedLate} />
        </p>
        <FactLine slot="tasks-line" className={LANDING_LINE}>
          <Fact figure={onTime === null ? "—" : `${onTime}%`}>
            {" "}
            on time · {onTimeWords(month, lastMonthShort)}
          </Fact>
          <Fact figure={month.revisionLoops}> sent back for changes</Fact>
        </FactLine>
      </div>
      <div className={LANDING_CELLS}>
        <LandingCell
          slot="tasks-on-time"
          figure={onTime === null ? "—" : `${onTime}%`}
          label="On time"
          second={onTimeWords(month, lastMonthShort)}
        />
        <LandingCell
          slot="tasks-loops"
          figure={month.revisionLoops}
          label="Sent back for changes"
        />
      </div>
    </LandingCard>
  );
}

/**
 * "6 completed late this month · employees, by primary owner". On a phone the second half always takes
 * a line of its own: whether it fitted beside the first hung on the figure, and the page moved.
 */
function LateLine({ late, unseen = false }: { late: number; unseen?: boolean }) {
  const words = lateWords(late);
  const [count, who] = (unseen ? ghostText(words) : words).split(" · ");
  return (
    <>
      {count}
      <span className="max-md:sr-only"> · </span>
      <span className="max-md:block">{who}</span>
    </>
  );
}

/** The Tasks card while it reads: the header, the hero, its bar and line, two cells, one row. */
export function TasksCardSkeleton() {
  return (
    <LandingCard
      slot="landing-tasks"
      title="Tasks"
      footerFollows
      link={PEOPLE_LINK}
      busy
      footer={<LandingRowSkeleton width="w-48" lines={2} />}
    >
      <div aria-hidden className="flex flex-col gap-1.5">
        <LandingHeroSkeleton />
        <LandingBarSkeleton />
        {/* The line's words unseen, so it wraps where the card's does. */}
        <p className="text-xs">
          <span className="bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse">
            <LateLine late={0} unseen />
          </span>
        </p>
        <FactLineSkeleton
          className={LANDING_LINE}
          words={["67% on time · 12 of 18 · 70% by now in Nov", "0 sent back for changes"]}
        />
      </div>
      <div className={LANDING_CELLS}>
        <LandingCellSkeleton />
        <LandingCellSkeleton />
      </div>
    </LandingCard>
  );
}
