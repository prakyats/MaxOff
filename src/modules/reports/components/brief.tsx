import { ArrowRightIcon } from "lucide-react";

import { cn } from "@/core/lib/utils";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { type BoardFacts, boardBar } from "../domain/owner-reports";
import { briefStuckWords, daysLeftWords, type RowKey } from "../domain/brief";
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
 * The Reports brief (v3.4 "Reports at a glance", owner 1–2 Dec 2026): the first thing on the
 * Owner's Reports. This month's deliverables for every client in the ring and the adding-up bar
 * (the By Admin card's own parts, `report_client_board_v2` summed), the month clock with the pace,
 * the days left in the month (shown only here), then how many deliverables are stuck over 3 days
 * (`report_work_stuck`), one tap to Where work is stuck. Counts only, never money. A server
 * component; `ReportsBriefSkeleton` traces it.
 */

const FRAME =
  "border-border bg-card shadow-raised grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 rounded-xl border px-4 py-4 sm:px-5";

const STUCK_ROW =
  "border-border -mx-4 -mb-4 flex min-h-12 items-center gap-3 border-t px-4 py-2 text-sm sm:-mx-5 sm:px-5";

function BriefHeader({ month, children }: { month: string; children: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
      <h2 id="reports-brief-title" className="text-base leading-tight font-semibold">
        {month} so far
      </h2>
      {children}
    </header>
  );
}

export function ReportsBrief({
  totals,
  stuck,
  month,
  share,
  daysLeft,
}: {
  /** Every client's figures this month, summed (`sumBoard`). */
  totals: BoardFacts;
  /** Deliverables waiting more than 3 days at a stage now. */
  stuck: number;
  /** "December". */
  month: string;
  /** The share of the month gone (0–100). */
  share: number;
  /** Days left in the month counting today (the pace's own count). */
  daysLeft: number | null;
}) {
  return (
    <section aria-labelledby="reports-brief-title" data-slot="reports-brief" className={FRAME}>
      <BriefHeader month={month}>
        {daysLeft !== null ? (
          <span className="text-muted-foreground text-sm" data-slot="days-left">
            {daysLeftWords(daysLeft)}
          </span>
        ) : null}
      </BriefHeader>
      {/* Nothing planned (advisor review, #199): the same boxes as the skeleton, the ring at 0 and
          a line in the counts' place, so nothing moves when the brief arrives (§14.1). */}
      <div className="flex flex-wrap items-center gap-3 sm:gap-4">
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
      <MonthClock facts={totals} share={share} daysLeft={daysLeft} clockWords="this month" />
      <DrillLink
        href="/reports/stages"
        data-slot="brief-stuck"
        className={cn(
          STUCK_ROW,
          "active:bg-muted/60 focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset",
        )}
      >
        <span className={cn("min-w-0 flex-1", stuck > 0 ? "font-medium" : "text-muted-foreground")}>
          {briefStuckWords(stuck)}
        </span>
        <ArrowRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
      </DrillLink>
    </section>
  );
}

/** The brief while it reads: the header, the ring beside its counts, the bar, the clock, the stuck row. */
export function ReportsBriefSkeleton({
  month,
  daysLeft,
}: {
  month: string;
  /** The header's days left, drawn as its own words unseen so they wrap as the brief's do. */
  daysLeft: number | null;
}) {
  return (
    <section
      aria-labelledby="reports-brief-title"
      aria-busy="true"
      data-slot="reports-brief-loading"
      className={FRAME}
    >
      <BriefHeader month={month}>
        {daysLeft !== null ? (
          <span className="text-sm">
            <span className="bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse">
              {daysLeftWords(daysLeft)}
            </span>
          </span>
        ) : null}
      </BriefHeader>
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
        <Skeleton className="mb-1.5 h-1.5 w-full rounded-full" />
        <div className="flex h-5 items-center justify-between">
          <Skeleton className="h-3.5 w-36" />
          <Skeleton className="h-3.5 w-24" />
        </div>
      </div>
      <div aria-hidden className={STUCK_ROW}>
        <span className="flex h-5 min-w-0 flex-1 items-center">
          <Skeleton className="h-3.5 w-44" />
        </span>
        <ArrowRightIcon className="text-muted-foreground size-4 shrink-0" />
      </div>
    </section>
  );
}

const ROW_PART: Record<string, string> = {
  done: "bg-success",
  overdue: "bg-danger",
  noDate: "bg-attention",
  onTrack: "bg-neutral/40",
  held: "held-stripes",
  red: "bg-danger",
  amber: "bg-attention",
  worked: "bg-success",
};

/** The key line: the mini bar, then the number; it wraps under itself at large text. */
const ROW_KEY = "flex min-h-5 flex-wrap items-center gap-x-2.5 gap-y-1";
const ROW_BAR = "bg-neutral-soft flex h-1.5 w-20 shrink-0 gap-px overflow-hidden rounded-full";

/** A report row's key number and its mini bar (v3.4), under the row's label. */
export function ReportRowKey({ rowKey }: { rowKey: RowKey }) {
  return (
    <span className={ROW_KEY} data-slot="report-key">
      <span aria-hidden className={ROW_BAR}>
        {rowKey.parts.map((part) => (
          <span
            key={part.part}
            data-part={part.part}
            className={cn("h-full", ROW_PART[part.part])}
            style={{ width: `${part.share}%` }}
          />
        ))}
      </span>
      <span
        className={cn(
          "text-sm leading-5 tabular-nums",
          rowKey.tone === "quiet" ? "text-muted-foreground" : "font-semibold",
        )}
      >
        {rowKey.text}
      </span>
    </span>
  );
}

/** The key line while it reads: the bar and one bar for the words, at the line's height. */
export function ReportRowKeySkeleton() {
  return (
    <span aria-hidden className={ROW_KEY}>
      <Skeleton className="h-1.5 w-20 rounded-full" />
      <span className="flex h-5 items-center">
        <Skeleton className="h-3.5 w-24" />
      </span>
    </span>
  );
}
