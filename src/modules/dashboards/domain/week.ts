import { addISTDays, type ISODate, timeRange, toISTDate } from "@/core/time";

import { clockWord, dayWord } from "./days";
import type { LeaveDay } from "./today";

/**
 * "This week" (the Today refresh, owner 2026-10-09; ROADMAP 6b.7): a block per day that has something
 * ("Today", "Tomorrow", "Wed 14 Oct"), its rows listed under it. **Every row is one line, when and what
 * it is called** (owner 22 Dec 2026: "a task name is enough"; the Crew's since 23 Dec 2026), and what it
 * is stands in the time's place, so no row needs a label:
 *
 * - a holiday ("Holiday" · "Diwali");
 * - a person's approved leave on consecutive days, **one row** in the block of its first day ("On leave"
 *   · "Prakyat until Thu 15"; the block's heading already names the first day, PP-today-4; the Owner
 *   sees names, as on the calendar; an Admin's own reads "You", a Crew member's keeps its sentence, "You're
 *   on leave · until Thu 15");
 * - each event task by its time and title, opening the task (the calendar's order: all-day first, then
 *   by time). **The Crew's** says until when ("4 – 5 pm") and, under the name, where and for whom: they
 *   need it to turn up;
 * - each of the day's other deadlines **by name** ("Due 6 pm" · "Test 4"; PP-today-4), opening the task,
 *   by time.
 *
 * Days with nothing are left out. At most `WEEK_DAYS_SHOWN` days and `WEEK_ROWS_SHOWN` rows, then
 * "See the week" (the calendar's week). Pure, so it is unit-tested; the caller hands over the
 * calendar's own days (`buildCalendar`) and decides what an event says beside its name (`endAt`, `detail`).
 */

/** At most this many day blocks show before "See the week". */
export const WEEK_DAYS_SHOWN = 5;

/** At most this many rows show, across the blocks, before "See the week". */
export const WEEK_ROWS_SHOWN = 8;

/** The Owner's Today: a shorter agenda (owner 22 Dec 2026). */
export const OWNER_WEEK_ROWS = 6;

/**
 * The approved leave after `today` (owner 22 Dec 2026: nothing twice): who is away today is Team
 * today's. Someone away for several days is in the week from tomorrow on, until their last day
 * ("Tomorrow · On leave · Divya until Thu 24"), or the week would read as if they were back. The read
 * has a row for every person and day, `leave` null on the days they work.
 */
export function leaveAfterToday(leave: readonly LeaveDay[], today: ISODate): LeaveDay[] {
  return leave.filter((row) => row.day > today && leaveKind(row.leave) !== null);
}

/**
 * The days without the tasks the page already says (owner 22 Dec 2026: nothing twice): the Owner's
 * late work is Attention's, an own task today is in Needs you, the Crew's list stands beside their
 * week. The caller knows what its page shows.
 */
export function withoutSaid<T extends Pick<WeekDay, "due" | "events">>(
  days: readonly T[],
  said: ReadonlySet<string>,
): T[] {
  return days.map((day) => ({
    ...day,
    due: day.due.filter((task) => !said.has(task.id)),
    events: day.events.filter((event) => !said.has(event.id)),
  }));
}

/** Handed in, or done. */
const NOTHING_LEFT: ReadonlySet<string> = new Set(["submitted", "admin_approved", "completed"]);

/**
 * Whether a task still has something to happen: the Owner's agenda and My Day's week leave out one
 * handed in or done (owner 22 Dec 2026), so a finished shoot never reads as one still to come.
 */
export function isStillToCome(task: { state: string }): boolean {
  return !NOTHING_LEFT.has(task.state);
}

/** One day as the calendar's month view has it. */
export type WeekDay = {
  date: ISODate;
  holiday: string | null;
  /** The open tasks due that day that are not events (the calendar's "3 due"), each by name. */
  due: readonly { id: string; title: string; dueAt: string }[];
  /** The day's event tasks, in the calendar's order (all-day first, then by time). */
  events: readonly WeekEvent[];
};

type WeekEvent = {
  id: string;
  title: string;
  startAt: string | null;
  /** Given for the Crew: the row then says from when until when. */
  endAt?: string | null;
  /** Given for the Crew: the line under the name (the place, the client, whose it is). */
  detail?: string | null;
};

/** A row: what stands in the time's place, the words, where a tap goes, and what it is. */
export type WeekRow = {
  kind: "holiday" | "leave" | "event" | "due";
  /** "4 pm", "4 – 5 pm", "All day", "Due 6 pm", "Holiday", "On leave". */
  when: string;
  title: string;
  /** A second, muted line. */
  detail?: string | null;
  href: string;
  key: string;
};

/** A day's block: its word and its rows. */
export type WeekBlock = { date: ISODate; label: string; rows: WeekRow[] };

type LeaveKind = "leave" | "half_day" | "comp_leave";

/** In the time's place, beside whose it is ("On leave" · "Meera until Fri 16"). */
const LEAVE_WORDS: Record<LeaveKind, string> = {
  leave: "On leave",
  half_day: "Half day",
  comp_leave: "On leave",
};

/** The Crew's own, in full ("All day" · "You're on leave · until Thu 24"). */
const CREW_OWN_LEAVE: Record<LeaveKind, string> = {
  leave: "You're on leave",
  half_day: "You're on a half day",
  comp_leave: "You're on comp leave",
};

function leaveKind(value: string | null): LeaveKind | null {
  return value === "leave" || value === "half_day" || value === "comp_leave" ? value : null;
}

/** "Today", "Tomorrow", else "Thu 15" (a span's ends: the month is in the block's heading). */
export function shortDay(date: ISODate, today: ISODate): string {
  const word = dayWord(date, today);
  return word === "Today" || word === "Tomorrow" ? word : word.replace(/ [A-Z][a-z]{2}$/, "");
}

/** "Mon 12", or "Mon 12 – Wed 14" for a span. */
export function daySpan(from: ISODate, to: ISODate, today: ISODate): string {
  return from === to ? shortDay(from, today) : `${shortDay(from, today)} – ${shortDay(to, today)}`;
}

/** Where a day opens: the calendar on that day (today: the calendar as it opens). */
export function dayHref(date: ISODate, today: ISODate): string {
  return date === today ? "/calendar" : `/calendar?date=${date}`;
}

/**
 * Each person's approved leave (leave, half day, comp leave; never a pending request) in the
 * window, consecutive days of the same kind joined into one span, in date order, then by name.
 */
export function leaveSpans(
  leave: readonly LeaveDay[],
  window: { from: ISODate; to: ISODate },
): { memberId: string; kind: LeaveKind; from: ISODate; to: ISODate }[] {
  const byMember = new Map<string, Map<ISODate, LeaveKind>>();
  for (const row of leave) {
    const kind = leaveKind(row.leave);
    if (!kind || row.day < window.from || row.day > window.to) continue;
    const days = byMember.get(row.memberId) ?? new Map<ISODate, LeaveKind>();
    days.set(row.day, kind);
    byMember.set(row.memberId, days);
  }
  const spans: { memberId: string; kind: LeaveKind; from: ISODate; to: ISODate }[] = [];
  for (const [memberId, days] of byMember) {
    const dates = [...days.keys()].sort();
    let current: (typeof spans)[number] | null = null;
    for (const date of dates) {
      const kind = days.get(date) ?? "leave";
      if (current && current.kind === kind && addISTDays(current.to, 1) === date) {
        current.to = date;
        continue;
      }
      current = { memberId, kind, from: date, to: date };
      spans.push(current);
    }
  }
  return spans;
}

/**
 * An event's time: "4 pm", "4 – 5 pm" when its end is given. An hour and its am or pm stay together, so a
 * long range ("11:30 am – 12:30 pm") breaks after its dash in the narrow column.
 */
function eventWhen({ startAt, endAt }: WeekEvent): string {
  if (!startAt) return "All day";
  if (!endAt) return clockWord(startAt);
  return timeRange(startAt, endAt).replace(/(\d) ([ap]m)/g, "$1\u00a0$2");
}

/** A day's rows: the holiday, the leave starting that day (by name), the events, the deadlines. */
function dayRows(day: WeekDay, leave: readonly WeekRow[], today: ISODate): WeekRow[] {
  const rows: WeekRow[] = [];
  if (day.holiday !== null) {
    rows.push({
      kind: "holiday",
      when: "Holiday",
      title: day.holiday,
      href: dayHref(day.date, today),
      key: `holiday-${day.date}`,
    });
  }
  rows.push(...leave);
  for (const event of day.events) {
    rows.push({
      kind: "event",
      when: eventWhen(event),
      title: event.title,
      detail: event.detail ?? null,
      href: `/tasks/${event.id}`,
      key: `event-${event.id}`,
    });
  }
  const due = [...day.due].sort(
    (a, b) => a.dueAt.localeCompare(b.dueAt) || a.title.localeCompare(b.title),
  );
  for (const task of due) {
    rows.push({
      kind: "due",
      when: `Due ${clockWord(task.dueAt)}`,
      title: task.title,
      href: `/tasks/${task.id}`,
      key: `due-${task.id}`,
    });
  }
  return rows;
}

/**
 * The week's blocks in date order, cut to `WEEK_DAYS_SHOWN` days and `rows` rows (a day's rows are
 * cut too when the rows run out; the first day always shows), and how many rows were left out (then
 * "See the week").
 */
export function weekBlocks(input: {
  days: readonly WeekDay[];
  /** One day more than `days`, where the caller has it: leave that goes on past the week says so. */
  leave: readonly LeaveDay[];
  nameOf: (memberId: string) => string;
  today: ISODate;
  /** The reader: their own leave reads "You". */
  selfId?: string;
  /** My Day and Tasks: the reader's own leave in full, "You're on leave · until Thu 24". */
  crew?: boolean;
  /** Rows before "See the week" (the Owner's Today: `OWNER_WEEK_ROWS`; else `WEEK_ROWS_SHOWN`). */
  rows?: number;
}): { blocks: WeekBlock[]; hidden: number } {
  const days = [...input.days].sort((a, b) => a.date.localeCompare(b.date));
  const from = days[0]?.date;
  const to = days.at(-1)?.date;
  if (from === undefined || to === undefined) return { blocks: [], hidden: 0 };
  const leaveByDay = new Map<ISODate, WeekRow[]>();
  const spans = leaveSpans(input.leave, { from, to })
    .map((span) => ({ ...span, name: input.nameOf(span.memberId) }))
    .sort((a, b) => a.from.localeCompare(b.from) || a.name.localeCompare(b.name));
  const dayAfter = addISTDays(to, 1);
  for (const span of spans) {
    // The last day the week shows is not the last day of leave that goes on after it.
    const goesOn =
      span.to === to &&
      input.leave.some(
        (row) =>
          row.memberId === span.memberId && row.day === dayAfter && leaveKind(row.leave) !== null,
      );
    // The block's heading names the first day (PP-today-4).
    const until =
      span.from === span.to && !goesOn
        ? null
        : `until ${shortDay(span.to, input.today)}${goesOn ? " or later" : ""}`;
    const rows = leaveByDay.get(span.from) ?? [];
    const own = span.memberId === input.selfId;
    rows.push({
      kind: "leave",
      ...(own && input.crew
        ? {
            when: "All day",
            title: [CREW_OWN_LEAVE[span.kind], until].filter(Boolean).join(" · "),
          }
        : {
            // Their own comp leave says so; another person's reads as leave.
            when: own && span.kind === "comp_leave" ? "Comp leave" : LEAVE_WORDS[span.kind],
            title: [own ? "You" : span.name, until].filter(Boolean).join(" "),
          }),
      href: dayHref(span.from, input.today),
      key: `leave-${span.memberId}-${span.from}`,
    });
    leaveByDay.set(span.from, rows);
  }
  const all = days.flatMap((day): WeekBlock[] => {
    const rows = dayRows(day, leaveByDay.get(day.date) ?? [], input.today);
    return rows.length > 0 ? [{ date: day.date, label: dayWord(day.date, input.today), rows }] : [];
  });
  const total = all.reduce((sum, block) => sum + block.rows.length, 0);
  const blocks: WeekBlock[] = [];
  let left = input.rows ?? WEEK_ROWS_SHOWN;
  for (const block of all) {
    if (blocks.length === WEEK_DAYS_SHOWN || left === 0) break;
    const rows = block.rows.slice(0, left);
    left -= rows.length;
    blocks.push({ ...block, rows });
  }
  const shown = blocks.reduce((sum, block) => sum + block.rows.length, 0);
  return { blocks, hidden: total - shown };
}

/** "See the week": the calendar's week (the laptop's Week view; a phone opens on today). */
export const SEE_THE_WEEK_HREF = "/calendar?view=week";

/**
 * The week's days for a reader's own "This week" (My Day, an Admin's Today; FINAL 8): the
 * holidays, their event tasks (all-day first, then by time) and the deadlines of their other open
 * tasks, by name, each on its IST day in [from, to]. An event task is never listed as due too.
 * Their own leave goes in `weekBlocks`' `leave`. Pure (`week.test.ts`).
 */
export function ownWeekDays(input: {
  from: ISODate;
  to: ISODate;
  holidays: readonly { date: ISODate; name: string }[];
  events: readonly {
    id: string;
    title: string;
    eventDate: ISODate;
    eventStartAt: string | null;
    /** The Crew's (`WeekEvent`): until when, and the line under the name. */
    endAt?: string | null;
    detail?: string | null;
  }[];
  due: readonly { id: string; title: string; dueAt: string }[];
}): WeekDay[] {
  const eventIds = new Set(input.events.map((event) => event.id));
  const days: WeekDay[] = [];
  for (let date = input.from; date <= input.to; date = addISTDays(date, 1)) {
    const events = input.events
      .filter((event) => event.eventDate === date)
      .sort(
        (a, b) =>
          (a.eventStartAt ?? "").localeCompare(b.eventStartAt ?? "") ||
          a.title.localeCompare(b.title),
      )
      .map((event) => ({
        id: event.id,
        title: event.title,
        startAt: event.eventStartAt,
        endAt: event.endAt ?? null,
        detail: event.detail ?? null,
      }));
    days.push({
      date,
      holiday: input.holidays.find((holiday) => holiday.date === date)?.name ?? null,
      events,
      due: input.due.filter((task) => !eventIds.has(task.id) && toISTDate(task.dueAt) === date),
    });
  }
  return days;
}

/** A reader's own approved leave requests as `weekBlocks`' days (each day in [from, to]). */
export function ownLeaveDays(
  memberId: string,
  spans: readonly { type: string; startDate: string; endDate: string }[],
  window: { from: ISODate; to: ISODate },
): LeaveDay[] {
  const days: LeaveDay[] = [];
  for (const span of spans) {
    const first = span.startDate > window.from ? span.startDate : window.from;
    const last = span.endDate < window.to ? span.endDate : window.to;
    for (let day = first; day <= last; day = addISTDays(day, 1)) {
      days.push({ memberId, day, leave: span.type });
    }
  }
  return days;
}
