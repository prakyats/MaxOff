"use client";

import { ChevronRightIcon, ListChecksIcon } from "lucide-react";
import type { ReactNode } from "react";

import { bookingTime } from "@/core/lib/booking-words";
import { cn } from "@/core/lib/utils";
import { formatTime, type ISODate } from "@/core/time";
import { LeaveWaiting } from "@/core/ui/composites/leave-waiting";
import { OverlayLink } from "@/core/ui/composites/overlay-link";

import { type CalendarDay, EMPTY_DAY, isEmptyDay } from "../domain/calendar";
import {
  type CrewDay,
  crewSaysSomething,
  EVERYONE_AVAILABLE,
  everyoneAvailable,
  leaveName,
  wholeTime,
} from "../domain/crew";
import { agendaEvents, agendaTime } from "../domain/laptop";
import { DoneTick, DueIcon, TypeDot } from "./calendar-chip";
import { ClientItemsList } from "./client-items-list";
import { AllDayChips, eventLink } from "./day-detail";

/**
 * The day opened from the laptop's month, in the Soft look (owner, 24 Dec 2026: "Yes, with your
 * picks"); `DayAgenda` stays everywhere else. Everything the pop-up said, in the approved Day's way:
 * the work on the left (when, what, who and for whom), the people on the right (who is busy, on what,
 * when and who booked them; on leave; free). One column when a side has nothing to say, for the Crew
 * and on a narrow window.
 */

const SHEET =
  "border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border";
const LINE =
  "hover:bg-muted/60 focus-visible:ring-ring flex min-w-0 items-start gap-3 px-3.5 py-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset";

function Title({
  id,
  slot,
  n,
  children,
}: {
  id: string;
  slot: string;
  n: number;
  children: ReactNode;
}) {
  return (
    <h3 id={id} data-slot={slot} className="flex items-center gap-1.5 text-sm font-semibold">
      {slot === "calendar-tasks-title" ? (
        <ListChecksIcon className="text-muted-foreground size-4" aria-hidden />
      ) : null}
      {children} <span className="text-muted-foreground font-medium">· {n}</span>
    </h3>
  );
}

/** One line of the day's work: when, its kind's dot, the name, and who and for whom under it. */
function Words({
  when,
  tone,
  dot,
  title,
  under,
  held = false,
}: {
  when: ReactNode;
  tone?: string;
  dot: ReactNode;
  title: string;
  under: string;
  held?: boolean;
}) {
  return (
    <>
      <span className={cn("flex w-32 shrink-0 items-center gap-1 leading-5 tabular-nums", tone)}>
        {when}
      </span>
      <span className="flex h-5 shrink-0 items-center">{dot}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span data-slot="calendar-event-title" className="leading-5 font-medium break-words">
          {title}
          {held ? <span className="text-attention"> · On hold</span> : null}
        </span>
        {under ? <span className="text-muted-foreground text-xs break-words">{under}</span> : null}
      </span>
      <ChevronRightIcon className="text-muted-foreground size-4 shrink-0 self-center" aria-hidden />
    </>
  );
}

/** A name in a running line: its last word keeps the hourglass and the comma, so neither starts a line. */
function Name({ says, waiting, last }: { says: string; waiting: boolean; last: boolean }) {
  const at = says.lastIndexOf(" ") + 1;
  return (
    <>
      {says.slice(0, at)}
      <span className="whitespace-nowrap">
        {says.slice(at)}
        {waiting ? <LeaveWaiting /> : null}
        {last ? null : ","}
      </span>
      {last ? null : " "}
    </>
  );
}

export const hasTwoParts = (day: CalendarDay, crew: CrewDay): boolean =>
  day.events.length + day.due.length + day.items.length > 0 &&
  crewSaysSomething(crew) &&
  !everyoneAvailable(crew);

export function DaySoft({
  day,
  today,
  crew,
  twoParts,
}: {
  day: CalendarDay;
  today: ISODate;
  crew: CrewDay | null;
  twoParts: boolean;
}) {
  const id = `day-${day.date}`;
  const events = agendaEvents(day);
  // For the Owner and Admins leave is said once, among the people; the Crew have their own as a label.
  const shown = crew ? { ...day, leave: [] } : day;
  const chips = day.holiday !== null || day.weeklyOff || shown.leave.length > 0;
  const tone = day.date < today ? "overdue" : "due";
  const work = day.events.length + day.due.length;
  const available = crew !== null && everyoneAvailable(crew);
  const nothing = crew
    ? work + day.items.length === 0 && !chips && !crewSaysSomething(crew)
    : isEmptyDay(day);
  // Someone who has asked stands with who is away, with the amber hourglass (owner, 22 Dec 2026).
  const away = crew
    ? [
        {
          slot: "calendar-on-leave",
          label: "On leave",
          people: [
            ...crew.onLeave.map((person) => ({
              id: person.memberId,
              says: leaveName(person),
              waiting: person.waiting === true,
            })),
            ...crew.requested.map((person) => ({
              id: person.memberId,
              says: person.name,
              waiting: true,
            })),
          ],
        },
        {
          slot: "calendar-free",
          label: "Free",
          people: crew.free.map((person) => ({
            id: person.memberId,
            says: person.name,
            waiting: false,
          })),
        },
      ].filter((list) => list.people.length > 0)
    : [];
  return (
    <section
      aria-label="The day"
      data-slot="calendar-agenda"
      data-date={day.date}
      className="flex min-w-0 flex-col gap-4"
    >
      {nothing ? (
        <p data-slot="calendar-empty-day" className="text-muted-foreground text-sm">
          {EMPTY_DAY}
        </p>
      ) : null}
      {chips ? (
        <div
          data-slot="calendar-all-day"
          className="flex flex-wrap items-center gap-1.5 [contain:inline-size]"
        >
          <AllDayChips day={shown} today={today} dueAsChip={false} events={false} avatars />
        </div>
      ) : null}
      <div
        className={cn(
          "grid min-w-0 gap-4 empty:hidden",
          // Below 1152 px 60 % of the screen is too narrow for both: the people go under the work.
          twoParts && "min-[72rem]:grid-cols-[auto_auto]",
        )}
      >
        {work + day.items.length > 0 ? (
          <div className="flex min-w-0 flex-col gap-4">
            {work > 0 ? (
              <section aria-labelledby={`${id}-tasks`} className="flex min-w-0 flex-col gap-2">
                <Title id={`${id}-tasks`} slot="calendar-tasks-title" n={work}>
                  Tasks
                </Title>
                <ul data-slot="calendar-events" className={SHEET}>
                  {events.map((event) => (
                    <li key={event.id} className="min-w-0">
                      {eventLink(
                        event,
                        <Words
                          // As Busy beside it says it; the Crew's day has no Busy, and says the start alone.
                          when={wholeTime(
                            crew ? bookingTime(event) : agendaTime(event.startAt, event.endAt),
                          )}
                          dot={
                            event.completed ? (
                              <DoneTick />
                            ) : (
                              <TypeDot color={event.color} className="size-2" />
                            )
                          }
                          title={event.title}
                          under={[event.people.join(", "), event.clientName]
                            .filter(Boolean)
                            .join(" · ")}
                        />,
                        cn(LINE, event.completed && "opacity-60"),
                        {},
                      )}
                    </li>
                  ))}
                  {day.due.map((item) => {
                    const itemTone = item.held ? "due" : tone;
                    return (
                      <li key={item.id} className="min-w-0">
                        <OverlayLink
                          href={`/tasks/${item.id}`}
                          data-slot="calendar-due"
                          data-task={item.id}
                          data-tone={itemTone}
                          data-held={item.held ? "" : undefined}
                          className={LINE}
                        >
                          <Words
                            when={
                              <>
                                <DueIcon tone={itemTone} />
                                <span className="whitespace-nowrap">
                                  Due {formatTime(item.dueAt)}
                                </span>
                              </>
                            }
                            tone={itemTone === "overdue" ? "text-danger" : "text-attention"}
                            dot={<TypeDot color={item.color} className="size-2" />}
                            title={item.title}
                            under={item.owner}
                            held={item.held === true}
                          />
                        </OverlayLink>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}
            {day.items.length > 0 ? (
              <ClientItemsList
                items={day.items}
                headingId={`${id}-items`}
                late={day.date < today}
              />
            ) : null}
          </div>
        ) : null}
        {crew && !available && crewSaysSomething(crew) ? (
          <div className="flex min-w-60 flex-col gap-4">
            {crew.busy.length > 0 ? (
              <section
                aria-labelledby={`${id}-busy`}
                data-slot="calendar-bookings"
                className="flex min-w-0 flex-col gap-2"
              >
                <Title id={`${id}-busy`} slot="calendar-bookings-title" n={crew.busy.length}>
                  Busy
                </Title>
                <ul className={SHEET}>
                  {crew.busy.map((row, index) => (
                    <li
                      key={`${row.memberId}-${index}`}
                      data-slot="calendar-booking"
                      data-member={row.memberId}
                      className="flex min-w-0 flex-col gap-0.5 px-3.5 py-2.5"
                    >
                      <span className="flex min-w-0 items-baseline justify-between gap-3 text-sm leading-5">
                        <span
                          data-slot="calendar-booking-who"
                          className="min-w-0 font-medium break-words"
                        >
                          {row.name}
                        </span>
                        <span data-slot="calendar-booking-when" className="shrink-0 tabular-nums">
                          {wholeTime(row.when)}
                        </span>
                      </span>
                      <span className="text-muted-foreground flex min-w-0 items-baseline gap-1.5 text-xs">
                        <TypeDot color={row.color} className="size-1.5 shrink-0" />
                        <span className="min-w-0 break-words">
                          {row.typeName}
                          {row.bookedBy ? (
                            <>
                              {" · "}
                              <span data-slot="calendar-booking-by" className="text-foreground">
                                {row.bookedBy}
                              </span>
                            </>
                          ) : null}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {away.length > 0 ? (
              // Its long list of names wraps and never widens the window.
              <dl
                data-slot="calendar-away-free"
                className={cn(SHEET, "text-sm [contain:inline-size]")}
              >
                {away.map((list) => (
                  <div
                    key={list.slot}
                    data-slot={list.slot}
                    className="flex min-w-0 flex-col gap-0.5 px-3.5 py-2.5"
                  >
                    <dt className="text-muted-foreground text-xs">{list.label}</dt>
                    <dd className="min-w-0 break-words">
                      {/* One running line of names, and a list to a screen reader, as on the Day. */}
                      <ul className="inline">
                        {list.people.map((person, index) => (
                          <li
                            key={person.id}
                            data-slot={person.waiting ? "calendar-leave-requested" : undefined}
                            className="inline"
                          >
                            <Name
                              says={person.says}
                              waiting={person.waiting}
                              last={index === list.people.length - 1}
                            />
                          </li>
                        ))}
                      </ul>
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </div>
        ) : null}
      </div>
      {available && !(chips && (day.weeklyOff || day.holiday !== null)) ? (
        <p data-slot="calendar-everyone-available" className="text-muted-foreground text-sm">
          {EVERYONE_AVAILABLE}
        </p>
      ) : null}
    </section>
  );
}
