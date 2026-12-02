import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { Skeleton } from "@/core/ui/primitives/skeleton";

/**
 * The parts of the Owner's client deliverable summary (owner 30 Nov 2026) that the live section
 * (`ClientDeliverablesSummary`) and its skeleton (`ClientDeliverablesSkeleton`) share, so the
 * skeleton traces the section exactly: the card, its heading, the Week · Month · Custom switch,
 * the period's line, and the body's ring, counts and bar. Server-safe (no hooks): the skeleton draws them on
 * the server with nothing to tap.
 */

export const SUMMARY_KINDS = [
  { kind: "week", label: "Week" },
  { kind: "month", label: "Month" },
  { kind: "custom", label: "Custom" },
] as const;

export type SummaryKind = (typeof SUMMARY_KINDS)[number]["kind"];

/**
 * The summary body's box: headline, bar, key and the extras line; the empty state and the
 * skeleton keep its height, so nothing below moves (owner 30 Nov 2026, the trimmed design).
 */
export const SUMMARY_BODY_CLASS = "flex min-h-[7.5rem] flex-col gap-3 sm:min-h-[8.5rem]";

export function SummaryFrame({
  children,
  busy = false,
  slot = "client-deliverables",
}: {
  children: ReactNode;
  busy?: boolean;
  slot?: string;
}) {
  return (
    <section
      aria-labelledby={`${slot}-title`}
      aria-busy={busy || undefined}
      data-slot={slot}
      className="border-border bg-card shadow-raised flex min-w-0 flex-col gap-3 rounded-lg border px-4 py-3"
    >
      <h2 id={`${slot}-title`} className="text-muted-foreground text-xs font-medium">
        Deliverables summary
      </h2>
      {children}
    </section>
  );
}

/** Week · Month · Custom: a view control (it saves nothing and adds no history, §14.2 d). */
export function SummarySwitch({
  chosen,
  onChoose,
}: {
  chosen: SummaryKind;
  onChoose?: (kind: SummaryKind) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Summary period"
      data-slot="summary-period"
      className="bg-muted grid grid-cols-3 gap-1 rounded-lg p-1 md:inline-grid md:w-80"
    >
      {SUMMARY_KINDS.map(({ kind, label }) => (
        // pending: none — a view control: it changes what the summary shows, saves nothing.
        <button
          key={kind}
          type="button"
          aria-pressed={chosen === kind}
          disabled={onChoose === undefined}
          onClick={onChoose ? () => onChoose(kind) : undefined}
          className={cn(
            "pressable focus-visible:ring-ring flex min-h-11 items-center justify-center rounded-md px-2 text-center text-sm font-medium outline-none select-none focus-visible:ring-2 disabled:cursor-default",
            chosen === kind
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground active:bg-background/60",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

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
        <span className="size-11" aria-hidden />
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
        <Skeleton className="size-24 shrink-0 rounded-full sm:size-28" />
        <div className="grid min-w-0 flex-1 basis-48 grid-cols-[repeat(auto-fit,minmax(min(100%,6rem),1fr))] gap-x-2 gap-y-1.5 sm:gap-x-3.5">
          {[0, 1, 2, 3].map((count) => (
            <div key={count} className="flex h-7 items-center">
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
        </div>
      </div>
      <Skeleton className="h-3 w-full rounded-full" />
      <div className="flex h-4 items-center">
        <Skeleton className="h-3 w-56 max-w-full" />
      </div>
    </div>
  );
}
