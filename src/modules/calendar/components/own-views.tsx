"use client";

import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import type { ISODate } from "@/core/time";

import type { CalendarDay } from "../domain/calendar";
import { dayLabel } from "../domain/strips";
import { AllDayChips, DayDetail, eventLink } from "./day-detail";
import { Timeline, weekdayHeading } from "./timeline";

/**
 * A laptop's Week and Day of one's own work (the Crew's): the timeline, and beside the Day its panel. In
 * their own file, drawn by the server like the rest, so nothing moves, but outside what the page
 * loads first, which the Owner and Admins (who get `CrewViews`) share (ARCHITECTURE §19).
 */
export function OwnViews({
  part,
  days,
  today,
  openingHour,
  action,
  onSheet,
}: {
  part: "week" | "day";
  /** The week's days, or the one day. */
  days: CalendarDay[];
  today: ISODate;
  openingHour: number;
  /** The day's action, pinned at the foot of its timeline, under the hours' scroll. */
  action: ReactNode;
  /** Opens a day's sheet. */
  onSheet: (date: ISODate) => void;
}) {
  const allDay = (day: CalendarDay) => (
    <AllDayChips day={day} today={today} dueAsChip fitLeave onDue={() => onSheet(day.date)} />
  );
  if (part === "week")
    return (
      <Timeline
        days={days}
        today={today}
        openingHour={openingHour}
        header={(day) => {
          const heading = weekdayHeading(day.date);
          return (
            <button
              type="button"
              onClick={() => onSheet(day.date)}
              data-slot="calendar-week-day"
              data-date={day.date}
              aria-label={dayLabel(day, today)}
              className={cn(
                "pressable focus-visible:ring-ring hover:bg-muted flex w-full flex-col items-center rounded-md py-1 outline-none focus-visible:ring-2 focus-visible:ring-inset",
                day.date === today && "font-semibold",
              )}
            >
              <span className="text-muted-foreground text-xs uppercase">{heading.weekday}</span>
              <span
                className={cn(
                  "flex size-7 items-center justify-center rounded-full text-sm tabular-nums",
                  day.weeklyOff && "text-muted-foreground",
                  day.date === today && "bg-destructive-solid text-destructive-solid-foreground",
                )}
              >
                {heading.day}
              </span>
            </button>
          );
        }}
        allDay={allDay}
        eventLink={eventLink}
        laptop
        className="border-border rounded-lg border"
      />
    );
  const [shown] = days;
  if (!shown) return null;
  return (
    <div
      data-slot="calendar-day-view"
      className="grid min-h-0 min-w-0 flex-1 grid-cols-[minmax(0,1fr)_20rem] grid-rows-[minmax(0,1fr)] gap-4"
    >
      <Timeline
        days={[shown]}
        today={today}
        openingHour={openingHour}
        allDay={allDay}
        eventLink={eventLink}
        laptop
        footer={action}
        className="border-border rounded-lg border"
      />
      {/* The day's side panel: the timeline's height, its own scroll when the day is full. */}
      <div data-slot="calendar-day-side" className="min-h-0 min-w-0 overflow-y-auto">
        <DayDetail
          day={shown}
          today={today}
          action={null}
          timeline={false}
          headingId="calendar-laptop-day"
        />
      </div>
    </div>
  );
}
