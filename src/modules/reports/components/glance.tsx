import type { ReactNode } from "react";

import { ghostText } from "@/core/lib/ghost-text";
import { cn } from "@/core/lib/utils";
import { GlanceBar, GlanceRing, RING_SIZE } from "@/core/ui/composites/glance";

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

export { RING_SIZE };

/** Client work's line over both views (`TeamStrip`) and its skeleton: a phone gives each fact a line. */
export const TEAM_LINE = "gap-x-6 text-sm max-md:flex-col";
/**
 * The line and the words under it. With a long name for the period before ("the week of 7 Dec") the
 * line takes one or two lines on a laptop, as its figures fall: there the two together keep the place
 * of three, loading or not, and what is spare stays under the words, never between them.
 */
export const teamStrip = (prior: string): string =>
  cn("flex min-w-0 flex-col gap-1.5", prior.length > 10 && "md:max-[85rem]:min-h-16");

/** The deliverables' ring: the done count big inside it and "of 16" small under it. */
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
    <GlanceRing
      value={value}
      slot="done-ring"
      label={planned === 0 ? "Nothing planned" : `${done} of ${planned} done (${value}%)`}
      className={className}
    >
      <span className="text-xl leading-none font-semibold tabular-nums sm:text-2xl">{done}</span>
      <span className="text-muted-foreground text-xs leading-none tabular-nums">of {planned}</span>
    </GlanceRing>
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
 * (grey) and on hold (hatched); they add up to the planned.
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
    <GlanceBar
      slot={slot}
      label={label}
      className={className}
      parts={PARTS.map(([part, fill]) => ({ part, share: bar[part], fill }))}
    />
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
      {/* The number and its word stay on one line ("5 Overdue"); only `extra` wraps. */}
      <span className="inline-flex items-baseline gap-1.5 whitespace-nowrap sm:gap-2">
        <strong
          className={cn(
            "text-right text-lg font-semibold tabular-nums sm:min-w-[1.4em] sm:text-xl",
            value > 0 && tone ? TONE_TEXT[tone] : undefined,
          )}
        >
          {value}
        </strong>
        <span className="text-muted-foreground">{label}</span>
      </span>
      {extra}
    </div>
  );
}

/** The ring's four open parts, in the owner's order (the ring itself is the fifth: done). */
/**
 * The By Admin card's counts: a 2×2 grid beside the ring on a phone (owner 2 Dec 2026: one band), one
 * column where two of 5.5rem do not fit (large system text: the counts lay over each other, 23 Dec
 * 2026), as many columns as fit from `sm` up.
 */
export const ADMIN_COUNTS =
  "grid min-w-0 flex-1 basis-48 grid-cols-[repeat(auto-fit,minmax(min(100%,max(5.5rem,calc(50%-0.5rem))),1fr))] items-start gap-x-2 gap-y-1.5 sm:grid-cols-[repeat(auto-fit,minmax(min(100%,6rem),1fr))] sm:gap-x-3.5";

/** A jump-list line: dot, name, bar, done/planned; 44 px tall. Also drawn by the skeleton. */
export const JUMP_ROW_CLASS =
  "focus-visible:ring-ring grid min-h-11 w-full grid-cols-[0.5rem_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2.5 px-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset";

/** The same two columns at every width, never more, and one at large text. */
export const COMPACT_COUNTS =
  "grid min-w-0 max-w-sm flex-1 basis-48 grid-cols-[repeat(auto-fit,minmax(min(100%,max(5.5rem,calc(50%-0.5rem))),1fr))] items-start gap-x-2 gap-y-1.5 sm:gap-x-3.5";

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
  actionLine,
  caption,
}: {
  facts: BoardFacts;
  /** v3.7 the landing's Work card: the line over the track ("56% of working days gone · 48% done"). */
  caption?: string | undefined;
  /**
   * v3.4 (owner 2 Dec 2026): the By Admin card's next action at the line's end. The pace words
   * ("On pace", "2 a day to finish") are gone everywhere: the owner found them unhelpful.
   */
  action?: ReactNode;
  /** The By Admin card's next action, on its own line under "n not done" (null: an empty line). */
  actionLine?: ReactNode;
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
      {caption ? (
        <p className="text-muted-foreground mb-1 text-xs" data-slot="month-clock-caption">
          {caption}
        </p>
      ) : null}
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
      {/* The By Admin card's next action on its own line under it (locked drawing, page 3),
          a 24 px line (the action link's 44 px target less its -my-2.5) even when there is none, so the card keeps its height. */}
      {actionLine !== undefined ? (
        <p className="mt-2 flex min-h-6 items-center text-sm" data-slot="month-clock-action">
          {actionLine}
        </p>
      ) : null}
    </div>
  );
}

/**
 * A skeleton's unseen words (advisor, 8 Dec 2026): the real line's room, every character an "x"
 * (`ghostText`), on a pulsing neutral block, so a loading line wraps where the real one does and
 * carries no fact.
 */
export function GhostWords({ text, className }: { text: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse",
        className,
      )}
    >
      {ghostText(text)}
    </span>
  );
}
