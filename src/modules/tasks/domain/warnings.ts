import { bookedByWord, bookingTime } from "@/core/lib/booking-words";
import { formatIST, type ISODate } from "@/core/time";

/**
 * Assignment warnings (4.3; WORKFLOWS §3.1 "Assignment warnings", kickoff 4 decisions 11–13).
 * Computed in the dialog from `member_availability()` (an Admin never reads anyone's leave
 * directly, PERMISSIONS §2), shown per person before saving, never blocking; a person kept despite
 * one is sent to `task_create` / `task_update_assignment`, which records it as overridden.
 *
 * - `workload`: the person already has at least `threshold` open tasks due that IST day
 *   (freelancers count).
 * - `overlap`: one of their event tasks overlaps this task's event window (no end = one hour).
 *   Since v6.0 (owner 13 Nov 2026) a date-only event is busy all day: it clashes with every
 *   event that day, and a new date-only event clashes with anything the person has that day.
 *   Said as the picker says the booking, after the person's name (owner, 10 Dec 2026): "Ravi
 *   clashes with Shoot 2:00 pm – 4:00 pm · booked by Nikhil Rao", "… clashes with Meeting all
 *   day · booked by you". The other kinds read "‹name›: ‹text›".
 * - `on_leave`: approved leave, a half day or comp leave on the deadline's date or the event's,
 *   or a pending request ("Leave requested"). Never for a freelancer: their `leave` is always null.
 */

export type WarningKind = "workload" | "overlap" | "on_leave";

export type LeaveMark = "leave" | "half_day" | "comp_leave" | "requested";

/** One person on one IST day, as `member_availability()` answers it. */
export type AvailabilityDay = {
  memberId: string;
  day: ISODate;
  openTasksDue: number;
  eventBlocks: EventBlock[];
  leave: LeaveMark | null;
};

/**
 * One of a person's event tasks that day, as `member_availability()` answers it (v6.0): the time
 * (no start = a date-only event, busy all day), the task's type and who booked it. Never a title.
 */
export type EventBlock = {
  startAt: string | null;
  endAt: string | null;
  typeName?: string | null;
  bookedById?: string | null;
  bookedByName?: string | null;
};

/** An event's busy window: both instants, the end already defaulted to one hour after the start. */
export type EventWindow = { startAt: string; endAt: string };

export type AssignmentWarning = {
  kind: WarningKind;
  memberId: string;
  /** What the dialog showed, stored with the override (`task_warnings.details`). */
  details: Record<string, string | number>;
  /** The line under the person: "4 tasks already due on 3 Oct". */
  text: string;
};

/** What the form's line draws of a warning. */
export type WarningLine = Pick<AssignmentWarning, "kind" | "text">;

/** The task as it stands, when editing: its own count and block are no warning against itself. */
export type CurrentAssignment = {
  memberIds: readonly string[];
  dueDate: ISODate;
  eventDate: ISODate | null;
  eventWindow: EventWindow | null;
  /** Not completed or cancelled: only an open task is in the person's count. */
  open: boolean;
};

export type WarningInput = {
  memberIds: readonly string[];
  dueDate: ISODate | null;
  eventDate: ISODate | null;
  eventWindow: EventWindow | null;
  threshold: number;
  availability: readonly AvailabilityDay[];
  current?: CurrentAssignment | undefined;
  /** Who is looking, so their own booking says "booked by you". */
  viewerId?: string | undefined;
  /** The organisation's Owner, so the Owner's booking says "booked by Owner". */
  ownerId?: string | null | undefined;
};

const HOUR_MS = 60 * 60 * 1000;

/** The event window a task blocks: no end = one hour from the start (kickoff 4 decision 12). */
export function eventWindow(startAt: string | null, endAt: string | null): EventWindow | null {
  if (!startAt) return null;
  const end = endAt ?? new Date(Date.parse(startAt) + HOUR_MS).toISOString();
  return { startAt, endAt: end };
}

function overlaps(a: EventWindow, b: EventWindow): boolean {
  return Date.parse(a.startAt) < Date.parse(b.endAt) && Date.parse(b.startAt) < Date.parse(a.endAt);
}

function sameWindow(a: EventWindow, b: EventWindow): boolean {
  return (
    Date.parse(a.startAt) === Date.parse(b.startAt) && Date.parse(a.endAt) === Date.parse(b.endAt)
  );
}

/** A timed block's window; null for a date-only one (busy all day). */
function blockWindow(block: EventBlock): EventWindow | null {
  return block.startAt ? eventWindow(block.startAt, block.endAt) : null;
}

/**
 * The person's blocks without this task's own one (editing, the event not moved): the block with
 * the same window, or a date-only block for a date-only event, dropped once.
 */
export function withoutOwnBlock(
  blocks: readonly EventBlock[],
  own: { window: EventWindow | null } | null,
): EventBlock[] {
  const rest = [...blocks];
  if (!own) return rest;
  const at = rest.findIndex((block) => {
    const other = blockWindow(block);
    return own.window === null ? other === null : other !== null && sameWindow(other, own.window);
  });
  if (at >= 0) rest.splice(at, 1);
  return rest;
}

/** Whether a block clashes with an event that day: a date-only one on either side always does. */
export function blockClashes(block: EventBlock, window: EventWindow | null): boolean {
  const other = blockWindow(block);
  return window === null || other === null || overlaps(other, window);
}

/**
 * The person's blocks that clash with an event on the same day (v6.0): `window` null is a
 * date-only event, which clashes with every block; a date-only block clashes with every window.
 * `own` drops this task's own block, once, when editing and the event has not moved.
 */
export function clashingBlocks(
  blocks: readonly EventBlock[],
  window: EventWindow | null,
  options: { own: { window: EventWindow | null } | null },
): EventBlock[] {
  return withoutOwnBlock(blocks, options.own).filter((block) => blockClashes(block, window));
}

function dayLabel(date: ISODate): string {
  // Noon IST names the day without any risk of a timezone edge.
  return formatIST(`${date}T12:00:00+05:30`, "d MMM");
}

/**
 * A booking as the picker and the calendar say it (v6.0): "Shoot 2:00 pm – 4:00 pm · booked by
 * Nikhil Rao"; "Shoot all day · booked by you"; "booked by Owner" for the Owner's. `shown`: how a
 * list names whoever booked it (the picker's first names); the full name without it.
 */
export function bookingLine(
  block: EventBlock,
  viewerId: string,
  ownerId: string | null,
  shown: (name: string) => string = (name) => name,
): string {
  const time = block.startAt ? bookingTime(block) : "all day";
  const by = bookedByWord(
    { id: block.bookedById ?? null, name: block.bookedByName ?? null },
    viewerId,
    ownerId,
  );
  const booker = by === null || by === "you" || by === "Owner" ? by : shown(by);
  return `${block.typeName?.trim() || "Event"} ${time}${booker ? ` · booked by ${booker}` : ""}`;
}

const LEAVE_TEXT: Record<LeaveMark, string> = {
  leave: "On leave",
  half_day: "On a half day",
  comp_leave: "On comp leave",
  requested: "Leave requested",
};

/**
 * The warnings for each person, in the order of `memberIds`, then workload, overlap, leave. One
 * of each kind per person at most (the deadline's day first for leave, then the event's).
 */
export function assignmentWarnings(input: WarningInput): AssignmentWarning[] {
  const byKey = new Map<string, AvailabilityDay>();
  for (const row of input.availability) byKey.set(`${row.memberId}|${row.day}`, row);
  const current = input.current;
  const warnings: AssignmentWarning[] = [];

  for (const memberId of input.memberIds) {
    const wasOn = current?.open === true && current.memberIds.includes(memberId);

    if (input.dueDate) {
      const row = byKey.get(`${memberId}|${input.dueDate}`);
      if (row) {
        // Editing: this task is already in their count on its current day.
        const own = wasOn && current?.dueDate === input.dueDate ? 1 : 0;
        const others = Math.max(0, row.openTasksDue - own);
        if (others >= input.threshold) {
          warnings.push({
            kind: "workload",
            memberId,
            details: { date: input.dueDate, open_tasks: others, threshold: input.threshold },
            text: `${others} ${others === 1 ? "task" : "tasks"} already due on ${dayLabel(input.dueDate)}`,
          });
        }
      }
    }

    if (input.eventDate) {
      const row = byKey.get(`${memberId}|${input.eventDate}`);
      if (row) {
        const clash = clashingBlocks(row.eventBlocks, input.eventWindow, {
          own:
            wasOn && current?.eventDate === input.eventDate
              ? { window: current.eventWindow }
              : null,
        })[0];
        if (clash) {
          const window = blockWindow(clash);
          warnings.push({
            kind: "overlap",
            memberId,
            // What `task_create` accepts for an overlap (date, start_at, end_at): a date-only
            // booking is the date alone.
            details: window
              ? { date: input.eventDate, start_at: window.startAt, end_at: window.endAt }
              : { date: input.eventDate },
            text: `clashes with ${bookingLine(clash, input.viewerId ?? "", input.ownerId ?? null)}`,
          });
        }
      }
    }

    const leaveDays = [input.dueDate, input.eventDate].filter(
      (day, index, days): day is ISODate => day !== null && days.indexOf(day) === index,
    );
    for (const day of leaveDays) {
      const leave = byKey.get(`${memberId}|${day}`)?.leave ?? null;
      if (!leave) continue;
      warnings.push({
        kind: "on_leave",
        memberId,
        details: { date: day, leave },
        text: `${LEAVE_TEXT[leave]} on ${dayLabel(day)}`,
      });
      break;
    }
  }
  return warnings;
}

/**
 * What the form says under the people once their day is known. On a **late** answer their chips say nothing (a
 * word there would move the form), so whoever is Busy on the deadline's day, booked at some hour and nothing
 * more to warn about, is said here: together on one line, "Ravi Kumar, Kiran Rao: Busy on 31 Dec" (`together`,
 * `busyOn`), or first on that person's own warning, "Busy · 5 tasks already due on 31 Dec", so that nobody takes
 * a second line. `busy` is only read: it is never a warning, never counted and never recorded.
 */
export function dayNotes(
  warnings: readonly AssignmentWarning[],
  busy: readonly string[],
): { lines: (WarningLine & { memberId: string })[]; together: string[] } {
  const said = new Set<string>();
  const lines = warnings.map(({ memberId, kind, text }) => {
    const first = busy.includes(memberId) && !said.has(memberId);
    said.add(memberId);
    return { memberId, kind, text: first ? `Busy · ${text}` : text };
  });
  return { lines, together: busy.filter((memberId) => !said.has(memberId)) };
}

/** "Busy on 31 Dec". */
export function busyOn(date: ISODate): string {
  return `Busy on ${dayLabel(date)}`;
}

/**
 * The most a check can say about one person on these days: the room the form keeps while an answer is on its
 * way, so what lands moves nothing under it. The lines are one a kind (a count of two digits, the longest
 * leave there is); a clash is its own, longer one: the longest type, the widest time and the longest name.
 * With no event, the first says Busy too (`dayNotes`).
 */
export function widestWarnings(input: {
  dueDate: ISODate | null;
  eventDate: ISODate | null;
  typeNames: readonly string[];
  names: readonly string[];
}): { lines: WarningLine[]; clash: WarningLine | null } {
  const day = input.dueDate ?? input.eventDate;
  if (!day) return { lines: [], clash: null };
  const longest = (words: readonly string[]) =>
    words.reduce((a, b) => (b.length > a.length ? b : a), "");
  const booking: EventBlock = {
    startAt: `${day}T10:30:00+05:30`,
    endAt: `${day}T12:45:00+05:30`,
    typeName: longest(input.typeNames),
    bookedByName: longest(input.names),
  };
  return {
    lines: [
      {
        kind: "workload",
        text: `${input.eventDate ? "" : "Busy · "}10 tasks already due on ${dayLabel(day)}`,
      },
      { kind: "on_leave", text: `${LEAVE_TEXT.requested} on ${dayLabel(day)}` },
    ],
    clash: input.eventDate
      ? { kind: "overlap", text: `clashes with ${bookingLine(booking, "", null)}` }
      : null,
  };
}

/** The IST days a check needs availability for: the deadline's and the event's. */
export function availabilityDays(dueDate: ISODate | null, eventDate: ISODate | null): ISODate[] {
  return [dueDate, eventDate].filter(
    (day, index, days): day is ISODate => day !== null && days.indexOf(day) === index,
  );
}

/**
 * Which warnings an edit records (4B): the people added, and everyone kept when the deadline's
 * day or the event's time moved. A warning about someone already on the task, for a day that did
 * not change, was the creator's call at the time and is not recorded again.
 */
export function warningsToRecord(
  warnings: readonly AssignmentWarning[],
  change: { added: readonly string[]; datesMoved: boolean },
): AssignmentWarning[] {
  if (change.datesMoved) return [...warnings];
  return warnings.filter((warning) => change.added.includes(warning.memberId));
}

/** The shape `task_create` and `task_update_assignment` take (`warnings` jsonb). */
export function warningsPayload(
  warnings: readonly AssignmentWarning[],
): { kind: WarningKind; member_id: string; details: Record<string, string | number> }[] {
  return warnings.map((warning) => ({
    kind: warning.kind,
    member_id: warning.memberId,
    details: warning.details,
  }));
}
