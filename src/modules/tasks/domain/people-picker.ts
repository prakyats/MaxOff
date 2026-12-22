import { nameShortener } from "@/core/lib/short-name";
import {
  formatDateTime,
  formatIST,
  timeRange,
  type ISODate,
  istWeekday,
  WEEKDAY_NAMES,
} from "@/core/time";

import {
  type AvailabilityDay,
  blockClashes,
  bookingLine,
  type CurrentAssignment,
  type EventBlock,
  type EventWindow,
  type LeaveMark,
  withoutOwnBlock,
} from "./warnings";

/**
 * "Who's on it?" (v6.0 "Admin calendar", owner-approved samples 13 and 14 Nov 2026): the task
 * form's people picker, a clearer view of the availability the warnings are already computed from
 * (`member_availability()`, WORKFLOWS §3.1 "Assignment warnings"), never a new rule.
 *
 * - **An event** (a day, with or without a time): **Free then** and **Busy then**. Busy is a
 *   booking that clashes (the same rule as the overlap warning: a date-only event on either side
 *   clashes with everything that day), said as on the calendar, "Shoot 2:00 pm – 4:00 pm · booked
 *   by Nikhil Rao" with a "Clashes" chip, and a full day of leave ("On leave", no reason and no
 *   type). A half day has no morning or afternoon, so the person stays under Free then with "Half
 *   day that day". A pending request is not free (owner's audit, 19 Dec 2026): it is under Busy then
 *   with "Leave requested that day" and a "Leave requested" chip, still pickable. **Free is said
 *   once, by the heading** (owner, 22 Dec 2026): a person with nothing that day is the name alone; a
 *   booking that day that does not clash is said as it is, "Meeting 11:00 am – 1:00 pm · booked by
 *   Owner", its time saying earlier or later.
 * - **A deadline only**: one list, each person with that day's lines (their bookings, leave, how
 *   many tasks are already due) and a status beside the name: **Free**, **Busy** (a booking that
 *   day: events and booked hours only, never tasks due, or everyone would look busy at 6 pm),
 *   **On leave**, **Half day** or **Leave requested**. No groups and no Clashes chip. A free
 *   person's chip says it; no line repeats it (owner, 22 Dec 2026).
 * - **First names** (owner, 20 and 22 Dec 2026), with the last initial when two share one; the full
 *   name is on hover, read out, and found by the search. Whoever booked is a first name too.
 * - **The Owner** (assignable since 6b.2) is never said to be Free (PERMISSIONS §2, v6.0:
 *   `member_availability()` answers the Owner's bookings only, never leave). With a booking that
 *   clashes, the Owner is under Busy then like anyone; otherwise in a small **Owner** group after
 *   Busy then, never called free (only what else they have that day: "Meeting 6 – 7 pm · …").
 *   For a deadline the Owner's row says their bookings and tasks due, and no chip.
 *
 * - **Freelancers** (owner, 20 Dec 2026: the app never tracks their availability) are their own
 *   last group, **Freelancers**, names only: pickable, never a status, a line or a chip, never
 *   under Free or Busy.
 *
 * Never a title, a client or a location of someone else's task: the data holds none. Editing, the
 * task's own booking and its own count are no line against itself. Pure (ADR-0011).
 */

export type PickerPerson = { id: string; name: string; freelance?: boolean };

export type PickerChip = "clashes" | "on_leave" | "leave_requested" | "busy" | "half_day" | "free";

export const PICKER_CHIP_LABELS: Record<PickerChip, string> = {
  clashes: "Clashes",
  on_leave: "On leave",
  leave_requested: "Leave requested",
  busy: "Busy",
  half_day: "Half day",
  free: "Free",
};

/** The chips drawn in the attention colour; the rest are calm ("Free" green, "Half day" plain). */
export const ATTENTION_CHIPS: ReadonlySet<PickerChip> = new Set([
  "clashes",
  "on_leave",
  "leave_requested",
  "busy",
]);

export type PickerRow = {
  memberId: string;
  /** The full name: searched, read out, and on hover. */
  name: string;
  /** As the list shows them: "Asha", "Ravi K". */
  shown: string;
  /** The status under the name, a line each; none while their day is not known. */
  lines: string[];
  chips: PickerChip[];
  /** The word beside the person's chip in the form: "Free", "Clashes", "On leave"; "" for none. */
  short: string;
};

/** What the people are picked for: an event's day and window, or a deadline's day. */
export type PickerWhen =
  | { kind: "event"; date: ISODate; window: EventWindow | null }
  | { kind: "deadline"; date: ISODate };

export type PickerList =
  | {
      kind: "event";
      free: PickerRow[];
      busy: PickerRow[];
      /** The Owner when not busy then: never under Free then (PERMISSIONS §2). */
      owner: PickerRow[];
      /** Freelancers, last, names only (owner, 20 Dec 2026). */
      freelancers: PickerRow[];
    }
  /** A deadline only: one list. Also everyone, with no line, while no day is known. */
  | { kind: "day"; rows: PickerRow[]; freelancers: PickerRow[] };

export type PickerInput = {
  /** In the order they are listed (by name). */
  people: readonly PickerPerson[];
  /** Null until the form has a day. */
  when: PickerWhen | null;
  /** Everyone's rows for the day; null while they are read, or when the read failed. */
  availability: readonly AvailabilityDay[] | null;
  viewerId: string;
  /** The organisation's Owner, so a booking says "booked by Owner". */
  ownerId: string | null;
  /** The task as it stands, when editing. */
  current?: CurrentAssignment | undefined;
};

export { bookingLine };

const FULL_LEAVE: readonly LeaveMark[] = ["leave", "comp_leave"];

/** A half day leaves the person free then: leave does not record which half (owner Q2). */
const HALF_DAY_LINE = "Half day that day";
const REQUESTED_LINE = "Leave requested that day";
const NOT_CHECKED_LINE = "Their day could not be checked";

function eventRow(
  person: PickerPerson,
  row: AvailabilityDay,
  window: EventWindow | null,
  own: { window: EventWindow | null } | null,
  input: PickerInput,
  shown: (name: string) => string,
): { group: "free" | "busy" | "owner"; row: PickerRow } {
  const blocks = withoutOwnBlock(row.eventBlocks, own);
  const clashes = blocks.filter((block) => blockClashes(block, window));
  const onLeave = row.leave !== null && FULL_LEAVE.includes(row.leave);
  const requested = row.leave === "requested";
  const say = (block: EventBlock) => bookingLine(block, input.viewerId, input.ownerId, shown);
  const who = { memberId: person.id, name: person.name, shown: shown(person.name) };

  if (clashes.length > 0 || onLeave || requested) {
    const chips: PickerChip[] = [
      ...(clashes.length > 0 ? (["clashes"] as const) : []),
      ...(onLeave ? (["on_leave"] as const) : []),
      ...(requested ? (["leave_requested"] as const) : []),
    ];
    return {
      group: "busy",
      row: {
        ...who,
        lines: [
          ...clashes.map(say),
          ...(clashes.length === 0 && onLeave ? ["On leave that day"] : []),
          ...(requested ? [REQUESTED_LINE] : []),
        ],
        chips,
        short: chips.map((chip) => PICKER_CHIP_LABELS[chip]).join(" · "),
      },
    };
  }

  // Not busy then. What else they have that day is said, so a tight day is not a surprise.
  const others = blocks.map(say);
  if (person.id === input.ownerId) {
    // The Owner is never said to be Free: only what else they have that day.
    return { group: "owner", row: { ...who, lines: others, chips: [], short: "" } };
  }
  const half = row.leave === "half_day";
  const [first, ...rest] = others;
  return {
    group: "free",
    row: {
      ...who,
      // "Free then" is over them: a line says only what else is on, and a half day.
      lines: half ? [first ? `Half day · ${first}` : HALF_DAY_LINE, ...rest] : others,
      chips: [],
      short: half ? "Half day" : PICKER_CHIP_LABELS.free,
    },
  };
}

function dayRow(
  person: PickerPerson,
  row: AvailabilityDay,
  own: { window: EventWindow | null } | null,
  ownCount: number,
  input: PickerInput,
  shown: (name: string) => string,
): PickerRow {
  const lines = withoutOwnBlock(row.eventBlocks, own).map((block) =>
    bookingLine(block, input.viewerId, input.ownerId, shown),
  );
  const booked = lines.length > 0;
  const onLeave = row.leave !== null && FULL_LEAVE.includes(row.leave);
  if (onLeave) lines.push("On leave that day");
  if (row.leave === "half_day") lines.push(HALF_DAY_LINE);
  if (row.leave === "requested") lines.push(REQUESTED_LINE);
  const due = Math.max(0, row.openTasksDue - ownCount);
  if (due > 0) lines.push(`${due} ${due === 1 ? "task" : "tasks"} already due`);
  // The status beside the name. Busy is a booking only (events, booked hours): tasks due that
  // day are said, never counted as busy. The Owner is never said to be Free (PERMISSIONS §2).
  const isOwner = person.id === input.ownerId;
  const chip: PickerChip | null = onLeave
    ? "on_leave"
    : row.leave === "requested"
      ? "leave_requested"
      : booked
        ? "busy"
        : row.leave === "half_day"
          ? "half_day"
          : isOwner
            ? null
            : "free";
  return {
    memberId: person.id,
    name: person.name,
    shown: shown(person.name),
    // Nothing that day: the "Free" chip says it. The Owner's day is never claimed empty (their
    // leave is not in the answer): no line and no chip.
    lines,
    chips: chip ? [chip] : [],
    short: chip ? PICKER_CHIP_LABELS[chip] : "",
  };
}

/** The picker's rows: the people in their order, grouped for an event. */
export function pickerList(input: PickerInput): PickerList {
  const { when, availability, current } = input;
  const shown = nameShortener(input.people.map((person) => person.name));
  const unknown = (person: PickerPerson): PickerRow => ({
    memberId: person.id,
    name: person.name,
    shown: shown(person.name),
    lines: [],
    chips: [],
    short: "",
  });
  // Freelancers are offered by name only, last; never with a status (owner, 20 Dec 2026).
  const freelancers = input.people.filter((person) => person.freelance).map(unknown);
  const people = input.people.filter((person) => !person.freelance);
  if (!when || !availability) return { kind: "day", rows: people.map(unknown), freelancers };

  const rows = new Map<string, AvailabilityDay>();
  for (const row of availability) if (row.day === when.date) rows.set(row.memberId, row);
  const wasOn = (id: string) => current?.open === true && current.memberIds.includes(id);
  const ownBlock = (id: string) =>
    current && wasOn(id) && current.eventDate === when.date
      ? { window: current.eventWindow }
      : null;

  if (when.kind === "deadline") {
    return {
      kind: "day",
      freelancers,
      rows: people.map((person) => {
        const row = rows.get(person.id);
        if (!row) return unknown(person);
        const ownCount = current && wasOn(person.id) && current.dueDate === when.date ? 1 : 0;
        return dayRow(person, row, ownBlock(person.id), ownCount, input, shown);
      }),
    };
  }

  const groups: Record<"free" | "busy" | "owner", PickerRow[]> = { free: [], busy: [], owner: [] };
  for (const person of people) {
    const row = rows.get(person.id);
    // A person with no answer is offered, and "Free then" over them is not left to claim it.
    if (!row) {
      if (person.id === input.ownerId) groups.owner.push(unknown(person));
      else groups.free.push({ ...unknown(person), lines: [NOT_CHECKED_LINE] });
    } else {
      const placed = eventRow(person, row, when.window, ownBlock(person.id), input, shown);
      groups[placed.group].push(placed.row);
    }
  }
  return { kind: "event", ...groups, freelancers };
}

function fold(text: string): string {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** "Find a person": the rows whose name holds what was typed, whatever its case or accents. */
export function searchPicker(list: PickerList, query: string): PickerList {
  const needle = fold(query);
  if (!needle) return list;
  const keep = (rows: readonly PickerRow[]) =>
    rows.filter((row) => fold(row.name).includes(needle));
  return list.kind === "event"
    ? {
        kind: "event",
        free: keep(list.free),
        busy: keep(list.busy),
        owner: keep(list.owner),
        freelancers: keep(list.freelancers),
      }
    : { kind: "day", rows: keep(list.rows), freelancers: keep(list.freelancers) };
}

export function pickerCount(list: PickerList): number {
  return (
    list.freelancers.length +
    (list.kind === "event"
      ? list.free.length + list.busy.length + list.owner.length
      : list.rows.length)
  );
}

/** A row by person, for the chips in the form. */
export function pickerRowOf(list: PickerList, memberId: string): PickerRow | null {
  const rows = [
    ...(list.kind === "event" ? [...list.free, ...list.busy, ...list.owner] : list.rows),
    ...list.freelancers,
  ];
  return rows.find((row) => row.memberId === memberId) ?? null;
}

function dayWords(date: ISODate): string {
  // Noon IST names the day without any risk of a timezone edge.
  return formatIST(`${date}T12:00:00+05:30`, "EEE d MMM");
}

/**
 * The line under "Who's on it?": "Shoot · Sat 14 Nov · 3:00 pm – 5:00 pm" (the app's one time
 * format), "· all day" for an event with no time, "Normal · due Sat 14 Nov, 6:00 pm" for a
 * deadline, and what to pick first while there is no day.
 */
export function pickerSubtitle(input: {
  typeName: string;
  event: boolean;
  when: PickerWhen | null;
  /** The deadline's instant, for a deadline-only task. */
  dueAt: string | null;
}): string {
  const { when } = input;
  if (!when) {
    return `${input.typeName} · ${input.event ? "pick the day to see who is free" : "pick the deadline to see their day"}`;
  }
  if (when.kind === "deadline") {
    return `${input.typeName} · due ${input.dueAt ? formatDateTime(input.dueAt, "EEE d MMM") : dayWords(when.date)}`;
  }
  const time = when.window ? timeRange(when.window.startAt, when.window.endAt) : "all day";
  return `${input.typeName} · ${dayWords(when.date)} · ${time}`;
}

/** "2 chosen · Asha Rao, Ravi Kumar" at the sheet's foot; "Nobody chosen yet". */
export function chosenLine(names: readonly string[]): string {
  if (names.length === 0) return "Nobody chosen yet";
  return `${names.length} chosen · ${names.join(", ")}`;
}

/** "2 chosen · Asha Rao (primary owner)" in the dialog's footer. */
export function chosenOwnerLine(count: number, primaryName: string | null): string {
  if (count === 0) return "Nobody chosen yet";
  return `${count} chosen${primaryName ? ` · ${primaryName} (primary owner)` : ""}`;
}

/**
 * The day's note above Who's on it? when the task's day is off for everyone (owner's walk, 19 Dec
 * 2026: on a Sunday everyone read Free with no word why): "Sunday is a weekly off", or the
 * holiday's "‹name› is a holiday". Null on a working day. The chips stay as they are.
 */
export function dayOffNote(
  date: ISODate | null,
  weeklyOffDays: readonly number[],
  holidays: readonly { date: ISODate; name: string }[],
): string | null {
  if (!date) return null;
  const holiday = holidays.find((item) => item.date === date);
  if (holiday) return `${holiday.name} is a holiday`;
  const weekday = istWeekday(date);
  return weeklyOffDays.includes(weekday) ? `${WEEKDAY_NAMES[weekday].long} is a weekly off` : null;
}
