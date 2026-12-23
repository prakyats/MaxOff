import { formatIST, compactTime, type ISODate, istDayStart } from "@/core/time";

import { dueCount, type CalendarDay, type EventItem } from "./calendar";

/**
 * What a day's box in the month shows (6.4b; Kickoff 6 decision 25 C, **amended by the owner
 * 2026-10-08**: the box's limited space goes first to what the Owner and Admins act on). At most
 * `MAX_STRIPS` lines; a day with more keeps one line fewer and ends in "+N more" (PP-calendar-14:
 * the box never grows or clips; the line opens the day like the rest of the box), in this priority:
 * 1. the events: shoots, site visits and meetings (the task type's colour, the title), in the
 *    Owner's order of the types;
 * 2. what is due, each a named chip (PP-calendar-5, V5b: "Test 4", not "1 due"): red for a past
 *    day's open tasks (overdue), else amber, its type's colour on the edge;
 * 2b. client work (SCOPE §6, the approved calendar sample): each open deliverable an outlined chip,
 *    the client first ("Shetty · Reel 1"), red outlined when late;
 * 3. the holiday: a thin green strip with its name (cut for space, the date number turns green);
 * 4. others' events, an Admin's view (grey, dotted, "Ravi busy", decision 13);
 * 5. leave, last and at most one line a day: a bar in the leave tone along the bottom of the box,
 *    continuous across consecutive leave days of a week row, "Asha · On leave" for one person and
 *    "2 on leave" for several (PP-calendar-3, V5b). It is the first thing cut when the box is full,
 *    and "+N" counts it. Who, which type and a half day are in the day's detail only.
 * Only an overdue chip is red. **The phone's full month counts instead** (v1.7.1's day cells, restored
 * in the v1.8 fix round: the owner never approved named chips there, a seventh of a phone cuts them
 * to a letter): 2 and 2b are one compact count, "3 due" in amber, a past day's open work a red pill
 * with the count (`StripMode` "counts"). On a phone's compact month
 * each kind present is one thin bar with no text (`compactBars`). Every label is one line,
 * ellipsised by the view. Pure (ADR-0011): the views draw what this says.
 */

export const MAX_STRIPS = 3;

/** The holiday strip's colour (decision 25: green): the `--holiday` token, both themes (DESIGN.md §4). */
export const HOLIDAY_COLOR = "var(--holiday)";

export type Strip =
  | {
      kind: "event";
      key: string;
      /** The title, on a phone. */
      label: string;
      /** "Brand reel · 10:00 am · Client" on a laptop (decision 25 C 2; title first, PP-calendar-2). */
      long: string;
      color: string;
      completed: boolean;
      taskId: string;
    }
  | {
      kind: "due";
      key: string;
      /** The task's or the deliverable's title. */
      label: string;
      tone: "due" | "overdue";
      /** On hold (v1.9 W8): amber "due", never overdue, and it says "On hold". */
      held?: boolean;
      /** The task type's colour; null for a deliverable (no type: the tone's colour). */
      color: string | null;
    }
  | {
      /**
       * A client deliverable (SCOPE §6, the approved calendar sample): an outlined chip with the
       * box icon, the client first, "Shetty · Reel 1" (the Owner reads the month as "which client
       * is due when"; owner 19 Dec 2026, as live); red outlined when late (its planned day is past
       * and it is still open).
       */
      kind: "item";
      key: string;
      /** "Shetty · Reel 1": the client first. */
      label: string;
      client: string;
      title: string;
      late: boolean;
      /** Its project is On hold (v1.9 W8): never late, and it says "On hold". */
      held?: boolean;
    }
  | {
      /**
       * The phone's full month (v1.7.1): what is due, the tasks and the open deliverables, as one
       * count, "3 due" in amber, "1 overdue" (a red pill with the count) on a past day.
       */
      kind: "tasks";
      key: string;
      tone: "due" | "overdue";
      count: number;
      label: string;
    }
  | { kind: "holiday"; key: string; label: string }
  | { kind: "busy"; key: string; label: string }
  | {
      kind: "leave";
      key: string;
      /** "Asha", or how many: "2". The laptop's bar draws the hourglass beside it while they wait. */
      who: string;
      /** "Asha · On leave", "Asha · Half day", "Asha · Leave requested" or "2 on leave". */
      label: string;
      /**
       * "Asha": the laptop bar's wording where the words have no room (v1.8, owner 23 Oct: a leave
       * bar never truncates), the leave icon beside it; "2 on leave" stays as it is. Never another
       * word for leave (owner's audit, 19 Dec 2026: one set of words).
       */
      short: string;
      /**
       * One person's photo for the laptop bar's last wording, the photo and the leave icon, where
       * even "Asha" has no room (owner 23 Oct); null for several people ("2 on leave" stays).
       */
      person: { id: string; name: string; avatarFileId: string | null } | null;
      /**
       * "Asha, on leave", "Asha, on leave, half day", "2 on leave": what a screen reader hears,
       * the first name always in full, whichever wording the bar shows.
       */
      spoken: string;
      pending: boolean;
    };

export type DayStrips = {
  /** The lines the box shows, in priority order (the leave bar, when shown, is the last). */
  strips: Strip[];
  /** How many were cut for space ("+N more", its own last line), leave included. */
  more: number;
  /** The day has a holiday its box had no room for: the date number turns green. */
  holidayHidden: boolean;
};

/** An event's place among the strips: its type's rank, then its start (all-day first), then title. */
function eventOrder(a: EventItem, b: EventItem): number {
  if (a.rank !== b.rank) return a.rank - b.rank;
  if (a.startAt !== b.startAt) {
    if (a.startAt === null) return -1;
    if (b.startAt === null) return 1;
    return new Date(a.startAt).getTime() - new Date(b.startAt).getTime();
  }
  return a.title.localeCompare(b.title);
}

/**
 * "Brand reel · 10:00 am · Client", or "Brand reel" for an all-day event with no client: the title
 * first, never the time alone (PP-calendar-2, V5b).
 */
export function eventStripText(event: EventItem): string {
  const time = event.startAt ? ` · ${compactTime(event.startAt)}` : "";
  const client = event.clientName ? ` · ${event.clientName}` : "";
  return `${event.title}${time}${client}`;
}

/** The first word of a name: "Ravi" for "Ravi Kumar" (strips are narrow). */
function firstName(name: string): string {
  return name.split(/\s+/)[0] ?? name;
}

export type DueBadge = {
  tone: "due" | "overdue";
  count: number;
  label: string;
};

/**
 * The count of what is due that day (the open tasks and deliverables), "3 due"; on a past day they
 * are overdue, "1 overdue". The phone's compact dot and what a day's box says to a screen reader;
 * the boxes themselves name each one. Nothing when none is due.
 */
export function dueBadge(day: CalendarDay, today: ISODate): DueBadge | null {
  // Client items join the count (kickoff 7 decision 21).
  const count = dueCount(day);
  if (count === 0) return null;
  return day.date < today
    ? { tone: "overdue", count, label: `${count} overdue` }
    : { tone: "due", count, label: `${count} due` };
}

/**
 * The calendar's one set of leave words (owner's audit, 19 Dec 2026): "On leave", "Half day",
 * "Comp leave" (the Owner reads the type) and, for a request still waiting, "Leave requested".
 */
export function leaveWordFor(item: { label: string; half: boolean; pending: boolean }): string {
  if (item.pending) return "Leave requested";
  if (item.half) return "Half day";
  return item.label === "Comp leave" ? "Comp leave" : "On leave";
}

/** The day's leave as one line: "Asha · On leave" for one person, "N on leave" for several. */
export function leaveLine(day: CalendarDay): Extract<Strip, { kind: "leave" }> | null {
  const off = new Map<string, (typeof day.leave)[number]>();
  for (const item of day.leave) if (!off.has(item.memberId)) off.set(item.memberId, item);
  const people = [...off.values()];
  const [only] = people;
  if (!only) return null;
  if (people.length === 1) {
    const who = only.own ? "You" : firstName(only.name);
    return {
      kind: "leave",
      key: "leave",
      who,
      label: `${who} · ${leaveWordFor(only)}`,
      // A request still waiting keeps its status in every wording (owner's recheck, 20 Dec 2026):
      // the name alone would read as approved leave; where the words have no room, "Requested".
      short: only.pending ? `${who} · Requested` : who,
      person: { id: only.memberId, name: only.name, avatarFileId: only.avatarFileId ?? null },
      spoken: `${who}, ${leaveWordFor(only).toLowerCase()}`,
      pending: only.pending,
    };
  }
  const pending = people.every((item) => item.pending);
  const several = pending ? `${people.length} · Leave requested` : `${people.length} on leave`;
  return {
    kind: "leave",
    key: "leave",
    who: `${people.length}`,
    label: several,
    short: pending ? `${people.length} · Requested` : several,
    person: null,
    spoken: pending ? `${people.length}, leave requested` : several,
    pending,
  };
}

/**
 * How a box tells what is due: "named", a chip each (the laptop's month), or "counts", one count
 * (the phone's full month, v1.7.1).
 */
export type StripMode = "named" | "counts";

/** Every line a day could show, in priority order (before the cut). */
export function allStrips(day: CalendarDay, today: ISODate, mode: StripMode = "named"): Strip[] {
  const strips: Strip[] = [];
  for (const event of [...day.events].sort(eventOrder)) {
    strips.push({
      kind: "event",
      key: `event-${event.id}`,
      label: event.title,
      long: eventStripText(event),
      color: event.color,
      completed: event.completed,
      taskId: event.id,
    });
  }
  const tone = day.date < today ? "overdue" : "due";
  const badge = mode === "counts" ? dueBadge(day, today) : null;
  if (badge) strips.push({ kind: "tasks", key: "tasks", ...badge });
  for (const due of mode === "counts" ? [] : day.due) {
    strips.push({
      kind: "due",
      key: `due-${due.id}`,
      label: due.title,
      tone: due.held === true ? "due" : tone,
      color: due.color,
      ...(due.held === true ? { held: true } : {}),
    });
  }
  // Client work after the tasks (SCOPE §6: timed tasks, due tasks, client work, "+N more").
  for (const item of mode === "counts" ? [] : day.items) {
    if (item.done) continue;
    strips.push({
      kind: "item",
      key: `item-${item.id}`,
      label: `${item.client} · ${item.title}`,
      client: item.client,
      title: item.title,
      late: day.date < today && item.held !== true,
      ...(item.held === true ? { held: true } : {}),
    });
  }
  if (day.holiday) strips.push({ kind: "holiday", key: "holiday", label: day.holiday });
  const busy = new Map<string, string>();
  for (const block of day.busy) busy.set(block.memberId, block.name);
  for (const [memberId, name] of busy) {
    strips.push({ kind: "busy", key: `busy-${memberId}`, label: `${firstName(name)} busy` });
  }
  const leave = leaveLine(day);
  if (leave) strips.push(leave);
  return strips;
}

/**
 * The lines a day's box shows: all of them when they fit in `max`, else `max - 1` and a "+N more"
 * line for the rest, the line counted in `max` (PP-calendar-14; leave cut first).
 */
export function dayStrips(
  day: CalendarDay,
  today: ISODate,
  mode: StripMode = "named",
  max = MAX_STRIPS,
): DayStrips {
  const strips = allStrips(day, today, mode);
  const shown = strips.length <= max ? strips : strips.slice(0, max - 1);
  return {
    strips: shown,
    more: strips.length - shown.length,
    holidayHidden: day.holiday !== null && !shown.some((strip) => strip.kind === "holiday"),
  };
}

export type Bar = {
  kind: "event" | "holiday" | "busy" | "leave";
  color: string | null;
  /** A leave bar whose every request still waits: amber, as the requested strip (owner 20 Dec 2026). */
  pending?: true;
};

/**
 * The compact month's bars (decision 25 A 2): one thin bar per kind present, no text, in the
 * strips' priority (the tasks are the box's dot); an event bar takes the first event's colour.
 * Grey kinds carry no colour; leave that is only requested is amber (owner 20 Dec 2026).
 */
export function compactBars(day: CalendarDay): Bar[] {
  const bars: Bar[] = [];
  const events = [...day.events].sort(eventOrder);
  if (events[0]) bars.push({ kind: "event", color: events[0].color });
  if (day.holiday) bars.push({ kind: "holiday", color: HOLIDAY_COLOR });
  if (day.busy.length > 0) bars.push({ kind: "busy", color: null });
  if (day.leave.length > 0) {
    const pending = day.leave.every((item) => item.pending);
    bars.push(
      pending ? { kind: "leave", color: null, pending: true } : { kind: "leave", color: null },
    );
  }
  return bars;
}

/** What a day's box says to a screen reader: the date, then each thing on it. */
export function dayLabel(day: CalendarDay, today: ISODate): string {
  const parts = [formatIST(istDayStart(day.date), "EEEE d MMMM")];
  if (day.date === today) parts.push("today");
  if (day.weeklyOff) parts.push("weekly off");
  // What is due is said once, as the count ("2 due"; the day's dialog names them).
  const badge = dueBadge(day, today);
  let dueSaid = false;
  for (const strip of allStrips(day, today)) {
    if (strip.kind === "due" || strip.kind === "item" || strip.kind === "tasks") {
      if (!dueSaid && badge) parts.push(badge.label);
      dueSaid = true;
    } else if (strip.kind === "leave") parts.push(strip.spoken);
    else parts.push(strip.label);
  }
  return parts.join(", ");
}
