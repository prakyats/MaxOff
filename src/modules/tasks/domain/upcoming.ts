import { bookingTime } from "@/core/lib/booking-words";
import {
  addISTDays,
  formatIST,
  formatTime,
  type ISODate,
  istDayStart,
  toISTDate,
} from "@/core/time";

import type { EventTask } from "./dashboards";
import type { MyGroup, MyTaskItem, TaskListRow } from "./lists";
import { activeAssignees, isFinal } from "./task";
import { eventWindow } from "./warnings";

/**
 * The Tasks tab's "Upcoming shoots and visits" (v6.5; plan unit 11; the approved sample S2, 19 Dec
 * 2026), for Admins and the Crew only (the Owner's Tasks get no section): the open event tasks the
 * viewer sees whose event is from today to six days ahead, soonest first, each once ("Open tasks"
 * and the Crew's lists leave them out, and an Admin's leaves out what is under Needs you,
 * `upcomingBesides`); today's stay until done; no deadline on its rows. RLS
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

/**
 * A list row's event as the section reads it, from the row's own read (the event columns ride in
 * the list read: no read more); null for a task with no event.
 */
export function eventOf(row: TaskListRow): EventTask | null {
  if (!row.event) return null;
  return {
    id: row.id,
    title: row.title,
    state: row.state,
    eventDate: row.event.date,
    eventStartAt: row.event.startAt,
    eventEndAt: row.event.endAt,
    location: row.event.location,
    clientId: row.clientId,
    taskTypeId: row.taskTypeId,
    primaryOwnerId: row.primaryOwnerId,
    assigneeIds: activeAssignees(row.assignees).map((assignee) => assignee.memberId),
  };
}

/** "Upcoming shoots and visits" from the list's own rows (`upcomingEvents` over their events). */
export function upcomingFromRows(rows: readonly TaskListRow[], today: ISODate): UpcomingEvent[] {
  return upcomingEvents(
    rows.flatMap((row) => {
      const event = eventOf(row);
      return event ? [event] : [];
    }),
    rows,
    today,
  );
}

/**
 * An event task's deadline **when it is not the event's end** (set by hand: the shoot is over at 4, the
 * footage is due at 6), said after the event's time: "due 6 pm" on the event's own day, else "due
 * today, 6 pm", "due tomorrow, 6 pm", "due Thu 24 Dec, 6 pm". Null when the event says it (an all-day
 * event: any time that day), and for a task with no event.
 */
export function dueBesideEvent(
  row: Pick<TaskListRow, "dueAt" | "event">,
  today: ISODate,
): string | null {
  const { dueAt, event } = row;
  if (!event) return null;
  const day = toISTDate(dueAt);
  const window = eventWindow(event.startAt, event.endAt);
  if (window ? Date.parse(window.endAt) === Date.parse(dueAt) : day === event.date) return null;
  const time = formatTime(dueAt);
  return day === event.date ? `due ${time}` : `due ${dayWords(day, today).inline}, ${time}`;
}

/**
 * What leads an event task's row in place of "Due …" (S2), on Today, My Day and Tasks: its day and time,
 * and its deadline when that is another moment (`dueBesideEvent`), "Mon 21 Dec · 2 – 4 pm · due today,
 * 6 pm"; undefined for any other task. `place`: My Day's and Tasks' rows say where too; an Admin's Today
 * leaves it out (they set it).
 */
export function eventDayTime(
  row: TaskListRow,
  today: ISODate,
  { place = false }: { place?: boolean } = {},
): string | undefined {
  const event = eventOf(row);
  if (!event) return undefined;
  return [
    upcomingWhen({ ...event, location: null }, today),
    dueBesideEvent(row, today),
    place ? event.location?.trim() : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * An Upcoming row's one line: "Today · 2 – 4 pm · Riverside Cafe · Ravi Kumar" (day, time, place,
 * people; an empty part left out), the deadline only when it is not the event's end.
 */
export function upcomingLine(
  item: UpcomingEvent,
  today: ISODate,
  nameOf: (id: string) => string,
): string {
  const when = eventDayTime(item.row, today, { place: true }) ?? upcomingWhen(item.event, today);
  return [when, upcomingPeople(item.event, nameOf)].filter(Boolean).join(" · ");
}

/**
 * An Admin's section without the shoots and visits that need them, late or not noted (`needs`: the ids
 * under Needs you). A task stands once (owner, 22 Dec 2026, in place of v6.5's "under Needs you too");
 * once it needs nobody it is here again. The Crew's keep theirs: they note a shoot under "Not noted"
 * (`withoutUpcoming`).
 */
export function upcomingBesides(
  upcoming: readonly UpcomingEvent[],
  needs: ReadonlySet<string>,
): UpcomingEvent[] {
  return upcoming.filter((item) => !needs.has(item.row.id));
}

/**
 * The Crew's "My tasks" groups without the shoots and visits Upcoming already lists (Q3), except
 * "Not noted": they note them there (the owner, 19 Dec 2026). "With the reviewers" is a count that
 * opens All tasks on its filter, never a list of rows, so it keeps them.
 */
export function withoutUpcoming(
  groups: Readonly<Record<MyGroup, MyTaskItem[]>>,
  onUpcoming: ReadonlySet<string>,
): Record<MyGroup, MyTaskItem[]> {
  const keep = (group: MyGroup) =>
    group === "not_noted" || group === "with_reviewers"
      ? groups[group]
      : groups[group].filter((item) => !onUpcoming.has(item.row.id));
  return {
    not_noted: keep("not_noted"),
    changes_requested: keep("changes_requested"),
    overdue: keep("overdue"),
    due_today: keep("due_today"),
    upcoming: keep("upcoming"),
    with_reviewers: keep("with_reviewers"),
  };
}

/** The ids the other lists leave out (Q3). */
export function upcomingIds(upcoming: readonly UpcomingEvent[]): Set<string> {
  return new Set(upcoming.map((item) => item.row.id));
}

/** A day's words: "Today", "Tomorrow" or "Thu 24 Dec", and the same inside a sentence. */
export function dayWords(date: ISODate, today: ISODate): { alone: string; inline: string } {
  if (date === today) return { alone: "Today", inline: "today" };
  if (date === addISTDays(today, 1)) return { alone: "Tomorrow", inline: "tomorrow" };
  const words = formatIST(istDayStart(date), "EEE d MMM");
  return { alone: words, inline: words };
}

/** An event's day and time: "Today · 11 am – 1 pm", "Tomorrow · All day", "Mon 21 Dec · 10 am – 11 am". */
export function eventWhen(
  event: Pick<EventTask, "eventDate" | "eventStartAt" | "eventEndAt">,
  today: ISODate,
): string {
  const time = bookingTime({ startAt: event.eventStartAt, endAt: event.eventEndAt });
  return `${dayWords(event.eventDate, today).alone} · ${time}`;
}

/**
 * "Today · 11:00 am – 1:00 pm · Coastal Cafe": an event task's day, time and place (the approved
 * sample S2, 19 Dec 2026), on the Upcoming rows and, for every role, in place of "Due …" on its
 * normal task rows. An empty place is left out (the owner's empty-field rule).
 */
export function upcomingWhen(event: EventTask, today: ISODate): string {
  return [eventWhen(event, today), event.location?.trim()].filter(Boolean).join(" · ");
}

/**
 * "PShetty, Kiran +2": the people on it, the primary owner first, the viewer as `nameOf` says
 * ("you"); null with nobody on it.
 */
export function upcomingPeople(event: EventTask, nameOf: (id: string) => string): string | null {
  return namedPeople(
    [...event.assigneeIds].sort(
      (a, b) => Number(b === event.primaryOwnerId) - Number(a === event.primaryOwnerId),
    ),
    nameOf,
  );
}

/** "PShetty, Kiran +2": the first two by name, then how many more; null with nobody. */
export function namedPeople(ids: readonly string[], nameOf: (id: string) => string): string | null {
  if (ids.length === 0) return null;
  const named = ids.slice(0, PEOPLE_NAMED).map(nameOf).join(", ");
  const more = ids.length - PEOPLE_NAMED;
  return more > 0 ? `${named} +${more}` : named;
}
