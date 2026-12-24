"use client";

import type { ReactNode } from "react";

import { ROLE_LABELS } from "@/core/lib/role-labels";
import { cn } from "@/core/lib/utils";
import type { ISODate } from "@/core/time";
import { markLive } from "@/core/ui/navigation/attributes";

import type { CalendarDay } from "../domain/calendar";
import { type CrewDay, hasCrew, shortDayName } from "../domain/crew";
import { dayLabel } from "../domain/strips";
import { CalmDay } from "./calm-day";
import { CrewLists } from "./crew-lists";

/**
 * The laptop's **Day** for the Owner and Admins (v6.0 "Admin calendar"; calmer since the owner's
 * approval of 22 Dec 2026, version 1), in place of the hour timeline: the week's seven days as pills
 * ("Mon 9", the day on screen solid; a click shows that day, view state, never history:
 * ARCHITECTURE §14.2 d), then two columns. **Left**, the day's lines (`CalmDay`): the toolbar above
 * already says the date, so nothing repeats it. **Right**, who booked whom, who is away and who is
 * free (`CrewLists`), with the day's action under them ("+ New task", outlined: the card's one action,
 * a trigger that opens a form with this day filled in). Where the two have no room side by side (a
 * narrow window, an upright tablet, large text) the card goes under the lines. The page scrolls;
 * nothing here has a scroll of its own.
 */
export function DayView({
  days,
  selected,
  today,
  crew,
  nameOf,
  filtered,
  action,
  onDay,
}: {
  /** The week of the day on screen, Monday first. */
  days: readonly CalendarDay[];
  selected: ISODate;
  today: ISODate;
  crew: CrewDay;
  /** First names (`crewNames`). */
  nameOf: (name: string) => string;
  /** Any filter is on. */
  filtered: boolean;
  /** "+ New task", or none (a past day). */
  action: ReactNode;
  onDay: (date: ISODate) => void;
}) {
  const day = days.find((entry) => entry.date === selected) ?? days[0];
  if (!day) return null;
  return (
    <div data-slot="calendar-day-view" className="flex min-w-0 flex-col gap-4">
      <ol
        aria-label="This week"
        data-slot="calendar-day-pills"
        className="grid grid-cols-7 gap-1.5"
      >
        {days.map((entry) => {
          const chosen = entry.date === selected;
          return (
            <li key={entry.date} className="min-w-0">
              <button
                type="button"
                onClick={() => onDay(entry.date)}
                ref={markLive}
                data-hold-tap={`pill:${entry.date}`}
                data-slot="calendar-day-pill"
                data-date={entry.date}
                aria-pressed={chosen}
                aria-current={entry.date === today ? "date" : undefined}
                aria-label={dayLabel(entry, today)}
                className={cn(
                  "pressable focus-visible:ring-ring flex min-h-8 w-full items-center justify-center rounded-lg px-1 text-xs whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
                  chosen
                    ? "bg-foreground text-background font-semibold"
                    : "bg-muted text-muted-foreground hover:text-foreground soft:border-button-line soft:bg-button-fill soft:border",
                  !chosen && entry.date === today && "text-foreground font-semibold",
                )}
              >
                {shortDayName(entry.date)}
              </button>
            </li>
          );
        })}
      </ol>
      <div className="flex min-w-0 flex-wrap items-start gap-6">
        <div className="min-w-0 flex-1 basis-72">
          <CalmDay
            day={day}
            today={today}
            crew={crew}
            nameOf={nameOf}
            filtered={filtered}
            layout="laptop"
            headingId="calendar-laptop-day"
          />
        </div>
        {hasCrew(crew) || action ? (
          <aside
            aria-label={ROLE_LABELS.staff}
            data-slot="calendar-people-card"
            className="border-border bg-card shadow-raised flex w-80 max-w-full shrink-0 flex-col gap-4 rounded-xl border p-4 xl:w-88"
          >
            <CrewLists
              crew={crew}
              nameOf={nameOf}
              dayOff={day.weeklyOff ? "Weekly off" : day.holiday}
            />
            {action}
          </aside>
        ) : null}
      </div>
    </div>
  );
}
