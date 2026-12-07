import { cn } from "@/core/lib/utils";
import { formatIST, istDayStart } from "@/core/time";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import type { DayStripStatus } from "./day-strip";
import { ViewLink } from "./view-link";

/**
 * A month as a calendar (v3.12; the locked Reports design, "A person's month"): Monday first, one
 * cell a day, each coloured by how the day went (the day strip's states, softer so the words read)
 * and saying it in a word: "In", "Leave", "Absent", "Off", or a late start's clock time. Cells are
 * 44 px or more and their text 12 px. A cell may open a view (`href`, a `ViewLink`: it replaces the
 * entry, ARCHITECTURE §14.2 d). Server-safe; the words are the caller's.
 */

export type CalendarDay = {
  date: string;
  status: DayStripStatus;
  /** The cell's word under the date ("In", "10:42"); empty for a day still ahead. */
  word: string;
};

const CELL: Record<DayStripStatus, string> = {
  in: "bg-success/20",
  late: "bg-attention/25",
  half: "bg-[linear-gradient(180deg,color-mix(in_oklab,var(--success)_22%,transparent)_50%,var(--neutral-soft)_50%)]",
  leave: "bg-neutral-soft",
  absent: "bg-danger/25",
  waiting: "border-attention border-2",
  waiting_half:
    "border-attention border-2 bg-[linear-gradient(180deg,color-mix(in_oklab,var(--success)_22%,transparent)_50%,transparent_50%)]",
  off: "border-border border",
  none: "bg-muted/50",
  ahead: "",
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export const CALENDAR_GRID = "grid grid-cols-7 gap-1";
export const CALENDAR_CELL =
  "flex min-h-14 min-w-0 flex-col items-start justify-between rounded-md px-1.5 py-1 text-xs leading-tight";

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
  /** Where a cell leads (the same view for every day), or none. */
  href?: string;
  slot?: string;
}) {
  const blanks = days[0] ? leadingBlanks(days[0].date) : 0;
  return (
    <div data-slot={slot} aria-label={label} role="group" className="flex flex-col gap-1">
      <div aria-hidden className={cn(CALENDAR_GRID, "text-muted-foreground text-xs")}>
        {WEEKDAYS.map((day) => (
          <span key={day} className="px-1.5">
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
                  "min-w-0 break-words",
                  day.status === "late" ? "tabular-nums" : "text-muted-foreground",
                )}
              >
                {day.word}
              </span>
            </>
          );
          const className = cn(
            CALENDAR_CELL,
            CELL[day.status],
            day.status === "ahead" && "text-muted-foreground",
            day.date === today && "ring-foreground ring-2 ring-inset",
          );
          const name = `${formatIST(istDayStart(day.date), "EEE d MMM")}: ${day.word || "ahead"}`;
          return (
            <li key={day.date} data-status={day.status} data-date={day.date} className="min-w-0">
              {href && day.status !== "ahead" ? (
                <ViewLink
                  href={href}
                  scroll={false}
                  aria-label={name}
                  className={cn(
                    className,
                    "focus-visible:ring-ring outline-none focus-visible:ring-2 active:opacity-80",
                  )}
                >
                  {body}
                </ViewLink>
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
    <div aria-hidden className="flex flex-col gap-1" data-slot="loading-day-calendar">
      <div className={cn(CALENDAR_GRID, "text-muted-foreground text-xs")}>
        {WEEKDAYS.map((day) => (
          <span key={day} className="px-1.5">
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
