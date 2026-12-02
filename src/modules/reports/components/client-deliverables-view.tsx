import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import type { BoardBar } from "../domain/owner-reports";

/**
 * The parts of the Owner's client deliverable summary (owner 30 Nov 2026) that the live section
 * (`ClientDeliverablesSummary`) and its skeleton (`ClientDeliverablesSkeleton`) share, so the
 * skeleton traces the section exactly: the card, its heading, the Week · Month · Custom switch,
 * the period's line, the bar and the lines. Server-safe (no hooks): the skeleton draws them on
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
export const SUMMARY_BODY_CLASS = "flex min-h-[7.5rem] flex-col gap-3";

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
 * The period's planned deliverables as one bar of five parts that add up to it, in the owner's
 * order (1 Dec 2026): done (green), overdue (red, the only red on the card: the colour rule), no
 * date (amber, never red), on track (neutral) and on hold (a lighter neutral). `label` is what
 * assistive tech reads.
 */
export function SummaryBar({
  bar,
  label,
  className,
}: {
  bar: BoardBar;
  label: string;
  className?: string;
}) {
  return (
    <div
      role="img"
      aria-label={label}
      data-slot="summary-bar"
      className={cn("bg-neutral-soft flex h-2.5 w-full overflow-hidden rounded-full", className)}
    >
      <span className="bg-success h-full" style={{ width: `${bar.done}%` }} data-part="done" />
      <span className="bg-danger h-full" style={{ width: `${bar.overdue}%` }} data-part="overdue" />
      <span
        className="bg-attention h-full"
        style={{ width: `${bar.noDate}%` }}
        data-part="no-date"
      />
      <span
        className="bg-neutral/40 h-full"
        style={{ width: `${bar.onTrack}%` }}
        data-part="on-track"
      />
      <span className="bg-neutral/15 h-full" style={{ width: `${bar.held}%` }} data-part="held" />
    </div>
  );
}

/** The key under the bar: each part with its count (the counts add up to the planned). */
export function SummaryKey({
  done,
  overdue,
  noDate,
  onTrack,
  held,
}: {
  done: number;
  overdue: number;
  noDate: number;
  onTrack: number;
  held: number;
}) {
  const item = "flex items-center gap-1.5";
  return (
    <ul
      className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs"
      data-slot="summary-key"
    >
      <li className={item}>
        <span aria-hidden className="bg-success size-2 rounded-full" />
        {done} done
      </li>
      {overdue > 0 ? (
        <li className={cn(item, "text-danger")}>
          <span aria-hidden className="bg-danger size-2 rounded-full" />
          {overdue} overdue
        </li>
      ) : null}
      {noDate > 0 ? (
        <li className={cn(item, "text-attention")} data-part="no-date">
          <span aria-hidden className="bg-attention size-2 rounded-full" />
          {noDate} no date
        </li>
      ) : null}
      <li className={item}>
        <span aria-hidden className="bg-neutral/40 size-2 rounded-full" />
        {onTrack} on track
      </li>
      {held > 0 ? (
        <li className={item}>
          <span aria-hidden className="bg-neutral/15 size-2 rounded-full" />
          {held} on hold
        </li>
      ) : null}
    </ul>
  );
}

/** The body while it loads: the headline, the bar, the key and the extras line, at their heights. */
export function SummaryBodySkeleton() {
  return (
    <div aria-hidden className={SUMMARY_BODY_CLASS}>
      <div className="flex min-h-8 items-center">
        <Skeleton className="h-6 w-40" />
      </div>
      <Skeleton className="h-2.5 w-full rounded-full" />
      <div className="flex h-4 items-center gap-4">
        <Skeleton className="h-3 w-14" />
        <Skeleton className="h-3 w-16" />
        <Skeleton className="h-3 w-16" />
      </div>
      <div className="flex h-4 items-center">
        <Skeleton className="h-3 w-56 max-w-full" />
      </div>
    </div>
  );
}
