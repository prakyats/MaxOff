import { cn } from "@/core/lib/utils";
import { formatIST, istDayStart } from "@/core/time";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import type { DayStripStatus } from "./day-strip";
import { DrillLink } from "./drill-link";

/**
 * A month as a calendar (v3.12; the locked Reports design, "A person's month"): Monday first, one
 * cell a day, each coloured by how the day went (the day strip's states, softer so the words read)
 * and saying it in a word: "In", "Leave", "Absent", "Off", or a late start's clock time. Cells are
 * 44 px or more and their text 12 px. A cell may open its day (`href`, a `DrillLink`: a drill-down that
 * pushes an entry, ARCHITECTURE §14.2 b; owner walk, 8 Dec). Server-safe; the words are the caller's.
 */

export type CalendarDay = {
  date: string;
  status: DayStripStatus;
  /** The cell's word under the date ("In", "10:42"); empty for a day still ahead. */
  word: string;
};

// The locked file's `.cal7` cells: every cell a 1 px border on the card, its fill by state
// (worked green 22 %, late amber 28 %, absent red 30 %, leave neutral), not decided an amber
// outline, a day off and the days ahead plain (ahead faded).
const CELL: Record<DayStripStatus, string> = {
  in: "bg-success/[0.22]",
  late: "bg-attention/[0.28]",
  half: "bg-[linear-gradient(180deg,color-mix(in_oklab,var(--success)_22%,transparent)_50%,var(--neutral-soft)_50%)]",
  leave: "bg-neutral-soft",
  absent: "bg-danger/30",
  waiting: "border-attention border-2",
  waiting_half:
    "border-attention border-2 bg-[linear-gradient(180deg,color-mix(in_oklab,var(--success)_22%,transparent)_50%,transparent_50%)]",
  // v3.15 M2 (owner, 10 Dec 2026): a day off is muted like the other days nobody works, never
  // brighter than a working day's cell.
  off: "bg-muted/50 text-muted-foreground",
  none: "bg-card",
  // v7.2 (owner 23 Dec 2026): 35 % was too faint to read; at 60 % the number is over 4.5:1.
  ahead: "bg-transparent opacity-60",
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export const CALENDAR_GRID = "grid grid-cols-7 gap-1";
const CALENDAR_BLEED = "-mx-3 flex flex-col gap-1";
// Owner, 8 Dec: 12 px words with tight lines; 64 px cells at every width, so a two-line "Not
// decided" sits at the bottom, clear of the number.
export const CALENDAR_CELL =
  "border-border flex min-h-16 min-w-0 flex-col items-start justify-between rounded-md border px-0.5 py-1 text-xs leading-none lg:px-2 lg:py-1.5";

/** How many blank cells come before the 1st (Monday first). */
export function leadingBlanks(firstDate: string): number {
  // ISO weekday of the IST date: 1 Monday … 7 Sunday.
  return Number(formatIST(istDayStart(firstDate), "i")) - 1;
}

export function DayCalendar({
  days,
  today,
  label,
  href,
  slot = "day-calendar",
}: {
  days: readonly CalendarDay[];
  today: string;
  label: string;
  /** Where a day's cell leads, or none. */
  href?: (date: string) => string;
  slot?: string;
}) {
  const blanks = days[0] ? leadingBlanks(days[0].date) : 0;
  return (
    <div
      data-slot={slot}
      aria-label={label}
      role="group"
      // The locked file's `.cal7.bleed`: 12 px into the card's padding each side, so a phone's
      // cells are 44 px wide.
      className={CALENDAR_BLEED}
    >
      <div aria-hidden className={cn(CALENDAR_GRID, "text-muted-foreground text-xs")}>
        {WEEKDAYS.map((day) => (
          <span key={day} className="text-center">
            {day}
          </span>
        ))}
      </div>
      <ol className={CALENDAR_GRID}>
        {Array.from({ length: blanks }, (_, index) => (
          <li key={`blank-${index}`} aria-hidden />
        ))}
        {days.map((day) => {
          const body = (
            <>
              <span className="font-medium tabular-nums">{Number(day.date.slice(8))}</span>
              <span
                className={cn(
                  // Owner-approved exception to the 12 px minimum (8 Dec 2026): a day cell's word
                  // is 10 px on phones, so "Not decided" fits on two lines and "Absent" on one in
                  // a 44 px cell; 12 px from `sm` up. Words never break mid-word.
                  // eslint-disable-next-line maxoff/design-tokens -- owner-approved 10 px exception (8 Dec 2026)
                  "max-w-full min-w-0 text-[10px] sm:text-xs",
                  day.status === "late"
                    ? "tabular-nums"
                    : day.status === "in"
                      ? "text-day-in"
                      : "text-muted-foreground",
                )}
              >
                {day.word}
              </span>
            </>
          );
          const className = cn(
            CALENDAR_CELL,
            CELL[day.status],
            day.date === today && "border-foreground",
          );
          const name = `${formatIST(istDayStart(day.date), "EEE d MMM")}: ${day.word || "ahead"}`;
          return (
            <li key={day.date} data-status={day.status} data-date={day.date} className="min-w-0">
              {href && day.status !== "ahead" ? (
                <DrillLink
                  href={href(day.date)}
                  aria-label={name}
                  className={cn(
                    className,
                    "focus-visible:ring-ring outline-none focus-visible:ring-2 active:opacity-80",
                  )}
                >
                  {body}
                </DrillLink>
              ) : (
                <span className={className} aria-label={name}>
                  {body}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** The calendar while it reads: the weekday row and 35 cells, the page's boxes exactly. */
export function DayCalendarSkeleton() {
  return (
    <div aria-hidden className={CALENDAR_BLEED} data-slot="loading-day-calendar">
      <div className={cn(CALENDAR_GRID, "text-muted-foreground text-xs")}>
        {WEEKDAYS.map((day) => (
          <span key={day} className="text-center">
            {day}
          </span>
        ))}
      </div>
      <div className={CALENDAR_GRID}>
        {Array.from({ length: 35 }, (_, index) => (
          <Skeleton key={index} className={cn(CALENDAR_CELL, "rounded-md")} />
        ))}
      </div>
    </div>
  );
}
