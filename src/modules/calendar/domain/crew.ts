import { bookedByWord, bookingTime } from "@/core/lib/booking-words";
import { nameShortener } from "@/core/lib/short-name";
import { addISTDays, formatIST, type ISODate, istDayStart } from "@/core/time";

import {
  type AvailabilityBlock,
  type AvailabilitySource,
  blockEnd,
  type CalendarScope,
  type EventItem,
  type EventSource,
  joinHalves,
  type LeaveSource,
  sameInstant,
} from "./calendar";

/**
 * The Crew on a day (v6.0 "Admin calendar"; owner 13 and 14 Nov 2026, #89 6847654724 and
 * 6874042506; PERMISSIONS §2 "Availability of others"), for the Owner and Admins only: who is
 * **Busy** ("Asha · Shoot · 2:00 pm – 4:00 pm · booked by Nikhil Rao"), who is **On leave** and
 * who is **Free**, over the active people they can see. It replaces "Who's free" and its
 * "Everyone is available" line.
 *
 * **Every booking counts**: the viewer's own, the ones they made for others, the Owner's. A
 * date-only event is busy all day. A busy row says the person, the task's type, the time and who
 * booked it, **never a title, a client or a location**: an Admin's rows come from
 * `member_availability()`, which holds none of those; the Owner's from the event tasks the Owner
 * already reads, cut down to the same four facts.
 *
 * The Owner is named only when busy: never Free, never on leave (6b.2, unchanged). A pending leave
 * request is not leave, and asked is not free (owner's audit, 19 Dec 2026): its person is listed
 * under **Leave requested**, never Free, so the day never reads "Everyone is available" while
 * anyone has one. Only requests the viewer already reads count (the Owner's every request; an
 * Admin's through `member_availability()`). A completed or cancelled event is no booking. Pure
 * (ADR-0011).
 *
 * The page builds one `CrewSource` for the range it read (`buildCrew`) and the screen asks it for
 * a day (`crewOn`); the source names each person once and lists only the days with a booking or
 * leave, so a month of it stays small on the wire.
 */

export type CrewPerson = {
  id: string;
  /** As the calendar names them: the full name, a freelancer "(freelancer)". */
  name: string;
  avatarFileId?: string | null;
};

/** Someone who has left the team, and the day they left. */
export type LeftPerson = CrewPerson & { leftOn: ISODate };

/** One booking as it travels: the person, the time, the type and who booked it. */
export type CrewBooking = {
  memberId: string;
  /** Null for a date-only event: busy all day. */
  startAt: string | null;
  endAt: string | null;
  typeName: string | null;
  /** The type's colour, for its dot. */
  color: string;
  /** "you", "Owner" or the creator's full name; null when unknown. */
  by: string | null;
  /** The task it is, where the viewer reads it; without one, only when, who and who booked it are said. */
  taskId?: string;
};

export type CrewSource = {
  people: readonly CrewPerson[];
  /** Named only when busy (the Owner). */
  busyOnly: readonly CrewPerson[];
  /**
   * Named only on leave (or asking for it): who has since left the team, on the days before they left,
   * so a day says what the Owner's Month says (owner, 24 Dec 2026). Absent when none was away.
   */
  left?: readonly CrewPerson[];
  /** The reader: the lists call them "You". */
  viewerId?: string;
  /**
   * Only the days with a booking, leave or a leave request. `leave` is `[memberId, kind]`;
   * `requested` the people with a request still waiting (absent when none).
   */
  days: Readonly<
    Record<
      ISODate,
      {
        busy: readonly CrewBooking[];
        leave: readonly (readonly [string, CrewLeaveKind])[];
        requested?: readonly string[];
      }
    >
  >;
};

/**
 * A person's leave as the Crew lists say it: a full day, a half day, or comp leave. Only the
 * Owner reads "Comp leave" (the Owner sees leave types); an Admin reads the fact, so theirs is a
 * full day (PERMISSIONS §2 "Availability of others").
 */
export type CrewLeaveKind = "full" | "half" | "comp";

export type CrewBusyRow = {
  memberId: string;
  name: string;
  avatarFileId?: string | null;
  /** "2:00 pm – 4:00 pm" or "All day". */
  when: string;
  /** When it starts (null: all day), so the Week can set it among the day's events. */
  startAt: string | null;
  allDay: boolean;
  typeName: string;
  color: string;
  /** "booked by you", "booked by Owner", "booked by Nikhil Rao"; "" when unknown. */
  bookedBy: string;
  taskId?: string;
};

export type CrewDay = {
  busy: CrewBusyRow[];
  /** `waiting`: a request of theirs for the same day still waits (its other half, or a change). */
  onLeave: { memberId: string; name: string; kind: CrewLeaveKind; waiting?: true }[];
  free: { memberId: string; name: string }[];
  /** A leave request still waiting that day: not leave, not free ("Leave requested"). */
  requested: { memberId: string; name: string }[];
  /** How many people could be free: everyone the viewer sees, the Owner apart. */
  people: number;
};

/** The word for a booking with an unknown type (one the viewer's type list does not hold). */
export const BOOKING_FALLBACK_TYPE = "Event";

export function buildCrew(input: {
  scope: CalendarScope;
  viewerId: string;
  /** The organisation's Owner, when the viewer can see them. */
  owner: CrewPerson | null;
  /** The active people the viewer can see, the Owner apart. */
  people: readonly CrewPerson[];
  /** The Owner's: who has left the team. An Admin's lists never name them. */
  left?: readonly LeftPerson[];
  /** The task types the viewer reads: a booking's name (the Owner's) and its colour. */
  types: readonly { id: string; name: string; color: string }[];
  /** A name for a creator by id (the directory), for the Owner's own reads. */
  nameOf: (memberId: string) => string | null;
  /** The colour of an unknown type. */
  fallbackColor: string;
  /** The Owner's: every event task in the range (RLS). An Admin's are not used. */
  events: readonly EventSource[];
  /** The Owner's: everyone's leave in the range. An Admin's is not used. */
  leave: readonly LeaveSource[];
  /** An Admin's `member_availability()` rows for everyone; null for the Owner. */
  availability: readonly AvailabilitySource[] | null;
}): CrewSource | null {
  if (input.scope === "staff") return null;
  const ownerId = input.owner?.id ?? null;
  const seen = new Set(input.people.map((person) => person.id));
  if (ownerId) seen.add(ownerId);
  const leftOn = new Map(
    (input.scope === "owner" ? (input.left ?? []) : []).map((person) => [person.id, person.leftOn]),
  );
  /** Whose leave is said that day: the people seen, and who left on the days before they did. */
  const awaySaid = (memberId: string, date: ISODate) =>
    seen.has(memberId) || date < (leftOn.get(memberId) ?? "");
  const typeOf = new Map(input.types.map((type) => [type.id, type]));
  const days: Record<
    ISODate,
    { busy: CrewBooking[]; leave: [string, CrewLeaveKind][]; requested?: string[] }
  > = {};
  const dayOf = (date: ISODate) => (days[date] ??= { busy: [], leave: [] });
  const setLeave = (date: ISODate, memberId: string, kind: CrewLeaveKind) => {
    // The Owner is never on leave here; a whole day (leave or comp leave) wins over a half day.
    if (!awaySaid(memberId, date) || memberId === ownerId) return;
    const day = dayOf(date);
    const at = day.leave.findIndex(([id]) => id === memberId);
    if (at < 0) day.leave.push([memberId, kind]);
    else if (kind !== "half" && day.leave[at]?.[1] === "half") day.leave[at] = [memberId, kind];
  };

  const setRequested = (date: ISODate, memberId: string) => {
    if (!awaySaid(memberId, date) || memberId === ownerId) return;
    const day = dayOf(date);
    day.requested ??= [];
    if (!day.requested.includes(memberId)) day.requested.push(memberId);
  };
  // A request still waiting: the Owner's reads hold every request; an Admin's come as
  // `member_availability()`'s "requested" mark (decision 13) and their own in `leave`.
  for (const span of input.leave) {
    if (!span.pending) continue;
    for (let date = span.startDate; date <= span.endDate; date = addISTDays(date, 1)) {
      setRequested(date, span.memberId);
    }
  }

  if (input.scope === "admin") {
    for (const row of input.availability ?? []) {
      if (!seen.has(row.memberId)) continue;
      if (row.leave === "leave" || row.leave === "comp_leave") {
        // An Admin reads the fact of leave, never its type.
        setLeave(row.day, row.memberId, "full");
      } else if (row.leave === "half_day") setLeave(row.day, row.memberId, "half");
      else if (row.leave === "requested") setRequested(row.day, row.memberId);
      // One of the tasks this Admin reads is an event of theirs; anything else is only a booking.
      const reads = row.blocks.length > 0 ? bookingsRead(input.events, row) : [];
      for (const block of row.blocks) {
        const type = block.typeId ? typeOf.get(block.typeId) : undefined;
        const at = reads.findIndex((event) => isBookingOf(event, block));
        const [read] = at >= 0 ? reads.splice(at, 1) : [];
        dayOf(row.day).busy.push({
          memberId: row.memberId,
          startAt: block.startAt,
          endAt: block.startAt ? block.endAt : null,
          typeName: block.typeName ?? type?.name ?? null,
          color: type?.color ?? input.fallbackColor,
          by: bookedByWord(
            { id: block.bookedById ?? null, name: block.bookedByName ?? null },
            input.viewerId,
            ownerId,
          ),
          ...(read ? { taskId: read.id } : {}),
        });
      }
    }
  } else {
    for (const event of input.events) {
      if (event.state === "cancelled" || event.state === "completed") continue;
      const type = typeOf.get(event.taskTypeId);
      const creator = event.createdById ?? null;
      for (const memberId of event.assigneeIds) {
        if (!seen.has(memberId)) continue;
        dayOf(event.eventDate).busy.push({
          memberId,
          startAt: event.eventStartAt,
          endAt: event.eventStartAt ? event.eventEndAt : null,
          typeName: type?.name ?? null,
          color: type?.color ?? input.fallbackColor,
          by: bookedByWord(
            { id: creator, name: creator ? input.nameOf(creator) : null },
            input.viewerId,
            ownerId,
          ),
          taskId: event.id,
        });
      }
    }
    // Two approved halves of one day are a whole day away (owner's walk, 19 Dec 2026).
    for (const span of joinHalves(input.leave)) {
      if (span.pending) continue;
      for (let date = span.startDate; date <= span.endDate; date = addISTDays(date, 1)) {
        setLeave(
          date,
          span.memberId,
          span.type === "half_day" ? "half" : span.type === "comp_leave" ? "comp" : "full",
        );
      }
    }
  }
  const away = new Set(
    Object.values(days).flatMap((day) => [
      ...day.leave.map(([id]) => id),
      ...(day.requested ?? []),
    ]),
  );
  const left = (input.left ?? [])
    .filter((person) => leftOn.has(person.id) && away.has(person.id))
    .map(({ id, name }) => ({ id, name }));
  return {
    people: input.people,
    busyOnly: input.owner ? [input.owner] : [],
    ...(left.length > 0 ? { left } : {}),
    viewerId: input.viewerId,
    days,
  };
}

/** A person's bookings on a day among the events an Admin reads (a completed one books nobody). */
function bookingsRead(
  events: readonly EventSource[],
  row: Pick<AvailabilitySource, "memberId" | "day">,
): EventSource[] {
  return events.filter(
    (event) =>
      event.eventDate === row.day &&
      event.assigneeIds.includes(row.memberId) &&
      event.state !== "completed" &&
      event.state !== "cancelled",
  );
}

/**
 * Whether a block is that event: the same time, type and booker. Someone else's booking of the same
 * person at the same hour is another one, and must still be said (22 Dec 2026).
 */
function isBookingOf(event: EventSource, block: AvailabilityBlock): boolean {
  const type = block.typeId ?? null;
  const by = block.bookedById ?? null;
  const creator = event.createdById ?? null;
  return (
    sameTime(event, block) &&
    (type === null || type === event.taskTypeId) &&
    (by === null || creator === null || by === creator)
  );
}

function sameTime(event: EventSource, block: AvailabilityBlock): boolean {
  if (event.eventStartAt === null || block.startAt === null) {
    return event.eventStartAt === block.startAt;
  }
  return (
    sameInstant(event.eventStartAt, block.startAt) &&
    sameInstant(
      blockEnd(event.eventStartAt, event.eventEndAt),
      blockEnd(block.startAt, block.endAt),
    )
  );
}

/** The Crew on one day: Busy (the all-day ones first, then by start), On leave, Free. */
export function crewOn(source: CrewSource, date: ISODate): CrewDay {
  const day = source.days[date];
  const everyone = [...source.people, ...source.busyOnly];
  const personOf = new Map(everyone.map((person) => [person.id, person]));
  const onlyBusy = new Set(source.busyOnly.map((person) => person.id));
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

  const booked = new Set<string>();
  const rows: { row: CrewBusyRow; start: number }[] = [];
  for (const booking of day?.busy ?? []) {
    const person = personOf.get(booking.memberId);
    if (!person) continue;
    booked.add(person.id);
    rows.push({
      // The all-day ones first, then by start.
      start: booking.startAt ? new Date(booking.startAt).getTime() : -1,
      row: {
        memberId: person.id,
        name: person.name,
        ...(person.avatarFileId ? { avatarFileId: person.avatarFileId } : {}),
        when: bookingTime(booking),
        startAt: booking.startAt,
        allDay: booking.startAt === null,
        typeName: booking.typeName ?? BOOKING_FALLBACK_TYPE,
        color: booking.color,
        bookedBy: booking.by ? `booked by ${booking.by}` : "",
        ...(booking.taskId ? { taskId: booking.taskId } : {}),
      },
    });
  }
  rows.sort((a, b) => a.start - b.start || byName(a.row, b.row));

  const leave = new Map(day?.leave ?? []);
  const requested = new Set(day?.requested ?? []);
  const onLeave: CrewDay["onLeave"] = [];
  const free: CrewDay["free"] = [];
  const asked: CrewDay["requested"] = [];
  const gone = new Set((source.left ?? []).map((person) => person.id));
  for (const person of [...source.people, ...(source.left ?? [])].sort(byName)) {
    if (onlyBusy.has(person.id)) continue;
    const kind = leave.get(person.id);
    if (kind !== undefined) {
      onLeave.push({
        memberId: person.id,
        name: person.name,
        kind,
        ...(requested.has(person.id) ? { waiting: true as const } : {}),
      });
    } else if (requested.has(person.id)) asked.push({ memberId: person.id, name: person.name });
    else if (!booked.has(person.id) && !gone.has(person.id))
      free.push({ memberId: person.id, name: person.name });
  }
  return {
    busy: rows.map((entry) => entry.row),
    onLeave,
    free,
    requested: asked,
    people: source.people.filter((person) => !onlyBusy.has(person.id)).length,
  };
}

/**
 * Whether nobody is busy, on leave or waiting on a leave request: the only time the day says
 * "Everyone is available".
 */
export function everyoneAvailable(crew: CrewDay): boolean {
  return (
    crew.busy.length === 0 &&
    crew.onLeave.length === 0 &&
    crew.requested.length === 0 &&
    crew.free.length > 0
  );
}

export const EVERYONE_AVAILABLE = "Everyone is available";

/** Whether the day has anyone to say anything about: a booking, leave, or someone free. */
export function hasCrew(crew: CrewDay): boolean {
  return crew.busy.length + crew.onLeave.length + crew.requested.length + crew.free.length > 0;
}

/**
 * "Arjun Rao · Half day" / "Arjun Rao · Comp leave" / "Arjun Rao": a person on leave, as the
 * lists name them.
 */
export function leaveName(person: { name: string; kind: CrewLeaveKind }): string {
  if (person.kind === "half") return `${person.name} · Half day`;
  return person.kind === "comp" ? `${person.name} · Comp leave` : person.name;
}

/**
 * Whether the Crew lists say anything that day: someone busy, away or waiting on a request. Then
 * "Nothing on this day." would contradict them (owner's walk, 19 Dec 2026: it showed above
 * "Busy · 5" with a filter on), so it is not said.
 */
export function crewSaysSomething(crew: CrewDay | null): boolean {
  return Boolean(crew && crew.busy.length + crew.onLeave.length + crew.requested.length > 0);
}

/** "Sat 14": a day as the Crew card, the Day's pills and the Week's rows name it. */
export function shortDayName(date: ISODate): string {
  return formatIST(istDayStart(date), "EEE d");
}

/**
 * What a Week row says besides its lines: what is due by name ("Edit reel, Shetty · Reel 1"; owner's
 * audit, 19 Dec 2026, never only a count) and the day off it is ("Weekly off", or the holiday's name).
 */
export function weekEvents(day: {
  holiday: string | null;
  weeklyOff: boolean;
  due: readonly string[];
}): { due: string; off: string | null } {
  return {
    due: day.due.join(", "),
    off: day.holiday ?? (day.weeklyOff ? "Weekly off" : null),
  };
}

/**
 * People as the calendar's lists name them (owner 20 Dec 2026): the first name, the last initial
 * only when two share one, a freelancer still "Imran (freelancer)"; the reader is "You".
 */
export function crewNames(
  crew: CrewSource,
  days: readonly { events: readonly { people: readonly string[] }[] }[] = [],
): (name: string) => string {
  const plain = (name: string) => name.replace(FREELANCER, "");
  const everyone = [...crew.people, ...crew.busyOnly, ...(crew.left ?? [])];
  const you = everyone.find((person) => person.id === crew.viewerId)?.name;
  const on = days.flatMap((day) => day.events.flatMap((event) => event.people));
  const short = nameShortener([...everyone.map((person) => person.name), ...on].map(plain));
  return (name) =>
    name === you ? "You" : `${short(plain(name))}${FREELANCER.exec(name)?.[0] ?? ""}`;
}

/** The mark on a freelancer's name, which a short name keeps too (ADR-0013). */
const FREELANCER = / \(freelancer\)$/;

/** One line of a day: when, what and who (owner 22 Dec 2026). The Week, the Day and the phone's day. */
export type DayLine = {
  key: string;
  when: string;
  /** The event's title; for a booking no event here says, who made it: "booked by Asha". */
  what: string;
  who: string;
  /** The event it opens; null for a booking said as when, who and by whom only. */
  event: EventItem | null;
  /** Quietly, under the title: "Riverside Cafe · Temple Road". */
  place: string;
};

/**
 * A day as lines in time order: the events the viewer reads with the people on them, the whole time
 * ("11 am – 1 pm") and, with `every` (the Week, which has no list of bookings beside it), **every other
 * booking of that day** as the time, the people and who booked them, never a title and never the task
 * type (PERMISSIONS §2; owner 22 Dec 2026): one an Admin may not read, and one a filter or the
 * calendar's own switch (a type kept off it) leaves out of the events. So nobody who is booked ever
 * looks free (owner, 23 Dec 2026), and the lines agree with how many are.
 */
export function dayLines(
  day: { events: readonly EventItem[] },
  crew: CrewDay | null,
  options: { every: boolean; nameOf: (name: string) => string },
): DayLine[] {
  const { every, nameOf } = options;
  const at = (startAt: string | null) => (startAt ? new Date(startAt).getTime() : -1);
  const lines: { at: number; line: DayLine }[] = day.events.map((event) => ({
    at: at(event.startAt),
    line: {
      key: event.id,
      when: bookingTime(event),
      what: event.title,
      who: event.people.map(nameOf).join(", "),
      event,
      place: [event.clientName, event.location].filter(Boolean).join(" · "),
    },
  }));
  const said = new Set(day.events.map((event) => event.id));
  const rest = new Map<string, { row: CrewBusyRow; names: string[] }>();
  for (const row of every ? (crew?.busy ?? []) : []) {
    if (row.taskId && said.has(row.taskId)) continue;
    // One task's people stand on one line; unread bookings alike in time, type and booker too.
    const key = row.taskId ?? `${row.when}|${row.typeName}|${row.bookedBy}`;
    const group = rest.get(key) ?? { row, names: [] };
    // Booked twice at that hour by the same person: named once.
    const name = nameOf(row.name);
    if (!group.names.includes(name)) group.names.push(name);
    rest.set(key, group);
  }
  for (const { row, names } of rest.values()) {
    lines.push({
      at: at(row.startAt),
      line: {
        key: `booking-${lines.length}`,
        when: row.when,
        what: row.bookedBy ? `booked by ${bookerName(row.bookedBy, nameOf)}` : "booked",
        who: names.join(", "),
        event: null,
        place: "",
      },
    });
  }
  return lines.sort((a, b) => a.at - b.at).map((entry) => entry.line);
}

/** "10:30 am – 12:30 pm" as the lines draw it: with no room it breaks at its dash, never before "am". */
export function wholeTime(when: string): string {
  return when.replace(/ (am|pm)\b/g, "\u00a0$1");
}

/** "Ravi S, Divya" as the lines draw it: with no room it breaks after a comma, never inside a name. */
export function wholeNames(names: string): string {
  return names.replace(/(?<!,) /g, "\u00a0");
}

/**
 * Who booked whom on a day, with the time (owner 22 Dec 2026: "the main reason why we designed the
 * day and the week page"): a line a booking, in time order, so someone booked twice has two.
 */
export function bookedLines(
  crew: CrewDay,
  nameOf: (name: string) => string,
): { key: string; memberId: string; who: string; when: string; by: string }[] {
  return crew.busy.map((row, index) => ({
    key: `${row.memberId}-${index}`,
    memberId: row.memberId,
    who: nameOf(row.name),
    when: row.when,
    by: bookerName(row.bookedBy, nameOf),
  }));
}

/** "booked by Asha Rao" → "Asha"; "you" and "Owner" stay. */
function bookerName(bookedBy: string, nameOf: (name: string) => string): string {
  const by = bookedBy.replace(/^booked by /, "");
  return by === "" || by === "you" || by === "Owner" ? by : nameOf(by);
}
