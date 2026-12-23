"use client";

import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { OverlayLink } from "@/core/ui/composites/overlay-link";
import { formatTime, type ISODate } from "@/core/time";

import {
  type CalendarDay,
  type CalendarScope,
  dayHeading,
  type DueItem,
  EMPTY_DAY,
  type EventItem,
} from "../domain/calendar";
import { besideCrew, type CrewDay, crewSaysSomething, nothingBesideCrew } from "../domain/crew";
import { agendaEvents, agendaTime } from "../domain/laptop";
import { DoneTick, HeldWord, TypeDot } from "./calendar-chip";
import { ClientItemsList } from "./client-items-list";
import { CrewSections } from "./crew-sections";
import { AllDayChips, eventLink } from "./day-detail";

/**
 * The Owner's and Admins' day in the **phone's day sheet**, opened from the month (v6.0 "Admin
 * calendar", the approved sample `PhoneDay`): no hour timeline. The holiday, the weekly off and any
 * leave still **requested** as chips (approved leave is said once, in the Crew's "On leave"); the
 * events and what is due as one list, "Your tasks · n" for an Admin and "Tasks · n" for the Owner,
 * each row opening its task; "Client work · n"; then the Crew (`CrewSections`). A row is the type's dot
 * and the title, then the time and the people under it. **It stays exactly as it is until the Soft
 * look** (owner, 22 Dec 2026: "don't change the pop-up"); the Day and the phone's own day are `CalmDay`.
 */

const LIST =
  "border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border";
const ROW =
  "focus-visible:ring-ring flex min-h-14 items-start gap-3 px-4 py-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset md:min-h-11 md:items-baseline";
/** The time: under the title on a phone, the row's first column from `md` up. */
const TIME = "tabular-nums md:order-1 md:w-36 md:shrink-0 md:text-sm";
const DOT = "mt-1.5 size-2 md:order-2 md:mt-0";
const WORDS = "flex min-w-0 flex-1 flex-col gap-0.5 md:contents";
const TITLE = "min-w-0 font-medium break-words md:order-3 md:flex-1";
const UNDER =
  "text-muted-foreground flex min-w-0 flex-wrap gap-x-2 text-xs break-words md:contents md:text-sm";
const WHO = "min-w-0 md:order-4 md:max-w-[40%] md:text-right";
const CHEVRON = "text-muted-foreground mt-0.5 size-4 shrink-0 self-center md:order-6 md:mt-0";

/** Up to two names, else the count ("3 people"): the row's second line stays one line (owner's walk). */
function peopleWords(people: readonly string[]): string {
  return people.length > 2 ? `${people.length} people` : people.join(", ");
}

/**
 * An event on two lines (owner's walk, 19 Dec 2026: the title was squeezed into a narrow column and
 * wrapped into eleven lines): the title takes the row's width, at most two lines; under it, muted,
 * the place, the client and the people. On a laptop the time is the first column; on a phone it
 * leads the muted line and the place has a muted line of its own, never brighter than the title.
 */
function EventRow({ event }: { event: EventItem }) {
  const people = peopleWords(event.people);
  const time = agendaTime(event.startAt, event.endAt);
  const laptopLine = [event.location, event.clientName, people].filter(Boolean).join(" · ");
  const phoneLine = [time, event.clientName, people].filter(Boolean).join(" · ");
  // The row's own width decides the time's place (owner's recheck, 20 Dec 2026): a time column
  // only when the row is wide; a narrower row (the laptop Day beside its Crew card at 1100, 1024)
  // puts the time above a full-width title, never a squeezed title column.
  return (
    <li className="@container">
      {eventLink(
        event,
        <>
          <span
            data-slot="calendar-event-time"
            className="hidden w-36 shrink-0 tabular-nums @lg:block"
          >
            {time}
          </span>
          {event.completed ? (
            <DoneTick className="mt-1 shrink-0" />
          ) : (
            <TypeDot color={event.color} className="mt-1.5 size-2 shrink-0" />
          )}
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span
              data-slot="calendar-event-time-above"
              className="text-muted-foreground hidden text-xs tabular-nums md:@max-lg:block"
            >
              {time}
            </span>
            <span
              data-slot="calendar-event-title"
              title={event.title}
              className="line-clamp-2 min-w-0 font-medium break-words"
            >
              {event.title}
            </span>
            <span className="text-muted-foreground min-w-0 text-xs break-words md:hidden">
              {phoneLine}
            </span>
            {event.location ? (
              <span className="text-muted-foreground min-w-0 text-xs break-words md:hidden">
                {event.location}
              </span>
            ) : null}
            {laptopLine ? (
              <span className="text-muted-foreground hidden min-w-0 text-sm break-words md:block">
                {laptopLine}
              </span>
            ) : null}
          </span>
          <ChevronRightIcon
            className="text-muted-foreground size-4 shrink-0 self-center"
            aria-hidden
          />
        </>,
        cn(
          "focus-visible:ring-ring flex min-h-14 items-start gap-3 px-4 py-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset md:min-h-11",
          event.completed && "text-muted-foreground",
        ),
        {},
      )}
    </li>
  );
}

function DueRow({ item, overdue }: { item: DueItem; overdue: boolean }) {
  return (
    <li>
      <OverlayLink
        href={`/tasks/${item.id}`}
        data-slot="calendar-due"
        data-task={item.id}
        data-tone={overdue && !item.held ? "overdue" : "due"}
        className={ROW}
      >
        <TypeDot color={item.color} className={DOT} />
        <span className={WORDS}>
          <span className={TITLE}>{item.title}</span>
          <span className={UNDER}>
            <span
              className={cn(TIME, overdue && !item.held ? "text-danger" : "md:text-foreground")}
            >
              {formatTime(item.dueAt)}
            </span>
            <span className={WHO}>{item.owner}</span>
          </span>
        </span>
        {item.held ? <HeldWord className="md:order-5" /> : null}
        <ChevronRightIcon className={CHEVRON} aria-hidden />
      </OverlayLink>
    </li>
  );
}

function Title({ id, slot, children }: { id: string; slot: string; children: ReactNode }) {
  return (
    <h3 id={id} data-slot={slot} className="text-sm font-semibold">
      {children}
    </h3>
  );
}

const count = (n: number) => <span className="text-muted-foreground font-medium">· {n}</span>;

export function CrewDayBody({
  day,
  today,
  scope,
  crew,
  headingId,
}: {
  day: CalendarDay;
  today: ISODate;
  scope: CalendarScope;
  /** The Crew under the day. */
  crew: CrewDay;
  headingId: string;
}) {
  const events = agendaEvents(day);
  const overdue = day.date < today;
  // Approved leave is the Crew's "On leave"; a request still waiting keeps its chip.
  const shown = besideCrew(day);
  const chips = day.holiday !== null || day.weeklyOff || shown.leave.length > 0;
  const tasks = events.length + day.due.length;
  return (
    <section
      // The sheet's title says the day.
      aria-label={dayHeading(day.date, today)}
      data-slot="calendar-detail"
      data-date={day.date}
      className="flex min-w-0 flex-col gap-3"
    >
      {nothingBesideCrew(day) && !crewSaysSomething(crew) ? (
        <p data-slot="calendar-empty-day" className="text-muted-foreground text-sm">
          {EMPTY_DAY}
        </p>
      ) : null}
      {chips ? (
        <div data-slot="calendar-all-day" className="flex flex-wrap items-center gap-1.5">
          <AllDayChips day={shown} today={today} dueAsChip={false} events={false} avatars />
        </div>
      ) : null}
      {tasks > 0 ? (
        <section
          aria-labelledby={`${headingId}-tasks`}
          data-slot="calendar-tasks"
          className="flex flex-col gap-2"
        >
          <Title id={`${headingId}-tasks`} slot="calendar-tasks-title">
            {scope === "admin" ? "Your tasks" : "Tasks"} {count(tasks)}
          </Title>
          <ul className={LIST}>
            {events.map((event) => (
              <EventRow key={event.id} event={event} />
            ))}
            {day.due.map((item) => (
              <DueRow key={item.id} item={item} overdue={overdue} />
            ))}
          </ul>
        </section>
      ) : null}
      {day.items.length > 0 ? (
        <ClientItemsList items={day.items} headingId={`${headingId}-items`} late={overdue} />
      ) : null}
      <CrewSections
        crew={crew}
        look="phone"
        headingId={`${headingId}-people`}
        dayOff={day.weeklyOff ? "Weekly off" : day.holiday}
        dayOffSaidAbove={chips}
      />
    </section>
  );
}
