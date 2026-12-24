import type { Tables } from "@/core/db";
import { parseReminderRules, type ReminderRule } from "@/core/lib/reminder-rules";
import {
  formatIST,
  formatWallTime,
  type ISODate,
  isWeekdayIndex,
  istDayStart,
  WEEK_START_MONDAY,
  type WeekdayIndex,
  WEEKDAY_NAMES,
} from "@/core/time";

/**
 * What the Settings screens work with (PRODUCT §4.16). The rows come from `organizations`,
 * `org_settings` and `holidays`; the shapes below are what the forms render and post back.
 */

export type Company = {
  name: string;
  /** IST everywhere (ADR-0008). Shown, never edited. */
  timezone: string;
  /** The company logo (3.3): an original in `files`; screens show its preview. */
  logoFileId: string | null;
};

export type Thresholds = {
  logoutReminderTime: string;
  /** IST: yesterday's open day can be ended until this time the next morning (3b review). */
  endDayCutoffTime: string;
  ackRepeatHours: number;
  ackEscalateHours: number;
  ackEscalateOwnerHours: number;
  overdueEscalateHours: number;
  emailDailyCapPerMember: number;
  /**
   * The workload warning (kickoff 4 decision 11, WORKFLOWS §3.1): assigning someone who already
   * has this many open tasks due that IST day warns (never blocks). Default 4.
   */
  workloadWarningThreshold: number;
  /**
   * Quiet hours (kickoff 5 decision 5; 5B decision 6, the Owner's editor): IST, for everyone.
   * Push deliveries in the window wait and go out as one summary when it ends; rows and email
   * are not held; "Send a test notification" ignores them. Default 22:00-07:00.
   */
  quietHoursStart: string;
  quietHoursEnd: string;
  /**
   * The organisation's default task reminders (5.3), under every type's and template's. `[]` =
   * "Using the default": the launch schedule (2 days before, 1 day before, when due).
   */
  defaultTaskReminders: ReminderRule[];
  /**
   * The weekday the weekly Owner digest goes (6.5, Kickoff 6 decision 23): 0 = Sunday .. 6 =
   * Saturday, default Monday; at 08:00 IST, or straight after the End-day cutoff saves the last
   * day's report if that is later.
   */
  weeklyDigestDay: WeekdayIndex;
  /** Kickoff 7 amendment C E5: an overdue client item reaches the Owner after this (hours). */
  itemOverdueEscalateHours: number;
  /** Kickoff 7 amendment C E5: an undecided ended cycle reaches the Owner after this (days). */
  cycleDecideEscalateDays: number;
  /**
   * v1.9 working hours (W0, W4; WORKFLOWS §1): the rules' switch (on since the v1.9 release), the
   * day's start and end (IST, `HH:MM`), the Late grace and how long an unanswered early-leave
   * request waits (minutes).
   */
  workingHoursOn: boolean;
  workStartTime: string;
  workEndTime: string;
  lateGraceMinutes: number;
  earlyLeaveWaitMinutes: number;
  /**
   * v1.9 W3 approval reminders (WORKFLOWS §8): urgent tasks every N minutes within the working
   * hours, high-priority ones at these times (`HH:MM`), medium and low once at the daily time.
   */
  approvalReminderUrgentMinutes: number;
  approvalReminderHighTimes: string[];
  approvalReminderDailyTime: string;
};

/** Kickoff 4 decision 11: four open tasks due the same IST day. */
export const DEFAULT_WORKLOAD_WARNING_THRESHOLD = 4;

export type OrgSettings = Thresholds & {
  weeklyOffDays: number[];
};

export type Holiday = {
  id: string;
  date: ISODate;
  name: string;
};

export function toOrgSettings(row: Tables<"org_settings">): OrgSettings {
  return {
    weeklyOffDays: [...row.weekly_off_days].sort((a, b) => a - b),
    // Postgres serialises `time` as HH:MM:SS; the form's input wants HH:MM.
    logoutReminderTime: row.logout_reminder_time.slice(0, 5),
    endDayCutoffTime: row.end_day_cutoff_time.slice(0, 5),
    ackRepeatHours: row.ack_repeat_hours,
    ackEscalateHours: row.ack_escalate_hours,
    ackEscalateOwnerHours: row.ack_escalate_owner_hours,
    overdueEscalateHours: row.overdue_escalate_hours,
    emailDailyCapPerMember: row.email_daily_cap_per_member,
    // Set to 4 on every row by 4A (default 4); a null would only come from an older row.
    workloadWarningThreshold: row.workload_warning_threshold ?? DEFAULT_WORKLOAD_WARNING_THRESHOLD,
    quietHoursStart: row.quiet_hours_start.slice(0, 5),
    quietHoursEnd: row.quiet_hours_end.slice(0, 5),
    defaultTaskReminders: parseReminderRules(row.default_task_reminders),
    // The column's check keeps it 0..6; a value outside reads as the default, Monday.
    weeklyDigestDay: isWeekdayIndex(row.weekly_digest_day) ? row.weekly_digest_day : 1,
    itemOverdueEscalateHours: row.item_overdue_escalate_hours,
    cycleDecideEscalateDays: row.cycle_decide_escalate_days,
    workingHoursOn: row.working_hours_on,
    workStartTime: row.work_start_time.slice(0, 5),
    workEndTime: row.work_end_time.slice(0, 5),
    lateGraceMinutes: row.late_grace_minutes,
    earlyLeaveWaitMinutes: row.early_leave_wait_minutes,
    approvalReminderUrgentMinutes: row.approval_reminder_urgent_minutes,
    approvalReminderHighTimes: [...row.approval_reminder_high_times]
      .map((time) => time.slice(0, 5))
      .sort(),
    approvalReminderDailyTime: row.approval_reminder_daily_time.slice(0, 5),
  };
}

/** The weekday choices for the weekly digest, Monday first, with today's setting marked. */
export function weeklyDigestChoices(
  weeklyDigestDay: WeekdayIndex,
): { value: WeekdayIndex; label: string; checked: boolean }[] {
  return WEEK_START_MONDAY.map((day) => ({
    value: day,
    label: WEEKDAY_NAMES[day].long,
    checked: day === weeklyDigestDay,
  }));
}

/** The weekly-off checkboxes, Monday first, with today's setting applied. */
export function weeklyOffChoices(
  weeklyOffDays: readonly number[],
): { value: number; label: string; short: string; checked: boolean }[] {
  return WEEK_START_MONDAY.map((day) => ({
    value: day,
    label: WEEKDAY_NAMES[day].long,
    short: WEEKDAY_NAMES[day].short,
    checked: weeklyOffDays.includes(day),
  }));
}

/** "Sunday", "Saturday and Sunday", "None" — the summary under the section heading. */
export function describeWeeklyOff(weeklyOffDays: readonly number[]): string {
  const names = WEEK_START_MONDAY.filter((day) => weeklyOffDays.includes(day)).map(
    (day) => WEEKDAY_NAMES[day].long,
  );
  if (names.length === 0) return "None";
  if (names.length === 1) return names[0] ?? "None";
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

export type HolidayYear = { year: string; holidays: (Holiday & { day: string })[] };

/**
 * Holidays grouped by calendar year, each year and each list in date order, each with its day in
 * words, "Fri 25 Dec" (owner 23 Dec 2026), without the year, which is the group's heading. The
 * weekday is in it: "is that a Sunday anyway?" is the first thing anyone asks of a holiday list.
 */
export function holidaysByYear(holidays: readonly Holiday[]): HolidayYear[] {
  const years = new Map<string, HolidayYear["holidays"]>();
  for (const holiday of [...holidays].sort((a, b) => a.date.localeCompare(b.date))) {
    const year = holiday.date.slice(0, 4);
    const entries = years.get(year) ?? [];
    entries.push({ ...holiday, day: formatIST(istDayStart(holiday.date), "EEE d MMM") });
    years.set(year, entries);
  }
  return [...years.entries()].map(([year, entries]) => ({ year, holidays: entries }));
}

/** Only dates that are still ahead matter for planning; past ones stay for the record. */
export function isUpcoming(holiday: Holiday, today: ISODate): boolean {
  return holiday.date >= today;
}

/**
 * A holiday the Owner may still remove (v1.8 V5a 6b, owner 2026-10-22): only before its date. On
 * its day or after it has already shaped attendance and leave, so it stays (`holiday_delete`
 * refuses it too).
 */
export function canRemoveHoliday(holiday: Holiday, today: ISODate): boolean {
  return holiday.date > today;
}

/** The Thresholds page's groups (6b.6, v1.8 V4), in order. */
export type ThresholdGroupKey =
  "working-day" | "approvals" | "tasks" | "client-work" | "notifications";

const hours = (n: number) => `${n} h`;

/** "hour", "2 hours", "30 min": how often the urgent reminder repeats. */
function minutesSummary(minutes: number): string {
  if (minutes === 60) return "hour";
  if (minutes % 60 === 0) return `${minutes / 60} hours`;
  return `${minutes} min`;
}

/** "Started at 10:16 counts as late": the Late grace in the time it means (v1.9, sample §7). */
export function lateExample(startTime: string, graceMinutes: number): string | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(startTime);
  if (!match) return null;
  const total = Number(match[1]) * 60 + Number(match[2]) + graceMinutes + 1;
  if (total >= 24 * 60) return null;
  const time = `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  return `Started at ${formatWallTime(time)} counts as late`;
}

/** "10 am – 6 pm · late after 15 min": the working hours in one line, on Thresholds and on Settings alike. */
export function workingHoursLine(
  t: Pick<Thresholds, "workingHoursOn" | "workStartTime" | "workEndTime" | "lateGraceMinutes">,
): string {
  return t.workingHoursOn
    ? `${formatWallTime(t.workStartTime)} – ${formatWallTime(t.workEndTime)} · late after ${t.lateGraceMinutes} min`
    : "Working hours off";
}

/**
 * Each Thresholds group's one-line summary of its saved values (6b.6: first glance, then depth),
 * shown on the group's row before it is opened. The escalation order reads as one line ("Not
 * noted: remind every 2 h → Admin at 4 h → Owner at 8 h"). The Approvals group joins when 6b.5
 * adds its settings.
 */
export function thresholdGroupSummaries(t: Thresholds): Record<ThresholdGroupKey, string> {
  return {
    "working-day": `${workingHoursLine(t)} · end-of-day reminder ${formatWallTime(t.logoutReminderTime)}`,
    approvals: `Urgent every ${minutesSummary(t.approvalReminderUrgentMinutes)} · high at ${t.approvalReminderHighTimes.map(formatWallTime).join(", ")} · medium and low at ${formatWallTime(t.approvalReminderDailyTime)}`,
    tasks: `Not noted: remind every ${hours(t.ackRepeatHours)} → Admin at ${hours(t.ackEscalateHours)} → Owner at ${hours(t.ackEscalateOwnerHours)} · overdue → ${hours(t.overdueEscalateHours)} · warn at ${t.workloadWarningThreshold} tasks a day`,
    "client-work": `Overdue deliverable → you after ${hours(t.itemOverdueEscalateHours)} · undecided period → you after ${t.cycleDecideEscalateDays} ${t.cycleDecideEscalateDays === 1 ? "day" : "days"}`,
    notifications: `Quiet ${formatWallTime(t.quietHoursStart)} – ${formatWallTime(t.quietHoursEnd)} · up to ${t.emailDailyCapPerMember} emails a day · weekly summary on ${WEEKDAY_NAMES[t.weeklyDigestDay].long}`,
  };
}
