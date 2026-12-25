import { z } from "zod";

import {
  addISTDays,
  formatDateTime,
  formatIST,
  compactTime,
  formatTime,
  timeRange,
  formatWallTime,
  isISODate,
  type ISODate,
  istDayStart,
  toISTTime,
} from "@/core/time";

/**
 * The end-of-day report (6.5; Kickoff 6 decisions 16–18; WORKFLOWS §8a; ADR-0007 amendment
 * 2026-10-01): what `app.eod_report_payload()` writes for a day (the saved row, or the live view
 * through `eod_report_preview()`), checked here, and the rules of when a day is live, saved or
 * still to come. No money, ever: the schema has no amount and the page shows counts, names, times
 * and titles only. Pure (ADR-0011).
 */

const count = z.number().int().min(0);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const instant = z.string().min(1);

const taskItem = z.object({
  id: z.uuid(),
  title: z.string().max(500),
  owner: z.string().max(200),
  freelance: z.boolean().default(false),
  due_at: instant.optional(),
  late_reason: z.string().max(2000).nullable().optional(),
  since: instant.optional(),
  reason: z.string().max(2000).nullable().optional(),
});

const taskGroup = z.object({
  count,
  freelance: count.default(0),
  more: count.default(0),
  items: z.array(taskItem).max(50).default([]),
});

const clientItem = z.object({
  id: z.uuid(),
  title: z.string().max(500),
  project: z.string().max(500).optional(),
  client: z.string().max(500),
  reason: z.string().max(2000).nullable().optional(),
  /** v3.15 E3: an overdue deliverable's date (IST); reports saved before v3.15 have none. */
  date: isoDate.optional(),
});

const clientGroup = z.object({
  count,
  more: count.default(0),
  items: z.array(clientItem).max(50).default([]),
});

const EMPTY_CLIENT_GROUP = { count: 0, more: 0, items: [] };

/** 7.4 (kickoff 7 decision 25): per client Admin; a report saved before it has none. */
const clientWork = z
  .object({
    admins: z.array(
      z.object({
        admin_id: z.uuid().nullable(),
        name: z.string().max(200).nullable(),
        /** v3.1: the By Admin status and the deliverables now; a report saved before has none. */
        status: z.enum(["behind", "at_risk", "on_track"]).nullable().default(null),
        pace: z
          .object({ overdue: count, on_track: count, on_hold: count, due_next_3_days: count })
          .nullable()
          .default(null),
        done: clientGroup.default(EMPTY_CLIENT_GROUP),
        /** v3.1: overdue at the day's end, under the client's Admin now. */
        overdue: clientGroup.default(EMPTY_CLIENT_GROUP),
        /** Before v3.1 only (the same as Done since D3): read, never shown. */
        approved: clientGroup.default(EMPTY_CLIENT_GROUP),
        sent_back: clientGroup.default(EMPTY_CLIENT_GROUP),
        /** The client's Admin reopened a done item (amendment D3; a report saved before has none). */
        reopened: clientGroup.default(EMPTY_CLIENT_GROUP),
        closed: clientGroup.default(EMPTY_CLIENT_GROUP),
        carried: clientGroup.default(EMPTY_CLIENT_GROUP),
        projects_completed: clientGroup.default(EMPTY_CLIENT_GROUP),
      }),
    ),
  })
  .default({ admins: [] });

export const eodReportSchema = z.object({
  /** v3.1: 2 for a report built on the shared definitions; a report saved before has none. */
  version: z.number().int().optional(),
  /** v3.1 the top strip; a report saved before has none (derived by `eodStrip`). */
  strip: z
    .object({
      deliverables_done: count,
      overdue_now: count,
      tasks_completed: count,
      wait_for_you: count,
    })
    .optional(),
  date: isoDate,
  day_off: z
    .object({ holiday: z.string().max(200).nullable(), weekly_off: z.boolean() })
    .default({ holiday: null, weekly_off: false }),
  attendance: z.object({
    counts: z.object({
      /** v3.1: started and not decided away (waiting included); a report saved before has none. */
      in: count.optional(),
      not_started: count.default(0),
      present: count,
      on_leave: count,
      absent: count,
      proposed_absent: count,
      waiting: count,
      end_not_recorded: count,
      overtime: count,
      // v1.9 W0/W4: late starts and early leaves; reports saved before v1.9 have neither.
      late: count.default(0),
      left_early: count.default(0),
    }),
    people: z.array(
      z.object({
        member_id: z.uuid(),
        name: z.string().max(200),
        status: z.enum(["present", "leave", "half_day", "comp_leave", "absent"]).nullable(),
        waiting: z.boolean(),
        proposed: z.boolean(),
        started_at: instant.nullable(),
        ended_at: instant.nullable(),
        end_not_recorded: z.boolean(),
        overtime: z.boolean(),
        overtime_reason: z.string().max(2000).nullable(),
        late_minutes: z.number().int().nonnegative().nullable().default(null),
        late_reason: z.string().max(2000).nullable().default(null),
        /** Never in a saved row: the Owner cleared this Late since (`withLatesCleared`, v7.2). */
        late_cleared: z.boolean().optional(),
        left_early: z.enum(["approved", "left_unanswered", "corrected"]).nullable().default(null),
      }),
    ),
  }),
  decisions: z.object({
    attendance: count,
    leave: z.object({ approved: count, rejected: count }),
    comp_leave: z.object({ granted: count, revoked: count, reviewed: count }),
    expense_claims: count,
  }),
  tasks: z.object({
    completed: taskGroup,
    handed_in: taskGroup,
    overdue: taskGroup,
    cancelled: taskGroup,
    created: taskGroup,
  }),
  approvals: z.array(
    z.object({
      reviewer_id: z.uuid().nullable(),
      name: z.string().max(200),
      step: z.enum(["admin", "owner"]),
      approved: count,
      changes_requested: count,
    }),
  ),
  tomorrow: z.object({
    date: isoDate,
    events: z.array(
      z.object({
        id: z.uuid(),
        title: z.string().max(500),
        start_at: instant.nullable(),
        end_at: instant.nullable(),
        location: z.string().max(500).nullable(),
        people: z.array(z.string().max(200)),
      }),
    ),
  }),
  client_work: clientWork,
});

export type EodReport = z.infer<typeof eodReportSchema>;
export type EodTaskGroup = EodReport["tasks"]["completed"];
export type EodPerson = EodReport["attendance"]["people"][number];
export type EodClientAdmin = EodReport["client_work"]["admins"][number];

/**
 * The Client work section's groups, in order (kickoff 7 decision 25). A group shows only when it
 * holds something. Since amendment D3 "Approved" holds only approvals made apart before it (Mark
 * done is the approval), so it stays hidden at zero; "Sent back" is the Owner's, "Reopened" the
 * client's Admin's own (the 7B rework's review, S5).
 */
export const CLIENT_WORK_GROUPS = [
  { key: "done", title: "Done" },
  { key: "overdue", title: "Overdue now" },
  { key: "sent_back", title: "Sent back" },
  { key: "reopened", title: "Reopened" },
  { key: "closed", title: "Closed" },
  { key: "carried", title: "Carried forward" },
  { key: "projects_completed", title: "Projects completed" },
] as const;

/**
 * "Ravi Admin", or "Yours" for the Owner's own clients: those with no Admin and, since v3.0.1,
 * those he runs himself (one group, `admin_id` null, from `eod_report_payload`).
 */
export function clientAdminName(admin: EodClientAdmin): string {
  return admin.admin_id === null ? "Yours" : (admin.name ?? "An Admin");
}

/** One Admin's counts as a line: "3 done · 2 approved · 1 sent back". */
export function clientWorkLine(admin: EodClientAdmin): string {
  const words: Record<(typeof CLIENT_WORK_GROUPS)[number]["key"], string> = {
    done: "done",
    overdue: "overdue",
    sent_back: "sent back",
    reopened: "reopened",
    closed: "closed",
    carried: "carried",
    projects_completed: "projects completed",
  };
  return CLIENT_WORK_GROUPS.flatMap((group) =>
    admin[group.key].count > 0 ? [`${admin[group.key].count} ${words[group.key]}`] : [],
  ).join(" · ");
}

/** A client item's second line: "Brand film · Sharma Weddings · The logo is wrong". */
export function clientItemDetail(item: EodClientAdmin["done"]["items"][number]): string {
  return [item.project, item.client, item.reason].filter(Boolean).join(" · ");
}

/** The payload, checked; null when it is not a report (the page shows an error, never a crash). */
export function parseEodReport(value: unknown): EodReport | null {
  const parsed = eodReportSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

// When a day is live, saved or still to come ---------------------------------------------------------

/**
 * How the page reads a date (decision 17): today is live; yesterday is live until the End-day
 * cutoff has passed (a late End day for it is still allowed until then), saved after; an earlier
 * date shows its saved row only; a later date has not come.
 */
export type EodDayState = "today" | "yesterday_live" | "saved" | "future";

export function eodDayState(input: {
  date: ISODate;
  today: ISODate;
  /** `org_settings.end_day_cutoff_time`, "HH:MM". */
  cutoff: string;
  now: Date;
}): EodDayState {
  if (input.date > input.today) return "future";
  if (input.date === input.today) return "today";
  if (input.date === addISTDays(input.today, -1) && toISTTime(input.now) < input.cutoff) {
    return "yesterday_live";
  }
  return "saved";
}

/** "5:00 am": the cutoff as a clock time (the one time format, B1). */
export function cutoffWords(cutoff: string): string {
  return formatWallTime(cutoff.slice(0, 5));
}

/** The note under a live day: what it is and when it saves. */
export function liveNote(state: EodDayState, cutoff: string): string | null {
  if (state === "today") return "Live: today so far. It saves tomorrow morning.";
  if (state === "yesterday_live") return `Live until it saves at ${cutoffWords(cutoff)}.`;
  return null;
}

/**
 * The note under a saved day, in the live note's place, so a day's page has the same lines live
 * or saved and its loading screen traces both: "Saved 7 Oct, 5:00 am."
 */
export function savedNote(generatedAt: string): string {
  return `Saved ${formatDateTime(generatedAt)}`;
}

/**
 * The day's title, the date only, as drawn ("Thu 17 Dec 2026"; owner's walk, 10 Dec 2026): the
 * note under it says whether it is live ("Live until it saves…") or saved.
 */
export function eodDateHeading(date: ISODate): string {
  return formatIST(istDayStart(date), "EEE d MMM yyyy");
}

/** The End of day list's entries: "Today · Tue 7 Oct 2026", "Yesterday · …", else the date. */
export function eodListHeading(date: ISODate, today: ISODate): string {
  const full = eodDateHeading(date);
  if (date === today) return `Today · ${full}`;
  if (date === addISTDays(today, -1)) return `Yesterday · ${full}`;
  return full;
}

/** The address of a day's report. */
export function eodHref(date: ISODate): string {
  return `/reports/end-of-day/${date}`;
}

/** A `[date]` route segment, checked: a real IST date or null. */
export function parseEodDate(segment: string | undefined): ISODate | null {
  return segment && isISODate(segment) ? segment : null;
}

// The list -----------------------------------------------------------------------------------------

export type EodListEntry = {
  date: ISODate;
  heading: string;
  /** The second line: live, saving, saved at, or not saved. */
  detail: string;
  state: EodDayState | "missing";
};

export const EOD_PAGE_SIZE = 31;

/**
 * Reports → End of day: today (live) and yesterday (live until the cutoff, else its saved row)
 * first, then the saved history, newest first. A past date without a row (before the job
 * existed, or a day it has not reached yet) is listed as not saved only when it sits between
 * saved rows; the history is what the job wrote.
 */
export function eodListEntries(input: {
  today: ISODate;
  cutoff: string;
  now: Date;
  saved: readonly { date: ISODate; generatedAt: string }[];
}): EodListEntry[] {
  const yesterday = addISTDays(input.today, -1);
  const savedAt = new Map(input.saved.map((row) => [row.date, row.generatedAt]));
  const entries: EodListEntry[] = [];
  const entry = (date: ISODate): EodListEntry => {
    const state = eodDayState({ date, today: input.today, cutoff: input.cutoff, now: input.now });
    const at = savedAt.get(date);
    if (state === "today") {
      return { date, heading: eodListHeading(date, input.today), detail: "Live, so far", state };
    }
    if (state === "yesterday_live") {
      return {
        date,
        heading: eodListHeading(date, input.today),
        detail: `Live · saves at ${cutoffWords(input.cutoff)}`,
        state,
      };
    }
    if (at) {
      return {
        date,
        heading: eodListHeading(date, input.today),
        detail: `Saved ${formatDateTime(at)}`,
        state: "saved",
      };
    }
    return {
      date,
      heading: eodListHeading(date, input.today),
      detail: "Not saved",
      state: "missing",
    };
  };
  entries.push(entry(input.today));
  entries.push(entry(yesterday));
  for (const row of [...input.saved].sort((a, b) => b.date.localeCompare(a.date))) {
    if (row.date === input.today || row.date === yesterday) continue;
    entries.push(entry(row.date));
  }
  return entries;
}

// Words ---------------------------------------------------------------------------------------------

export const STATUS_WORDS: Record<NonNullable<EodPerson["status"]>, string> = {
  present: "Present",
  leave: "Leave",
  half_day: "Half day",
  comp_leave: "Comp leave",
  absent: "Absent",
};

/** A person's status on the day: "Present", "Absent (proposed)", "Leave · waiting". */
export function personStatus(person: EodPerson, atClose = false): string {
  // A saved day shows the day as it closed: still waiting then, perhaps decided since (owner's
  // walk, 10 Dec 2026: "waiting at close").
  const waiting = atClose ? "waiting at close" : "waiting";
  // v3.1: a waiting day has no status (never present or absent until the Owner decides).
  if (person.waiting && person.status === null) {
    if (person.proposed) return `Absent (proposed) · ${waiting}`;
    return atClose ? "Waiting at close" : "Waiting for you";
  }
  const base = person.status ? STATUS_WORDS[person.status] : "Not started";
  if (person.proposed) return `${base} (proposed)`;
  if (person.waiting) return `${base} · ${waiting}`;
  return base;
}

/** The day's start and end and its flags, for a person's second line. */
export function personDetail(person: EodPerson): string {
  const parts: string[] = [];
  if (person.started_at) parts.push(`Started ${formatTime(person.started_at)}`);
  if (person.ended_at) parts.push(`Ended ${formatTime(person.ended_at)}`);
  if (person.late_minutes !== null) {
    const late = `${person.late_cleared ? "Late cleared, was" : "Late"} ${lateMinutes(person.late_minutes)}`;
    parts.push(person.late_reason ? `${late}: “${person.late_reason}”` : late);
  }
  if (person.left_early) parts.push(LEFT_EARLY_WORDS[person.left_early]);
  if (person.end_not_recorded) parts.push("End of day not recorded");
  if (person.overtime) {
    parts.push(person.overtime_reason ? `Overtime: ${person.overtime_reason}` : "Overtime");
  }
  return parts.join(" · ");
}

/** How an early leave ended (v1.9 W4), in the report's words. */
const LEFT_EARLY_WORDS: Record<NonNullable<EodPerson["left_early"]>, string> = {
  approved: "Left early, approved",
  left_unanswered: "Left early, not answered",
  corrected: "Left early, corrected",
};

/** "22 min", "1 h 5 min". */
function lateMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return rest === 0 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes / 60)} h ${rest} min`;
}

/** "6 present · 1 on leave · 2 absent (1 proposed) · 1 waiting". */
export function attendanceLine(counts: EodReport["attendance"]["counts"]): string {
  const parts = [
    `${counts.present} present`,
    `${counts.on_leave} on leave`,
    counts.proposed_absent > 0
      ? `${counts.absent} absent (${counts.proposed_absent} proposed)`
      : `${counts.absent} absent`,
  ];
  if (counts.waiting > 0) parts.push(`${counts.waiting} waiting`);
  if (counts.late > 0) parts.push(`${counts.late} late`);
  if (counts.left_early > 0) parts.push(`${counts.left_early} left early`);
  if (counts.end_not_recorded > 0) parts.push(`${counts.end_not_recorded} end not recorded`);
  if (counts.overtime > 0) parts.push(`${counts.overtime} overtime`);
  return parts.join(" · ");
}

/** The decisions as lines, zero lines left out. */
export function decisionLines(decisions: EodReport["decisions"]): string[] {
  const lines: string[] = [];
  const n = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;
  if (decisions.attendance > 0)
    lines.push(n(decisions.attendance, "attendance decision", "attendance decisions"));
  if (decisions.leave.approved > 0)
    lines.push(n(decisions.leave.approved, "leave request approved", "leave requests approved"));
  if (decisions.leave.rejected > 0)
    lines.push(n(decisions.leave.rejected, "leave request rejected", "leave requests rejected"));
  if (decisions.comp_leave.granted > 0)
    lines.push(n(decisions.comp_leave.granted, "comp leave granted", "comp leaves granted"));
  if (decisions.comp_leave.revoked > 0)
    lines.push(n(decisions.comp_leave.revoked, "comp leave taken back", "comp leaves taken back"));
  if (decisions.comp_leave.reviewed > 0)
    lines.push(
      n(decisions.comp_leave.reviewed, "extra work note reviewed", "extra work notes reviewed"),
    );
  if (decisions.expense_claims > 0)
    lines.push(n(decisions.expense_claims, "expense claim decided", "expense claims decided"));
  return lines;
}

const GROUP_WORDS: Record<keyof EodReport["tasks"], string> = {
  completed: "completed",
  handed_in: "handed in",
  overdue: "overdue",
  cancelled: "cancelled",
  created: "created",
};

/**
 * A task group's heading count: "3", or, when a freelancer's is among them (v3.15 E3, owner
 * 10 Dec 2026: plain words), "2 overdue, 1 by a freelancer".
 */
export function groupCount(group: EodTaskGroup, key: keyof EodReport["tasks"]): string {
  if (group.freelance <= 0) return `${group.count}`;
  const by = group.freelance === 1 ? "1 by a freelancer" : `${group.freelance} by freelancers`;
  return `${group.count} ${GROUP_WORDS[key]}, ${by}`;
}

/**
 * v3.15 E3: an overdue deliverable's lateness on the day: "43 days late", "1 day late"; null
 * when its report has no date (saved before v3.15) or it was due that day.
 */
export function daysLateWords(date: string | undefined, day: ISODate): string | null {
  if (!date || !isISODate(date)) return null;
  const days = Math.round(
    (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000,
  );
  if (days <= 0) return null;
  return days === 1 ? "1 day late" : `${days} days late`;
}

/** A task item's second line, by group. */
export function taskDetail(
  group: "completed" | "handed_in" | "overdue" | "cancelled" | "created",
  item: EodTaskGroup["items"][number],
): string {
  const who = item.freelance ? `${item.owner} (freelancer)` : item.owner;
  switch (group) {
    case "overdue": {
      const due = item.due_at ? `due ${formatDateTime(item.due_at)}` : "";
      const reason = item.late_reason ? `Late: ${item.late_reason}` : "No late reason yet";
      return [who, due, reason].filter(Boolean).join(" · ");
    }
    case "handed_in":
      return item.since ? `${who} · handed in ${formatDateTime(item.since)}` : who;
    case "cancelled":
      return item.reason ? `${who} · ${item.reason}` : who;
    default:
      return who;
  }
}

/** An approver's line: "Approved 3 · Changes requested 1". */
export function approvalDetail(row: EodReport["approvals"][number]): string {
  const parts: string[] = [];
  if (row.approved > 0) parts.push(`Approved ${row.approved}`);
  if (row.changes_requested > 0) parts.push(`Changes requested ${row.changes_requested}`);
  return parts.join(" · ") || "No decision";
}

/** "10 am – 12 pm · Studio B · Kiran, Lata" (compact event time, owner 20 Dec 2026). */
export function eventDetail(event: EodReport["tomorrow"]["events"][number]): string {
  const time = event.start_at
    ? event.end_at
      ? timeRange(event.start_at, event.end_at)
      : compactTime(event.start_at)
    : "All day";
  return [time, event.location, event.people.join(", ")].filter(Boolean).join(" · ");
}

/** Whether a report has anything at all to show (a quiet day off says so). */
export function isQuietDay(report: EodReport): boolean {
  const c = report.attendance.counts;
  return (
    report.attendance.people.length === 0 &&
    c.present + c.on_leave + c.absent + c.waiting + c.end_not_recorded + c.overtime === 0 &&
    decisionLines(report.decisions).length === 0 &&
    Object.values(report.tasks).every((group) => group.count === 0) &&
    report.approvals.length === 0 &&
    report.tomorrow.events.length === 0 &&
    report.client_work.admins.length === 0
  );
}

// v3.1 "One truth" (spec §C): the strip, one row per Admin, attendance and tasks as one row each ------

export type EodStrip = {
  deliverablesDone: number;
  /** Null on a report saved before v3.1 (it did not record the deliverables overdue). */
  overdueNow: number | null;
  tasksCompleted: number;
  /** Null on a report saved before v3.1. */
  waitForYou: number | null;
};

/** The top strip: deliverables done · overdue now · tasks completed · wait for you. */
export function eodStrip(report: EodReport): EodStrip {
  if (report.strip) {
    return {
      deliverablesDone: report.strip.deliverables_done,
      overdueNow: report.strip.overdue_now,
      tasksCompleted: report.strip.tasks_completed,
      waitForYou: report.strip.wait_for_you,
    };
  }
  return {
    deliverablesDone: report.client_work.admins.reduce((sum, admin) => sum + admin.done.count, 0),
    overdueNow: null,
    tasksCompleted: report.tasks.completed.count,
    waitForYou: null,
  };
}

/** The By Admin status (behind: any overdue; at risk: due in 3 days; on track). */
export type EodPace = "behind" | "at_risk" | "on_track";

export const PACE_WORDS: Record<EodPace, string> = {
  behind: "Behind",
  at_risk: "At risk",
  on_track: "On track",
};

/** An Admin's row: "9 done · 5 overdue"; the rest of the day's moves follow when they happened. */
export function adminRowLine(admin: EodClientAdmin): string {
  const parts = [`${admin.done.count} done`, `${admin.overdue.count} overdue`];
  const extra: [number, string][] = [
    [admin.sent_back.count, "sent back"],
    [admin.reopened.count, "reopened"],
    [admin.closed.count, "closed"],
    [admin.carried.count, "carried"],
    [admin.projects_completed.count, "projects completed"],
  ];
  for (const [n, word] of extra) if (n > 0) parts.push(`${n} ${word}`);
  return parts.join(" · ");
}

/**
 * Attendance as one row (locked drawing "End of day · a day", owner 8 Dec 2026): "In 8 · 1 late
 * (Arjun, 10:38 am) · 1 not decided (Rohan)", then leave, absence and the rest. Up to three people
 * are named for late starts and days not decided; more than that, the count alone.
 */
export function attendanceRow(
  counts: EodReport["attendance"]["counts"],
  people: readonly EodPerson[] = [],
): string {
  if (counts.in === undefined) return attendanceLine(counts);
  const named = (list: readonly string[]) =>
    list.length > 0 && list.length <= 3 ? ` (${list.join("; ")})` : "";
  const late = people
    .filter((person) => (person.late_minutes ?? 0) > 0 && !person.late_cleared)
    .map((person) =>
      person.started_at ? `${person.name}, ${formatTime(person.started_at)}` : person.name,
    );
  const cleared = people.filter((person) => person.late_cleared).map((person) => person.name);
  const undecided = people.filter((person) => person.waiting).map((person) => person.name);
  const parts = [`In ${counts.in}`];
  if (counts.late > 0)
    parts.push(`${counts.late} late${late.length === counts.late ? named(late) : ""}`);
  if (cleared.length > 0) parts.push(`${cleared.length} Late cleared${named(cleared)}`);
  if (counts.waiting > 0)
    parts.push(
      `${counts.waiting} not decided${undecided.length === counts.waiting ? named(undecided) : ""}`,
    );
  if (counts.not_started > 0) parts.push(`${counts.not_started} not started`);
  if (counts.on_leave > 0) parts.push(`${counts.on_leave} on leave`);
  if (counts.absent > 0) parts.push(`${counts.absent} absent`);
  if (counts.left_early > 0) parts.push(`${counts.left_early} left early`);
  if (counts.end_not_recorded > 0) parts.push(`${counts.end_not_recorded} not ended`);
  if (counts.overtime > 0) parts.push(`${counts.overtime} overtime`);
  return parts.join(" · ");
}

/**
 * A saved report with the Lates the Owner has cleared since (v7.2, owner 23 Dec 2026: "kept, and marked
 * Late cleared"): each is counted no more and says what it was. A report saved after the clearing has
 * no Late of theirs, so nothing is marked twice.
 */
export function withLatesCleared(report: EodReport, cleared: ReadonlySet<string>): EodReport {
  const { counts, people } = report.attendance;
  const marked = people.map((person) =>
    cleared.has(person.member_id) && (person.late_minutes ?? 0) > 0
      ? { ...person, late_cleared: true }
      : person,
  );
  const taken = marked.filter((person) => person.late_cleared).length;
  if (taken === 0) return report;
  return {
    ...report,
    attendance: {
      ...report.attendance,
      counts: { ...counts, late: Math.max(0, counts.late - taken) },
      people: marked,
    },
  };
}

/** A person's dot on the day's attendance row: in, late, leave, absent, not decided, no day. */
export type EodDot = "in" | "late" | "leave" | "absent" | "undecided" | "none";

const DOT_ORDER: readonly EodDot[] = ["in", "late", "leave", "absent", "undecided", "none"];

/**
 * One dot per person (locked drawing: "a dot per person"), grouped in the line's order: in, late,
 * on leave, absent, not decided (outlined), then anyone with no day recorded.
 */
export function attendanceDots(people: readonly EodPerson[]): EodDot[] {
  const dot = (person: EodPerson): EodDot => {
    if (person.waiting || person.proposed) return "undecided";
    if (person.status === "absent") return "absent";
    if (person.status === "leave" || person.status === "comp_leave") return "leave";
    if (person.status === null) return person.started_at ? "in" : "none";
    return (person.late_minutes ?? 0) > 0 && !person.late_cleared ? "late" : "in";
  };
  return people.map(dot).sort((a, b) => DOT_ORDER.indexOf(a) - DOT_ORDER.indexOf(b));
}

/** The Tasks card's five boxes (locked drawing): Done, Handed in, Created, Overdue, Cancelled. */
export function taskBoxes(
  tasks: EodReport["tasks"],
): { key: string; label: string; value: number; tone?: "danger" }[] {
  return [
    { key: "completed", label: "Done", value: tasks.completed.count },
    { key: "handed_in", label: "Handed in", value: tasks.handed_in.count },
    { key: "created", label: "Created", value: tasks.created.count },
    { key: "overdue", label: "Overdue", value: tasks.overdue.count, tone: "danger" },
    { key: "cancelled", label: "Cancelled", value: tasks.cancelled.count },
  ];
}

/** Tasks as one row: "3 completed · 2 waiting for you · 1 overdue" (zero parts left out). */
export function tasksRow(tasks: EodReport["tasks"]): string {
  const parts: string[] = [];
  if (tasks.completed.count > 0) parts.push(`${tasks.completed.count} completed`);
  if (tasks.handed_in.count > 0) parts.push(`${tasks.handed_in.count} waiting for you`);
  if (tasks.overdue.count > 0) parts.push(`${tasks.overdue.count} overdue`);
  if (tasks.cancelled.count > 0) parts.push(`${tasks.cancelled.count} cancelled`);
  if (tasks.created.count > 0) parts.push(`${tasks.created.count} created`);
  return parts.join(" · ") || "Nothing completed, handed in, overdue, cancelled or created";
}
