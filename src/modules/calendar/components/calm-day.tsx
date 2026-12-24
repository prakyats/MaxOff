"use client";

import { ROLE_LABELS } from "@/core/lib/role-labels";
import { cn } from "@/core/lib/utils";
import type { ISODate } from "@/core/time";

import {
  type CalendarDay,
  dayHeading,
  EMPTY_DAY,
  NO_MATCH,
  NOTHING_OF_YOURS,
} from "../domain/calendar";
import { type CrewDay, crewSaysSomething, dayLines } from "../domain/crew";
import { agendaEvents } from "../domain/laptop";
import { ClientItemsList } from "./client-items-list";
import { CrewLists } from "./crew-lists";
import { AllDayChips } from "./day-detail";
import { DayLines } from "./day-lines";

/**
 * The Owner's and Admins' day (the calm Calendar, owner 22 Dec 2026, the approved day in version 1),
 * on the laptop's Day, on the phone under its month, and in the pop-up a day of the month or the week opens
 * (owner 23 Dec 2026): no hour timeline, no headings over what a line
 * already says. The holiday or the weekly off; the day's lines (`DayLines`: when, what, who, then what
 * is due); "Client work · n"; then, on the phone, who booked whom, who is away and who is free
 * (`CrewLists`). The laptop's Day draws those in a card beside this (`DayView`), and its toolbar
 * already says the date, so the heading is the phone's; the pop-up has its own title. The laptop's pop-up is
 * narrow, so a task there is two lines, with its client after the people.
 */
export function CalmDay({
  day,
  today,
  crew,
  nameOf,
  filtered,
  layout,
  popup = false,
  headingId,
}: {
  day: CalendarDay;
  today: ISODate;
  crew: CrewDay;
  /** First names (`crewNames`). */
  nameOf: (name: string) => string;
  /** Any filter is on: an empty day is the filter's. */
  filtered: boolean;
  layout: "phone" | "laptop";
  /** In the day's pop-up (`DaySheet`): its title says the day, and the people are under the lines. */
  popup?: boolean;
  headingId: string;
}) {
  const titled = layout === "phone" && !popup;
  // Who booked whom, who is away and who is free: under the day, but for the laptop's Day.
  const lists = layout === "phone" || popup;
  // Every booking is in the lists beside or under this: one no event says is no line here. Two at the
  // same time stand as they do on the month.
  const lines = dayLines({ events: agendaEvents(day) }, crew, { every: false, nameOf });
  // Leave is said once, in the lists, asked or approved.
  const off = day.holiday !== null || day.weeklyOff;
  const empty = lines.length + day.due.length + day.items.length === 0;
  // "Nothing on this day." never stands beside someone away or asking for leave (owner's walk, 19 Dec
  // 2026). The lists right under this (a phone, the pop-up) say it, so it says none of the three while they say anything;
  // the laptop's stand in a card beside it, so this column says whose day is empty and is never blank.
  const nothing = !crewSaysSomething(crew)
    ? filtered
      ? NO_MATCH
      : EMPTY_DAY
    : lists
      ? null
      : filtered
        ? NO_MATCH
        : NOTHING_OF_YOURS;
  return (
    <section
      aria-labelledby={titled ? headingId : undefined}
      aria-label={titled ? undefined : dayHeading(day.date, today)}
      data-slot="calendar-detail"
      data-date={day.date}
      className="flex min-w-0 flex-col gap-3"
    >
      {titled ? (
        <h2 id={headingId} data-slot="calendar-day-title" className="text-sm font-semibold">
          {dayHeading(day.date, today)}
        </h2>
      ) : null}
      {off ? (
        <div data-slot="calendar-all-day" className="flex flex-wrap items-center gap-1.5">
          <AllDayChips day={{ ...day, leave: [] }} today={today} dueAsChip={false} events={false} />
        </div>
      ) : null}
      {empty && !off && nothing ? (
        <p data-slot="calendar-empty-day" className="text-muted-foreground text-sm">
          {nothing}
        </p>
      ) : null}
      <DayLines
        day={day}
        lines={lines}
        today={today}
        nameOf={nameOf}
        short={popup && layout === "laptop"}
      />
      {day.items.length > 0 ? (
        <ClientItemsList
          items={day.items}
          headingId={`${headingId}-items`}
          late={day.date < today}
        />
      ) : null}
      {lists ? (
        <section
          aria-label={ROLE_LABELS.staff}
          className={cn((lines.length > 0 || day.due.length > 0) && "px-4 pt-1")}
        >
          <CrewLists
            crew={crew}
            nameOf={nameOf}
            dayOff={day.weeklyOff ? "Weekly off" : day.holiday}
            dayOffSaidAbove={off}
            counted={popup}
          />
        </section>
      ) : null}
    </section>
  );
}
