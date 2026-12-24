import { formatIST, formatTime, istDayStart } from "@/core/time";
import { displayName } from "@/core/lib/display-name";

import {
  type AttendanceChoice,
  type AttendanceState,
  type DayStatus,
  STATUS_LABELS,
} from "./choices";
import type { Half } from "./hours";

/** `attendance_events.action` (DATA-MODEL §3). */
export const ATTENDANCE_EVENT_ACTIONS = [
  "submitted",
  "proposed_absent",
  "derived_from_leave",
  "approved",
  "corrected",
  "logout",
  "overtime_flagged",
  "started",
  "ended",
  "late_cleared",
  "late_clear_undone",
] as const;
export type AttendanceEventAction = (typeof ATTENDANCE_EVENT_ACTIONS)[number];

export function isEventAction(value: string): value is AttendanceEventAction {
  return (ATTENDANCE_EVENT_ACTIONS as readonly string[]).includes(value);
}

/** Who wrote an event, from the member's side: themselves, the Owner, or MaxOff itself. */
export type EventActor = "you" | "owner" | "system";

export type HistoryEvent = {
  id: number;
  action: AttendanceEventAction;
  fromStatus: DayStatus | null;
  toStatus: DayStatus | null;
  reason: string | null;
  actor: EventActor;
  at: string;
};

/**
 * v2.0.1: the approved leave behind a day, as far as its label needs it: the linked request's half
 * and comp (a half day, or a split day's morning: `leave_request_id`), and a split day's afternoon
 * (`second_leave_request_id`). Null when no leave is linked.
 */
export type DayLeave = {
  /** The linked half day's half off; null for a full day or an older half day. */
  half: Half | null;
  /** It used a comp credit (a ½ comp day). */
  comp: boolean;
  /** The afternoon of a day off made of two half days. */
  second: { half: Half | null; comp: boolean } | null;
};

/**
 * What a decided day was, in plain words (v2.0.1): "Off · ½ comp + ½ leave" for a split day (one
 * comp half, one ordinary half; two ordinary halves are "Leave", two comp halves "Comp leave"),
 * and a half day says its half: "Half day · morning off", "Half day · comp · afternoon off".
 */
export function dayStatusLabel(status: DayStatus, leave: DayLeave | null | undefined): string {
  if (leave?.second && (status === "leave" || status === "comp_leave")) {
    const comps = Number(leave.comp) + Number(leave.second.comp);
    if (comps === 1) return "Off · ½ comp + ½ leave";
    return STATUS_LABELS[comps === 2 ? "comp_leave" : "leave"];
  }
  if (status === "half_day" && leave) {
    const parts: string[] = [STATUS_LABELS.half_day];
    if (leave.comp) parts.push("comp");
    if (leave.half) parts.push(`${leave.half} off`);
    return parts.join(" · ");
  }
  return STATUS_LABELS[status];
}

/** One of the member's own attendance days, as the history needs it (`data/attendance.ts`). */
export type HistoryDay = {
  id: string;
  workDate: string;
  state: AttendanceState;
  submittedChoice: AttendanceChoice | null;
  finalStatus: DayStatus | null;
  isDayOff: boolean;
  workedOnLeave: boolean;
  /** The Start day and End day taps (3b.1; a 2.x sign-in day was backfilled onto them, 3c.1). */
  startedAt: string | null;
  endedAt: string | null;
  endNotRecorded: boolean;
  overtimeFlag: boolean;
  overtimeReason: string | null;
  events: HistoryEvent[];
  /** v1.9 W4: a Late start (minutes after the start time) and its one-line reason. */
  lateMinutes?: number | null;
  lateReason?: string | null;
  /** v7.2: what a Late the Owner cleared was, in minutes (`lateMinutes` is null then). */
  clearedMinutes?: number | null;
  /** v1.9 W4: how the day's last early-leave request ended, when it is one the day shows. */
  earlyLeave?: "approved" | "left_unanswered" | "corrected" | null;
  /** v2.0.1: the leave linked to the day, for its label (`dayStatusLabel`). */
  leave?: DayLeave | null;
};

/** "Late 22 min", "Late 1 h 5 min": a Late start (v1.9 W4); null for a day that wasn't one. */
function lateWords(day: Pick<HistoryDay, "lateMinutes">): string | null {
  return day.lateMinutes == null ? null : `Late ${lateLength(day.lateMinutes)}`;
}

function lateLength(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = `${Math.floor(minutes / 60)} h`;
  return minutes % 60 === 0 ? hours : `${hours} ${minutes % 60} min`;
}

/** "Late 22 min · “Traffic”": the same as a flag, with its reason (the screens sample §6). */
function lateFlag(day: Pick<HistoryDay, "lateMinutes" | "lateReason">): string | null {
  const late = lateWords(day);
  return late && day.lateReason ? `${late} · “${day.lateReason}”` : late;
}

const EARLY_FLAGS = {
  approved: "Left early, approved",
  left_unanswered: "Left early, not answered",
  corrected: "Left early, corrected",
} as const;

/**
 * The day's start and end, as the history shows them: the Start day and End day taps (a day
 * recorded the 2.x way carries its sign-in and sign-out there since the 3c.1 backfill, kickoff 3b
 * decision 31). "not recorded" names the nightly flag; "—" is a time that never came.
 */
export function dayTimes(day: Pick<HistoryDay, "startedAt" | "endedAt" | "endNotRecorded">): {
  start: string;
  end: string;
} {
  return {
    start: day.startedAt ? clockTime(day.startedAt) : "—",
    end: day.endedAt ? clockTime(day.endedAt) : day.endNotRecorded ? "not recorded" : "—",
  };
}

/**
 * The table's "Start · end" (the approved pull-in sample, V5b-D): both taps ("10:04 am · 6:40 pm");
 * **"Not recorded"** for whichever side is missing on a working day ("Not recorded · 6:40 pm",
 * "10:04 am · Not recorded", v1.8 pull-in item 2), or alone when neither came; and "—" on a day
 * away (leave, comp leave or a day off) where none was expected. Today's end, while the day is
 * still open, is "—": it is not missing yet (the nightly flag, `endNotRecorded`, says so once it is).
 */
export function dayTimesLine(
  day: Pick<
    HistoryDay,
    "workDate" | "startedAt" | "endedAt" | "endNotRecorded" | "finalStatus" | "isDayOff"
  >,
  today: string,
): string {
  if (!day.startedAt && !day.endedAt) {
    const away = day.finalStatus === "leave" || day.finalStatus === "comp_leave" || day.isDayOff;
    return away && !day.endNotRecorded ? "—" : "Not recorded";
  }
  const { start, end } = dayTimes(day);
  const stillOpen = day.workDate >= today && !day.endNotRecorded;
  const endText = day.endedAt ? end : stillOpen ? "—" : "Not recorded";
  return `${day.startedAt ? start : "Not recorded"} · ${endText}`;
}

/**
 * The day sheet's Approve for a day waiting for the Owner (V5b-D): what approving keeps, "Approve
 * as present", or "Approve as absent" for the 23:59 job's proposal. Null for any other day.
 */
export function approveDayLabel(day: Pick<HistoryDay, "state" | "submittedChoice">): string | null {
  if (day.state !== "pending_review") return null;
  return `Approve as ${STATUS_LABELS[day.submittedChoice ?? "absent"].toLowerCase()}`;
}

/** The reasons the transition functions write when MaxOff itself changes a day (2.1, 2.2). */
const LEAVE_APPROVED = "leave approved";
const LEAVE_CANCELLED = "leave cancelled";

const lower = (status: DayStatus) => STATUS_LABELS[status].toLowerCase();

export function eventActor(actorId: string | null, memberId: string): EventActor {
  if (actorId === null) return "system";
  return actorId === memberId ? "you" : "owner";
}

/**
 * Whose eyes the history is read through. The member reads their own ("You chose leave", "The
 * Owner's reason: …"); the Owner reads someone else's in the same words turned around ("Asha
 * chose leave", "Your reason: …"), so there is one vocabulary, not two (2.4).
 */
export type Viewpoint =
  | { kind: "self" }
  | {
      kind: "owner";
      name: string;
      /** The person's comp leave balance today, for the Correct dialog (3c review). */
      compDays?: number | undefined;
    };
export const SELF: Viewpoint = { kind: "self" };

type Words = {
  /** The person the day belongs to, as a sentence subject: "You" / "Asha". */
  who: string;
  /** Their pronoun in "they're working": "you're" / "they're". */
  theyAre: string;
  /** "your" / "their". */
  their: string;
  /** Prefix of the person's own note. */
  theirNote: string;
  /** The Owner, as a sentence subject: "The Owner" / "You". */
  owner: string;
  /** Prefix of the Owner's reason. */
  ownerReason: string;
  waiting: string;
  changed: string;
  leaveApproved: string;
};

function words(viewpoint: Viewpoint): Words {
  if (viewpoint.kind === "self") {
    return {
      who: "You",
      theyAre: "you're",
      their: "your",
      theirNote: "Your note",
      owner: "The Owner",
      ownerReason: "The Owner's reason",
      waiting: "Waiting for the Owner",
      changed: "Changed by the Owner",
      leaveApproved: "Your leave was approved",
    };
  }
  // Kickoff 4 decision 30: the full name, never a first name.
  const name = displayName(viewpoint.name);
  return {
    who: name,
    theyAre: "they're",
    their: "their",
    theirNote: `${name}'s note`,
    owner: "You",
    ownerReason: "Your reason",
    waiting: "Waiting for you",
    changed: "Changed by you",
    leaveApproved: "Leave approved",
  };
}

/**
 * One line of a day's history, **in the member's words, not the database's** (owner decision
 * 2026-09-24): a system correction reads "Changed to leave: your leave request was approved",
 * never "corrected by system". `note` is the reason that came with it, when there was one.
 */
export function describeEvent(
  event: HistoryEvent,
  viewpoint: Viewpoint = SELF,
): { text: string; note: string | null } {
  const w = words(viewpoint);
  const to = event.toStatus;
  switch (event.action) {
    case "submitted":
      return {
        text:
          event.fromStatus !== null && to === "present"
            ? `${w.who} said ${w.theyAre} working on a day of approved leave`
            : to
              ? `${w.who} chose ${lower(to)}`
              : `${w.who} chose`,
        note: event.reason ? `${w.theirNote}: ${event.reason}` : null,
      };
    case "approved":
      return {
        text: to ? `${w.owner} approved ${lower(to)}` : `${w.owner} approved it`,
        note: null,
      };
    case "corrected":
      if (event.actor === "system") {
        if (event.reason === LEAVE_APPROVED && to) {
          return {
            text: `Changed to ${lower(to)}: ${w.their} leave request was approved`,
            note: null,
          };
        }
        if (event.reason === LEAVE_CANCELLED || to === null) {
          return {
            text: `${capitalise(w.their)} leave was cancelled, so the day asked for a choice again`,
            note: null,
          };
        }
        return { text: `Changed to ${lower(to)}`, note: event.reason };
      }
      return {
        text: to ? `${w.owner} changed it to ${lower(to)}` : `${w.owner} changed it`,
        note: event.reason ? `${w.ownerReason}: ${event.reason}` : null,
      };
    case "derived_from_leave":
      return {
        text: to
          ? `${STATUS_LABELS[to]} from ${w.their} approved leave`
          : `From ${w.their} approved leave`,
        note: null,
      };
    case "proposed_absent":
      return {
        text:
          viewpoint.kind === "self"
            ? "No attendance was chosen, so absent was proposed for the Owner"
            : "No attendance was chosen, so absent was proposed",
        note: null,
      };
    case "logout":
      return { text: "Logged out", note: null };
    case "started":
      return {
        text:
          event.fromStatus !== null && to === "present"
            ? `${w.who} started ${w.their} day on a day of approved leave`
            : `${w.who} started ${w.their} day`,
        note: null,
      };
    case "ended":
      return { text: `${w.who} ended ${w.their} day`, note: null };
    case "late_cleared":
      return { text: `${w.owner} cleared the Late`, note: event.reason };
    case "late_clear_undone":
      return { text: `${w.owner} put the Late back`, note: null };
    case "overtime_flagged":
      return {
        text: `${w.who} flagged overtime`,
        note: event.reason ? `${w.theirNote}: ${event.reason}` : null,
      };
  }
}

/**
 * The events a day shows. The Owner's Clear Late and its Undo are the Owner's to read: the member's day
 * has lost its Late and says nothing else (owner 23 Dec 2026, "the person just loses the Late mark").
 */
export function shownEvents(day: Pick<HistoryDay, "events">, viewpoint: Viewpoint): HistoryEvent[] {
  if (viewpoint.kind === "owner") return day.events;
  return day.events.filter(
    ({ action }) => action !== "late_cleared" && action !== "late_clear_undone",
  );
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export type HistoryDaySummary = {
  /** "Present", "Absent (proposed)", "Not chosen". */
  status: string;
  /** Where it stands: "Approved", "Waiting for the Owner", "Changed by the Owner"… */
  standing: string;
  /** What the dot's colour follows: the outcome once decided, the waiting state before. */
  dotStatus: string;
  /** Short flags worth seeing without opening the day. */
  flags: string[];
};

export function describeHistoryDay(
  day: HistoryDay,
  viewpoint: Viewpoint = SELF,
): HistoryDaySummary {
  const w = words(viewpoint);
  const flags: string[] = [];
  const late = lateFlag(day);
  if (late) flags.push(late);
  if (viewpoint.kind === "owner" && day.clearedMinutes) {
    flags.push(`Late cleared · was ${lateLength(day.clearedMinutes)}`);
  }
  if (day.earlyLeave) flags.push(EARLY_FLAGS[day.earlyLeave]);
  const worked = (day.finalStatus ?? day.submittedChoice) === "present";
  if (day.isDayOff && worked) flags.push("Worked on a day off");
  if (day.workedOnLeave) flags.push("1 day worked");
  if (day.overtimeFlag) flags.push("Overtime");
  if (day.endNotRecorded) flags.push("End of day not recorded");

  if (day.state === "awaiting_choice") {
    return { status: "Not chosen", standing: "No choice made", dotStatus: day.state, flags };
  }
  if (day.state === "pending_review") {
    const status = day.submittedChoice
      ? STATUS_LABELS[day.submittedChoice]
      : `${STATUS_LABELS.absent} (proposed)`;
    return { status, standing: w.waiting, dotStatus: day.state, flags };
  }

  const status = day.finalStatus ? dayStatusLabel(day.finalStatus, day.leave) : "Recorded";
  const last = [...day.events].reverse().find((event) => event.action === "corrected");
  const standing =
    day.state === "approved" ? "Approved" : last?.actor === "system" ? w.leaveApproved : w.changed;
  return { status, standing, dotStatus: day.finalStatus ?? day.state, flags };
}

/** "Wed, 23 Sep": a history row's date. */
export function historyDate(date: string): string {
  return formatIST(istDayStart(date), "EEE, d MMM");
}

/** "9:12 am", the IST clock time of an instant. */
export function clockTime(instant: string): string {
  return formatTime(instant);
}

/** One thing worth a word on a day's line: "Late 22 min", with a dot when it needs an eye, and why. */
export type DayWord = {
  text: string;
  /** The dot's colour: amber for a late start or a missing end, red for an absence; null for none. */
  tone: "attention" | "danger" | null;
  /** The member's own reason ("Flat tyre"), said quietly after it. */
  why?: string;
};

/** A day of a person's month as one line (the calm Attendance, owner 23 Dec 2026). */
export type DayLine = {
  /** "Today", "Mon 21": the month is above the list. */
  day: string;
  /** "9:35 am – 6:20 pm", "Started 9:40 am", "9:45 am", "Not recorded"; null for a day away. */
  times: string | null;
  /** Nothing for an ordinary day: it has its times. */
  words: DayWord[];
  /** The Owner has not decided it yet. */
  waiting: boolean;
};

/**
 * The day and its times, and **a word only when it was not an ordinary day**: a half day, leave, a day off
 * worked, a late start, an early leave, an end that was not recorded, a change by the Owner ("Changed by
 * you" to him). "Present" and
 * "Approved" are what an ordinary day is, so they are in the panel the line opens, with the rest. A day still
 * waiting is waiting, not absent (`PRODUCT` §2): no red until the Owner has decided.
 */
export function dayLine(day: HistoryDay, today: string, viewpoint: Viewpoint = SELF): DayLine {
  const summary = describeHistoryDay(day, viewpoint);
  const present = (day.finalStatus ?? day.submittedChoice) === "present";
  const waiting = day.state === "pending_review";
  const start = day.startedAt ? clockTime(day.startedAt) : null;
  const end = day.endedAt ? clockTime(day.endedAt) : null;
  // Today's day is still open: its end is not missing yet (the nightly flag says when it is).
  const open = day.workDate >= today && !day.endNotRecorded;

  const said: DayWord[] = [];
  if (!present) {
    const absent = !waiting && day.finalStatus === "absent";
    // Nobody chose anything: amber, as every day still open to a decision.
    const unchosen = day.state === "awaiting_choice";
    said.push({
      text: summary.status,
      tone: absent ? "danger" : unchosen ? "attention" : null,
    });
  }
  if (day.isDayOff && present) said.push({ text: "Worked on a day off", tone: null });
  if (day.workedOnLeave) said.push({ text: "1 day worked", tone: null });
  const late = lateWords(day);
  if (late) {
    said.push({
      text: late,
      tone: "attention",
      ...(day.lateReason ? { why: day.lateReason } : {}),
    });
  }
  // The Owner's own clearing (v7.2); how late it was is in the day. The person's line says nothing of it.
  if (viewpoint.kind === "owner" && day.clearedMinutes) {
    said.push({ text: "Late cleared", tone: null });
  }
  if (day.earlyLeave) said.push({ text: EARLY_FLAGS[day.earlyLeave], tone: null });
  if (day.overtimeFlag) said.push({ text: "Overtime", tone: null });
  if (day.endNotRecorded || (start && !end && !open)) {
    said.push({ text: "End not recorded", tone: "attention" });
  }
  // A change the member's own leave made is that leave, said above.
  if (day.state === "corrected" && summary.standing === words(viewpoint).changed) {
    said.push({ text: summary.standing, tone: null });
  }

  const times = start
    ? end
      ? `${start} – ${end}`
      : open
        ? `Started ${start}`
        : start
    : end
      ? `Not recorded – ${end}`
      : // No taps at all: missing on a working day, nothing to say on leave or a day off.
        dayTimesLine(day, today) === "—"
        ? null
        : "Not recorded";
  return {
    day: day.workDate === today ? "Today" : formatIST(istDayStart(day.workDate), "EEE d"),
    times,
    words: said,
    waiting,
  };
}
