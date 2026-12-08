import { cn } from "@/core/lib/utils";
import { Skeleton } from "@/core/ui/primitives/skeleton";

/**
 * A month as a day strip (v3.6 "Reports at a glance" part 2; the locked Reports design, 3 Dec 2026):
 * one cell a day, coloured by how the day went. The locked file's colours: worked green, a late
 * start amber, a half day half green and half grey, leave grey, absent red, not decided an amber
 * outline (a waiting half day the same with its top half green), a day off a thin outline, days still ahead faded, today outlined. A past working day
 * with nothing recorded keeps the plain track. Server-safe; the words are the caller's.
 */

export const DAY_STRIP_STATUSES = [
  "in",
  "late",
  "half",
  "leave",
  "absent",
  "waiting",
  "waiting_half",
  "off",
  "none",
  "ahead",
] as const;
export type DayStripStatus = (typeof DAY_STRIP_STATUSES)[number];

const WORKED = "bg-success/60";
const CELL: Record<DayStripStatus, string> = {
  in: WORKED,
  late: "bg-attention",
  half: "bg-[linear-gradient(180deg,color-mix(in_oklab,var(--success)_60%,transparent)_50%,color-mix(in_oklab,var(--neutral)_55%,transparent)_50%)]",
  leave: "bg-neutral/55",
  absent: "bg-danger",
  waiting: "border-attention border-2 bg-transparent",
  // Half not decided (corrected 3 Dec): the top half worked green inside the amber outline.
  waiting_half:
    "border-attention border-2 bg-[linear-gradient(180deg,color-mix(in_oklab,var(--success)_60%,transparent)_50%,transparent_50%)]",
  off: "border-border border bg-transparent",
  none: "bg-neutral-soft",
  ahead: "bg-neutral-soft opacity-45",
};

/**
 * The legend's swatches (seven, so a class each is fine). The strip's own cells are styled in
 * globals.css (`[data-day-strip] > i[data-status]`) with exactly these colours; keep them together.
 */
/** The legend's words, in the locked file's order (no "nothing recorded" or "ahead": plain track). */
export const DAY_STRIP_KEY: readonly [DayStripStatus, string][] = [
  ["in", "Worked"],
  ["late", "Late start"],
  ["half", "Half day"],
  ["leave", "Leave"],
  ["absent", "Absent"],
  ["waiting", "Not decided"],
  ["waiting_half", "Half not decided"],
  ["off", "Day off"],
];

/** The strip's grid: one column a day of the month, 2 px apart, 14 px tall cells. */
const GRID = "grid min-w-0 gap-0.5";

export function DayStrip({
  days,
  today,
  label,
  slot = "day-strip",
}: {
  days: readonly { date: string; status: DayStripStatus }[];
  /** Today's IST date: its cell is outlined. */
  today: string;
  /** What assistive tech reads ("Asha Rao: 2 late · 1 absent"). */
  label: string;
  slot?: string;
}) {
  return (
    <span
      role="img"
      aria-label={label}
      data-slot={slot}
      data-day-strip=""
      className={GRID}
      style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
    >
      {/* Bare cells, styled once in globals.css by `data-status` (a large team's month is
          thousands of cells: a class list on each doubled the Month report's HTML). */}
      {days.map((day) => (
        <i key={day.date} data-status={day.status} data-today={day.date === today || undefined} />
      ))}
    </span>
  );
}

/** The legend under a card of strips: a swatch and a word each, wrapping. */
export function DayStripLegend({ slot = "day-strip-key" }: { slot?: string }) {
  return (
    <ul className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs" data-slot={slot}>
      {DAY_STRIP_KEY.map(([status, label]) => (
        <li key={status} className="flex items-center gap-1.5">
          <span aria-hidden className={cn("size-2.5 rounded-none", CELL[status])} />
          {label}
        </li>
      ))}
    </ul>
  );
}

/** A strip while it reads: its 14 px line. */
export function DayStripSkeleton() {
  return <Skeleton aria-hidden className="h-3.5 w-full rounded-none" />;
}
