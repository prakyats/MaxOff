import { cn } from "@/core/lib/utils";
import { LandingCard, LandingRow, LandingRowSkeleton } from "@/core/ui/composites/landing-card";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { type BoardFacts, boardBar } from "../domain/owner-reports";
import { briefStuckWords, daysLeftWords, unplannedWords } from "../domain/brief";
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

/** The clock line's words: "this month · 28 days left, including today". */
function clockWords(daysLeft: number | null): string {
  return daysLeft === null ? "this month" : `this month · ${daysLeftWords(daysLeft)}`;
}

const WORK_LINK = { href: "/reports/client-work", label: "Client work" } as const;

export function WorkCard({
  totals,
  stuck,
  unplanned,
  month,
  share,
  daysLeft,
}: {
  /** Every client's figures this month, summed (`sumBoard`). */
  totals: BoardFacts;
  /** Deliverables waiting more than 3 days at a stage now. */
  stuck: number;
  /** Active clients with nothing planned this month. */
  unplanned: number;
  /** "December". */
  month: string;
  /** The share of the month gone (0–100). */
  share: number;
  /** Days left in the month counting today. */
  daysLeft: number | null;
}) {
  return (
    <LandingCard
      slot="landing-work"
      title={`${month} so far`}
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
        share={share}
        daysLeft={daysLeft}
        clockWords={clockWords(daysLeft)}
      />
    </LandingCard>
  );
}

/** The Work card while it reads: the header, the ring beside its counts, the bar, the clock, two rows. */
export function WorkCardSkeleton({
  month,
  daysLeft,
}: {
  month: string;
  /** The clock line's words are drawn unseen, so they wrap as the card's do. */
  daysLeft: number | null;
}) {
  return (
    <LandingCard
      slot="landing-work"
      title={`${month} so far`}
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
        {daysLeft !== null ? <Skeleton className="mb-1.5 h-1.5 w-full rounded-full" /> : null}
        <p className="text-sm">
          <span className="bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse">
            <b className="font-semibold">00 not done</b> {clockWords(daysLeft)}
          </span>
        </p>
      </div>
    </LandingCard>
  );
}
