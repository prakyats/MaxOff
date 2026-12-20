import { bookingTime } from "@/core/lib/booking-words";
import { addISTDays, formatIST, type ISODate, istDayStart } from "@/core/time";

import type { EventTask } from "./dashboards";
import type { TaskListRow } from "./lists";
import { isFinal } from "./task";

/**
 * The Tasks tab's "Upcoming shoots and visits" (v6.5; plan unit 11; the approved sample S2, 19 Dec
 * 2026), for Admins and the Crew only (the Owner's Tasks get no section): the open event tasks the
 * viewer sees whose event is from today to six days ahead, soonest first, each once ("Open tasks"
 * and the Crew's lists leave them out); today's stay until done; no deadline on its rows. RLS
 * decides which tasks a viewer gets at all: the Crew only their own. Pure (ADR-0011).
 */

/** Today plus the next six days (Q2). */
export const UPCOMING_EVENT_DAYS = 6;

/** People named on a row before "+2". */
const PEOPLE_NAMED = 2;

export type UpcomingEvent = { row: TaskListRow; event: EventTask };

/** The last day the section looks at. */
export function upcomingEventsUntil(today: ISODate): ISODate {
  return addISTDays(today, UPCOMING_EVENT_DAYS);
}

function startOf(event: EventTask): number {
  return event.eventStartAt ? Date.parse(event.eventStartAt) : Number.NEGATIVE_INFINITY;
}

/**
 * The open event tasks among `rows` (the list's own read, so a row's state and hold are the
 * list's) with an event from `today` to six days ahead: by day, an all-day event before a timed
 * one, then by start and title. A held task stays (its row says "On hold").
 */
export function upcomingEvents(
  events: readonly EventTask[],
  rows: readonly TaskListRow[],
  today: ISODate,
): UpcomingEvent[] {
  const until = upcomingEventsUntil(today);
  const open = new Map(rows.filter((row) => !isFinal(row.state)).map((row) => [row.id, row]));
  return events
    .filter((event) => event.eventDate >= today && event.eventDate <= until)
    .flatMap((event) => {
      const row = open.get(event.id);
      return row ? [{ row, event }] : [];
    })
    .sort(
      (a, b) =>
        a.event.eventDate.localeCompare(b.event.eventDate) ||
        startOf(a.event) - startOf(b.event) ||
        a.row.title.localeCompare(b.row.title),
    );
}

/** The ids the other lists leave out (Q3). */
export function upcomingIds(upcoming: readonly UpcomingEvent[]): Set<string> {
  return new Set(upcoming.map((item) => item.row.id));
}

/**
 * "Today · 11:00 am – 1:00 pm · Coastal Cafe", "Tomorrow · All day", "Mon 21 Dec · 10:00 am –
 * 11:00 am": an event task's day, time and place (the approved sample S2, 19 Dec 2026), on the
 * Upcoming rows and, for every role, in place of "Due …" on its normal task rows. An empty place is
 * left out (the owner's empty-field rule).
 */
export function upcomingWhen(event: EventTask, today: ISODate): string {
  const day =
    event.eventDate === today
      ? "Today"
      : event.eventDate === addISTDays(today, 1)
        ? "Tomorrow"
        : formatIST(istDayStart(event.eventDate), "EEE d MMM");
  const time = bookingTime({ startAt: event.eventStartAt, endAt: event.eventEndAt });
  const place = event.location?.trim();
  return [day, time, place].filter(Boolean).join(" · ");
}

/**
 * "PShetty, Kiran +2": the people on it, the primary owner first, the viewer as `nameOf` says
 * ("you"); null with nobody on it.
 */
export function upcomingPeople(event: EventTask, nameOf: (id: string) => string): string | null {
  if (event.assigneeIds.length === 0) return null;
  const ids = [...event.assigneeIds].sort(
    (a, b) => Number(b === event.primaryOwnerId) - Number(a === event.primaryOwnerId),
  );
  const named = ids.slice(0, PEOPLE_NAMED).map(nameOf).join(", ");
  const more = ids.length - PEOPLE_NAMED;
  return more > 0 ? `${named} +${more}` : named;
}
