import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { COMPACT_COUNTS, RING_SIZE } from "./glance";

/**
 * The parts of the Owner's client deliverable summary (owner 30 Nov 2026) that the live section
 * (`ClientDeliverablesSummary`) and its skeleton (`ClientDeliverablesSkeleton`) share, so the
 * skeleton traces the section exactly: the card, its heading and "Custom range", the period's
 * line, and the body's ring, counts and bar. Server-safe (no hooks): the skeleton draws them on
 * the server with nothing to tap.
 */

/**
 * The summary body's box: headline, bar, key and the extras line; the empty state and the
 * skeleton keep its height, so nothing below moves (owner 30 Nov 2026, the trimmed design).
 */
export const SUMMARY_BODY_CLASS = "flex min-h-[9.25rem] flex-col gap-3 sm:min-h-[10.25rem]";

export function SummaryFrame({
  children,
  busy = false,
  slot = "client-deliverables",
  action,
}: {
  children: ReactNode;
  busy?: boolean;
  slot?: string;
  /** The header's "Custom range" (v3.9; drawn, without a tap, by the skeleton). */
  action?: ReactNode;
}) {
  return (
    <section
      aria-labelledby={`${slot}-title`}
      aria-busy={busy || undefined}
      data-slot={slot}
      className="border-border bg-card shadow-raised flex min-w-0 flex-col gap-3 rounded-lg border px-4 py-3"
    >
      <div className="-my-1.5 flex min-h-11 flex-wrap items-center justify-between gap-x-3">
        <h2 id={`${slot}-title`} className="min-w-0 text-base font-semibold">
          Deliverables summary
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** The header's "Custom range": a view control that opens the range sheet (no history of its own). */
export const RANGE_LINK_CLASS =
  "text-primary focus-visible:ring-ring -mr-2 inline-flex min-h-11 items-center rounded-md px-2 text-sm font-medium outline-none focus-visible:ring-2 disabled:cursor-default";

/** The pager row: back, the period's words, forward (each arrow only where it leads somewhere). */
export function SummaryPager({
  label,
  previousLabel,
  nextLabel,
  onPrevious,
  onNext,
}: {
  label: ReactNode;
  previousLabel?: string;
  nextLabel?: string;
  onPrevious?: (() => void) | null;
  onNext?: (() => void) | null;
}) {
  const arrow =
    "text-muted-foreground hover:text-foreground focus-visible:ring-ring flex size-11 items-center justify-center rounded-md outline-none focus-visible:ring-2";
  return (
    <div className="flex min-h-11 items-center justify-between gap-2 md:justify-start">
      {onPrevious ? (
        // pending: none — a view control.
        <button
          type="button"
          aria-label={previousLabel}
          className={cn("pressable", arrow)}
          onClick={onPrevious}
        >
          <ChevronLeftIcon className="size-4" aria-hidden />
        </button>
      ) : (
        <span className="size-11" aria-hidden />
      )}
      <span className="text-sm font-medium" data-slot="summary-period-label">
        {label}
      </span>
      {onNext ? (
        // pending: none — a view control.
        <button
          type="button"
          aria-label={nextLabel}
          className={cn("pressable", arrow)}
          onClick={onNext}
        >
          <ChevronRightIcon className="size-4" aria-hidden />
        </button>
      ) : (
        // No month after this one: the arrow stays, dimmed (locked drawing, `.pager .off`).
        <span
          className="text-muted-foreground flex size-11 items-center justify-center opacity-30"
          aria-hidden
          data-slot="summary-next-off"
        >
          <ChevronRightIcon className="size-4" />
        </span>
      )}
    </div>
  );
}

/**
 * The body while it loads: the ring beside its four counts, the bar and the extras line, at their
 * sizes (the ring's own size at each width), so nothing moves when the figures arrive.
 */
export function SummaryBodySkeleton() {
  return (
    <div aria-hidden className={SUMMARY_BODY_CLASS}>
      <div className="flex flex-wrap items-center gap-3 sm:gap-4">
        <Skeleton className={cn("shrink-0 rounded-full", RING_SIZE)} />
        <div className={COMPACT_COUNTS}>
          {[0, 1, 2, 3].map((count) => (
            <div key={count} className="flex h-7 items-center">
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
        </div>
      </div>
      <Skeleton className="h-3 w-full rounded-full" />
    </div>
  );
}

/** The card's lower half while it loads: "By project" over two rows, then the two footer rows. */
/** A bar shaped like its words: it wraps where they wrap (the Projects tab's skeleton does so). */
const TEXT_BAR =
  "bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse";

export function SummaryMoreSkeleton() {
  return (
    <div aria-hidden className="flex flex-col">
      <span className="pb-1 text-sm font-semibold">By project</span>
      <div className="border-border -mx-4 border-t">
        {[0, 1].map((row) => (
          <div key={row} className={cn(PROJECT_ROW_CLASS, "border-border border-b")}>
            <span className="flex min-w-0 flex-col">
              <span className="flex h-5 items-center">
                <Skeleton className="h-4 w-36 max-w-full" />
              </span>
              <span className="flex h-4 items-center">
                <Skeleton className="h-3 w-24" />
              </span>
            </span>
            <Skeleton className="h-3 w-16 md:hidden" />
            <Skeleton className="col-span-2 h-2 w-full md:col-span-1" />
            <Skeleton className="hidden h-3 w-16 justify-self-end md:block" />
            <span className="hidden md:block" />
          </div>
        ))}
      </div>
      {/* The stuck and sent-back rows as text-shaped bars of their usual words and their short
          right labels (O1, owner 17 Dec 2026): one line on a phone, as the card's rows (cut there
          if they must), wrapping where they wrap from sm. */}
      {[
        { text: "Nothing stuck over 3 days", short: "Stuck", to: "Where work is stuck" },
        { text: "Not sent back this month", short: "Sent back", to: "Sent back" },
      ].map((row) => (
        <div
          key={row.short}
          className={cn(FOOT_ROW_CLASS, "border-border border-b last:border-b-0")}
        >
          <span className="min-w-0 flex-1 max-sm:truncate">
            <span className={TEXT_BAR}>{row.text}</span>
          </span>
          <span className="shrink-0 text-xs text-transparent select-none sm:hidden">
            {row.short}
          </span>
          <span className="hidden shrink-0 text-xs text-transparent select-none sm:inline">
            {row.to}
          </span>
          <span className="size-4 shrink-0" />
        </div>
      ))}
    </div>
  );
}

/**
 * A By project row (locked drawing, page 4): on a laptop the name and kind, the bar in the middle,
 * the key number, the arrow; on a phone the key beside the name and the bar under them.
 */
export const PROJECT_ROW_CLASS =
  "grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-2.5 text-sm md:grid-cols-[minmax(0,1fr)_12.5rem_7.5rem_1rem]";

/** A footer row of the card (stuck here, sent back): 44 px, full width, a link. */
export const FOOT_ROW_CLASS = "-mx-4 flex min-h-11 items-center gap-3 px-4 py-2 text-sm";
