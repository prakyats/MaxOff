import type { ReactNode } from "react";

import { ghostText } from "@/core/lib/ghost-text";
import { cn } from "@/core/lib/utils";
import { LandingCard, LandingRow, LandingRowSkeleton } from "@/core/ui/composites/landing-card";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { type BoardFacts, boardBar, percentOf } from "../domain/owner-reports";
import {
  briefStuckWords,
  clockCaption,
  unplannedWords,
  workingDaysLeftWords,
} from "../domain/brief";
import {
  COMPACT_COUNTS,
  DoneRing,
  MonthClock,
  PartCounts,
  PartsBar,
  partsLabel,
  RING_SIZE,
} from "./glance";

/**
 * The Work card (v3.7 "Reports landing, final", owner-approved 3 Dec 2026; the v3.4 brief inside
 * the landing's frame): this month's deliverables for every client in the ring, the four counts
 * (Overdue with the ones from earlier), the adding-up bar and the month clock
 * (`report_client_board_v2` summed), then two rows: how many are stuck over 3 days (Where work is
 * stuck) and how many Active clients have nothing planned this month (Client work), both from
 * `report_landing_work`. The header opens Client work. Counts only, never money. A server
 * component; `WorkCardSkeleton` traces it.
 */

const WORK_LINK = { href: "/reports/client-work", label: "Client work" } as const;

/** The card's working days, from `report_landing_work`. */
type WorkDays = { workingDays: number; workingDaysGone: number };

/** Working days left counting today, and the share of the month's working days gone (0–100). */
function workingMonth({ workingDays, workingDaysGone }: WorkDays): { left: number; gone: number } {
  return {
    left: Math.max(0, workingDays - workingDaysGone),
    gone: workingDays > 0 ? Math.round((workingDaysGone / workingDays) * 100) : 100,
  };
}

export function WorkCard({
  totals,
  stuck,
  unplanned,
  month,
  days,
}: {
  /** Every client's figures this month, summed (`sumBoard`). */
  totals: BoardFacts;
  /** Deliverables waiting more than 3 days at a stage now. */
  stuck: number;
  /** Active clients with nothing planned this month. */
  unplanned: number;
  /** "December". */
  month: string;
  /** The month's working days and those before today (corrected locked design: working days). */
  days: WorkDays;
}) {
  const { left, gone } = workingMonth(days);
  return (
    <LandingCard
      slot="landing-work"
      title={`${month} so far`}
      sub={workingDaysLeftWords(left)}
      link={WORK_LINK}
      footer={
        <>
          <LandingRow
            href="/reports/stages"
            slot="work-stuck"
            quiet={stuck === 0}
            page="Where work is stuck"
          >
            {briefStuckWords(stuck)}
          </LandingRow>
          <LandingRow
            href="/reports/client-work"
            slot="work-unplanned"
            quiet={unplanned === 0}
            page="Client work"
          >
            {unplannedWords(unplanned)}
          </LandingRow>
        </>
      }
    >
      {/* Nothing planned (advisor review, #199): the same boxes as the skeleton, the ring at 0 and
          a line in the counts' place, so nothing moves when the card arrives (§14.1). */}
      <div className="flex flex-wrap items-center gap-3 sm:gap-4" data-slot="reports-brief">
        <DoneRing done={totals.done} planned={totals.planned} />
        {/* Nothing planned but some overdue from earlier months: the counts still show them. */}
        {totals.planned === 0 && totals.overdueOutside === 0 ? (
          <p
            className={cn(COMPACT_COUNTS, "text-muted-foreground text-sm")}
            data-slot="brief-empty"
          >
            Nothing planned yet this month
          </p>
        ) : (
          <PartCounts
            overdue={totals.overdue}
            noDate={totals.noDate}
            onTrack={totals.onTrack}
            held={totals.held}
            // Owner walk, 3 Dec 2026: the month's "0 Overdue" beside Client work's "Overdue now"
            // read as a contradiction; the ones from earlier periods follow in red, as on By Admin.
            overdueEarlier={totals.overdueOutside}
            compact
          />
        )}
      </div>
      <PartsBar
        bar={boardBar(totals)}
        label={totals.planned === 0 ? "Nothing planned" : partsLabel(totals)}
        className="h-3"
      />
      {/* The not-done line's end (slot C1) is kept free for a later glance. */}
      <MonthClock
        facts={totals}
        share={gone}
        daysLeft={left}
        clockWords="this month"
        caption={clockCaption(gone, percentOf(totals.done, totals.planned) ?? 0)}
      />
    </LandingCard>
  );
}

/** The Work card while it reads: the header, the ring beside its counts, the bar, the clock, two rows. */
export function WorkCardSkeleton({ month }: { month: string }) {
  return (
    <LandingCard
      slot="landing-work"
      title={`${month} so far`}
      // The line's words unseen, so it wraps where the card's does.
      sub={<Unseen>{ghostText("12 working days left, including today")}</Unseen>}
      link={WORK_LINK}
      busy
      footer={
        <>
          <LandingRowSkeleton />
          <LandingRowSkeleton width="w-52" />
        </>
      }
    >
      <div aria-hidden className="flex flex-wrap items-center gap-3 sm:gap-4">
        <Skeleton className={cn("shrink-0 rounded-full", RING_SIZE)} />
        <div className={COMPACT_COUNTS}>
          {[0, 1, 2, 3].map((count) => (
            <div key={count} className="flex h-7 items-center">
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
        </div>
      </div>
      <Skeleton aria-hidden className="h-3 w-full rounded-full" />
      <div aria-hidden>
        <p className="mb-1 text-xs">
          <Unseen>{ghostText("56% of working days gone · 48% done")}</Unseen>
        </p>
        <Skeleton className="mb-1.5 h-1.5 w-full rounded-full" />
        <p className="text-sm">
          <Unseen>
            <b className="font-semibold">{ghostText("00 not done")}</b> {ghostText("this month")}
          </Unseen>
        </p>
      </div>
    </LandingCard>
  );
}

/**
 * Words drawn unseen in a skeleton, so a line wraps where the card's will. Never the words themselves
 * (`ghostText`): the Owner's outline goes to every role (`ByRole`).
 */
function Unseen({ children }: { children: ReactNode }) {
  return (
    <span className="bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse">
      {children}
    </span>
  );
}
