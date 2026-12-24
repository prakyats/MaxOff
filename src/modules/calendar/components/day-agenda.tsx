"use client";

import { ClockIcon } from "lucide-react";

import { cn } from "@/core/lib/utils";
import { OverlayLink } from "@/core/ui/composites/overlay-link";
import { formatTime, type ISODate } from "@/core/time";

import { type CalendarDay, dueLate, EMPTY_DAY, isEmptyDay } from "../domain/calendar";
import { agendaEvents, agendaTime } from "../domain/laptop";
import { DoneTick, DUE_TONE, DueIcon, TypeDot, typeTint } from "./calendar-chip";
import { AllDayChips, eventLink } from "./day-detail";

/**
 * The Crew's day in the laptop's popup (a Month day, a Week heading or a "Due · N"; the owner's
 * 2026-10-08 laptop changes to decision 25 D): no timeline, a compact agenda. The holiday, the
 * weekly off and leave on one line; the events in time order, one chip each in the month's look
 * (PP-calendar-8, V5b: `calendar-chip`, title first, "Brand reel · 11:49 am – 3:49 pm · Asha, Ravi ·
 * Acme"), each opening its task; "Due · N" and its tasks as amber chips (red overdue). Every line in full,
 * wrapped: the month's chips are cut to one line, the popup is where they are read whole. The dialog pins the
 * day's buttons in its footer and scrolls this body only when the day is very full. The Owner and Admins have
 * `CalmDay` there.
 */
export function DayAgenda({ day, today }: { day: CalendarDay; today: ISODate }) {
  const events = agendaEvents(day);
  const hasAllDay = day.holiday !== null || day.weeklyOff || day.leave.length > 0;
  return (
    <section
      aria-label="The day"
      data-slot="calendar-agenda"
      data-date={day.date}
      className="flex min-w-0 flex-col gap-3"
    >
      {isEmptyDay(day) ? (
        <p data-slot="calendar-empty-day" className="text-muted-foreground text-sm">
          {EMPTY_DAY}
        </p>
      ) : null}
      {hasAllDay ? (
        <div data-slot="calendar-all-day" className="flex flex-wrap items-center gap-1.5">
          {/* Each person's photo beside their leave, as the day sheet's (V5b-D, #89). */}
          <AllDayChips day={day} today={today} dueAsChip={false} events={false} avatars />
        </div>
      ) : null}
      {events.length > 0 ? (
        <ul aria-label="Events" data-slot="calendar-agenda-events" className="flex flex-col gap-1">
          {events.map((event) => (
            <li key={event.id} className="min-w-0">
              {eventLink(
                event,
                <>
                  {event.completed ? <DoneTick /> : <TypeDot color={event.color} />}
                  <span className="min-w-0 break-words">
                    <span className="font-medium">{event.title}</span>
                    {" · "}
                    <span className="tabular-nums">{agendaTime(event.startAt, event.endAt)}</span>
                    {event.people.length > 0 ? <span> · {event.people.join(", ")}</span> : null}
                    {event.clientName ? <span> · {event.clientName}</span> : null}
                  </span>
                </>,
                cn(
                  "focus-visible:ring-ring flex min-h-9 items-center gap-1.5 rounded-md px-2 py-1 text-sm outline-none hover:brightness-95 focus-visible:ring-2",
                  event.completed && "opacity-60",
                ),
                typeTint(event.color),
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {day.due.length > 0 ? (
        <section
          aria-labelledby={`agenda-${day.date}-due`}
          data-slot="calendar-due-list"
          className="flex flex-col gap-1"
        >
          <h3
            id={`agenda-${day.date}-due`}
            className="flex items-center gap-1.5 text-sm font-semibold"
          >
            <ClockIcon className="text-muted-foreground size-4" aria-hidden />
            Due · {day.due.length}
          </h3>
          <ul className="flex flex-col gap-1">
            {day.due.map((item) => {
              const tone = dueLate(item, day.date, today) ? "overdue" : "due";
              return (
                <li key={item.id} className="min-w-0">
                  <OverlayLink
                    href={`/tasks/${item.id}`}
                    data-slot="calendar-due"
                    data-task={item.id}
                    data-tone={tone}
                    data-held={item.held ? "" : undefined}
                    className={cn(
                      "focus-visible:ring-ring flex min-h-9 items-center gap-1.5 rounded-md px-2 py-1 text-sm outline-none hover:brightness-95 focus-visible:ring-2",
                      DUE_TONE[tone],
                    )}
                  >
                    <TypeDot color={item.color} />
                    <DueIcon tone={tone} />
                    <span className="min-w-0 break-words">
                      <span className="font-medium">{item.title}</span>
                      <span className="tabular-nums"> · {formatTime(item.dueAt)}</span>
                      <span> · {item.owner}</span>
                      {item.held ? <span className="font-medium"> · On hold</span> : null}
                    </span>
                  </OverlayLink>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </section>
  );
}
