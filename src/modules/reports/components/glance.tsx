import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";

import { type BoardBar, type BoardFacts, percentOf, type Tone } from "../domain/owner-reports";

/**
 * Reports at a glance (owner 1–2 Dec 2026, `docs/design/reports-at-a-glance-sample.html`): one
 * visual language for the progress of a whole. A ring "done of N", the four open parts with their
 * counts, and the bar of all five parts that adds up to N; rows of lists carry the same bar small.
 * Used by the By Admin cards, the Reports brief and the client page's Deliverables summary.
 * Colour rule (DESIGN.md): red only for overdue, amber for no date, never decorative. No hooks, so
 * server and client components both draw them.
 */

export const TONE_TEXT: Record<Tone, string> = {
  good: "text-success",
  warn: "text-attention",
  bad: "text-danger",
  quiet: "text-muted-foreground",
};

/**
 * The ring's size (owner 2 Dec 2026): 88 px on a phone so it shares one band with its four counts,
 * 112 px from `sm` up. Shared with the skeletons that trace it.
 */
export const RING_SIZE = "size-[5.5rem] sm:size-28";

/** The ring's circle: radius and stroke in its 100-unit box (the label keeps clear of the stroke). */
const RING_R = 44;
const RING_STROKE = 8;

/**
 * The ring: the share done, the done count big inside it and "of 16" small under it (owner 2 Dec
 * 2026: the label never touches the stroke, at any width or text size; "done" is in the name).
 */
export function DoneRing({
  done,
  planned,
  className,
}: {
  done: number;
  planned: number;
  className?: string;
}) {
  const value = percentOf(done, planned) ?? 0;
  return (
    <div
      role="img"
      aria-label={planned === 0 ? "Nothing planned" : `${done} of ${planned} done (${value}%)`}
      data-slot="done-ring"
      className={cn("relative shrink-0", RING_SIZE, className)}
    >
      <svg viewBox="0 0 100 100" aria-hidden className="size-full -rotate-90">
        <circle
          cx="50"
          cy="50"
          r={RING_R}
          fill="none"
          strokeWidth={RING_STROKE}
          className="stroke-neutral-soft"
        />
        <circle
          cx="50"
          cy="50"
          r={RING_R}
          fill="none"
          strokeWidth={RING_STROKE}
          pathLength={100}
          strokeDasharray={`${value} ${100 - value}`}
          strokeLinecap={value > 0 && value < 100 ? "round" : "butt"}
          className="stroke-success"
          data-slot="done-ring-stroke"
        />
      </svg>
      <span className="absolute inset-0 grid place-content-center text-center">
        <span
          aria-hidden
          data-slot="done-ring-label"
          className="flex flex-col items-center gap-0.5 leading-none"
        >
          <span className="text-xl leading-none font-semibold tabular-nums sm:text-2xl">
            {done}
          </span>
          <span className="text-muted-foreground text-xs leading-none tabular-nums">
            of {planned}
          </span>
        </span>
      </span>
    </div>
  );
}

const PARTS: readonly [keyof BoardBar, string][] = [
  ["done", "bg-success"],
  ["overdue", "bg-danger"],
  ["noDate", "bg-attention"],
  ["onTrack", "bg-neutral/40"],
  ["held", "held-stripes"],
];

/**
 * The five parts in the owner's order, done (green), overdue (red), no date (amber), on track
 * (grey) and on hold (hatched), with a hair of space between them; they add up to the planned.
 */
export function PartsBar({
  bar,
  label,
  className,
  slot = "parts-bar",
}: {
  bar: BoardBar;
  label?: string;
  className?: string;
  slot?: string;
}) {
  return (
    <div
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-slot={slot}
      className={cn("bg-neutral-soft flex w-full gap-px overflow-hidden rounded-full", className)}
    >
      {PARTS.map(([part, tone]) =>
        bar[part] > 0 ? (
          <span
            key={part}
            data-part={part}
            className={cn("h-full", tone)}
            style={{ width: `${bar[part]}%` }}
          />
        ) : null,
      )}
    </div>
  );
}

/** One open part beside the ring: its swatch, its count (toned only when above zero), its name. */
export function PartCount({
  label,
  value,
  swatch,
  tone,
  part,
  extra,
}: {
  label: string;
  value: number;
  swatch: string;
  tone?: Tone;
  part: keyof BoardBar;
  /** v3.4: words after the label on their own line when they don't fit ("· 16 from earlier"). */
  extra?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 items-baseline gap-1.5 text-sm sm:gap-2",
        extra ? "flex-wrap gap-y-0" : "whitespace-nowrap",
      )}
      data-slot="admin-card-count"
      data-part={part}
    >
      <span aria-hidden className={cn("size-2.5 shrink-0 self-center rounded-sm", swatch)} />
      <strong
        className={cn(
          "text-right text-lg font-semibold tabular-nums sm:min-w-[1.4em] sm:text-xl",
          value > 0 && tone ? TONE_TEXT[tone] : undefined,
        )}
      >
        {value}
      </strong>
      <span className="text-muted-foreground whitespace-nowrap">{label}</span>
      {extra}
    </div>
  );
}

/** The ring's four open parts, in the owner's order (the ring itself is the fifth: done). */
/**
 * The By Admin card's counts: a 2×2 grid beside the ring on a phone (owner 2 Dec 2026: one band),
 * as many columns as fit from `sm` up.
 */
export const ADMIN_COUNTS =
  "grid min-w-0 flex-1 basis-48 grid-cols-[repeat(2,minmax(0,1fr))] items-start gap-x-2 gap-y-1.5 sm:grid-cols-[repeat(auto-fit,minmax(min(100%,6rem),1fr))] sm:gap-x-3.5";

export const COMPACT_COUNTS =
  "grid min-w-0 max-w-sm flex-1 basis-48 grid-cols-[repeat(2,minmax(0,1fr))] items-start gap-x-2 gap-y-1.5 sm:gap-x-3.5";

export function PartCounts({
  overdue,
  noDate,
  onTrack,
  held,
  compact = false,
  overdueEarlier = 0,
}: {
  overdue: number;
  noDate: number;
  onTrack: number;
  held: number;
  /**
   * v3.4 (the By Admin card): overdue from earlier periods beside the period's own, in red, so a
   * Behind status is always explained on the card.
   */
  overdueEarlier?: number;
  /** Two columns at every width (the brief, the client page): never spread across a laptop. */
  compact?: boolean;
}) {
  return (
    <div className={compact ? COMPACT_COUNTS : ADMIN_COUNTS} data-slot="admin-card-counts">
      <PartCount
        part="overdue"
        label="Overdue"
        value={overdue}
        swatch="bg-danger"
        tone="bad"
        extra={
          overdueEarlier > 0 ? (
            <span className="text-danger font-medium whitespace-nowrap" data-slot="overdue-earlier">
              · {overdueEarlier} from earlier
            </span>
          ) : undefined
        }
      />
      <PartCount part="noDate" label="No date" value={noDate} swatch="bg-attention" tone="warn" />
      <PartCount part="onTrack" label="On track" value={onTrack} swatch="bg-neutral/40" />
      <PartCount part="held" label="On hold" value={held} swatch="held-stripes" />
    </div>
  );
}

/** What assistive tech reads for the adding-up bar. */
export function partsLabel(facts: {
  done: number;
  overdue: number;
  noDate: number;
  onTrack: number;
  held: number;
}): string {
  return `${facts.done} done, ${facts.overdue} overdue, ${facts.noDate} no date, ${facts.onTrack} on track, ${facts.held} on hold`;
}

/**
 * The month clock (owner 1 Dec 2026): a track of the period gone with a mark at the share done,
 * then what is not done and the pace. The track only while the period runs.
 */
export function MonthClock({
  facts,
  share,
  daysLeft,
  clockWords,
  action,
}: {
  facts: BoardFacts;
  /**
   * v3.4 (owner 2 Dec 2026): the By Admin card's next action at the line's end. The pace words
   * ("On pace", "2 a day to finish") are gone everywhere: the owner found them unhelpful.
   */
  action?: ReactNode;
  /** The share of the period gone (0–100). */
  share: number;
  /** Days left in the period counting today; null once it has ended (no pace then). */
  daysLeft: number | null;
  /** "this month", "at month end". */
  clockWords: string;
}) {
  const open = facts.planned - facts.done - facts.held;
  return (
    <div data-slot="month-clock">
      {daysLeft !== null ? (
        <div aria-hidden className="bg-neutral-soft relative mb-1.5 h-1.5 rounded-full">
          <span
            className="bg-neutral/40 absolute inset-y-0 left-0 rounded-full"
            style={{ width: `${share}%` }}
          />
          <span
            className="bg-foreground absolute -top-1 h-3.5 w-[3px] rounded-sm"
            style={{ left: `calc(${percentOf(facts.done, facts.planned) ?? 0}% - 1px)` }}
          />
        </div>
      ) : null}
      <p className="flex flex-wrap justify-between gap-2 text-sm">
        <span>
          <b className="font-semibold">{open} not done</b> {clockWords}
        </span>
        {action}
      </p>
    </div>
  );
}
