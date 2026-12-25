import { isTaskOverdue } from "@/core/lib/one-truth";
import {
  addISTDays,
  formatIST,
  isISODate,
  istDayStart,
  istWeekday,
  isWorkingDay,
  toISTDate,
  type ISODate,
  type WorkingDayRules,
} from "@/core/time";

/**
 * The Admin's work report (6.3; PRODUCT §4.13 "The Admin's report answers one question: is the
 * work getting done?"; Kickoff 6 decision 11, Kickoff 4 decision 18). Built now from the **task
 * KPIs only**: Rework, My turnaround, Overdue now and Acknowledgement lag, plus **Who is loaded this
 * week**, each split by engagement (employees and freelancers apart, so neither dilutes the other).
 * On time, Cycle progress and "where items sit longest" join in phase 7 with the items. Raw facts,
 * never a score (PRODUCT §2 principle 10). Pure, so every rule is unit-tested; RLS decides which
 * tasks the facts come from (the Admin's own scope).
 */

export type Engagement = "permanent" | "freelance";
export const ENGAGEMENTS: readonly Engagement[] = ["permanent", "freelance"];
export const ENGAGEMENT_LABELS: Record<Engagement, string> = {
  permanent: "Employees",
  freelance: "Freelancers",
};

// The period -------------------------------------------------------------------------------------------

export type Period = {
  kind: "week" | "month" | "custom";
  from: ISODate;
  to: ISODate;
  /** A custom range longer than allowed, cut to its latest days (the screen says so). */
  clipped?: true;
};

/** The longest custom range of the Admin's report (a quarter): it reads every hand-in in it. */
export const CUSTOM_MAX_DAYS = 92;

/**
 * The longest custom range of the Owner's reports (v3.0; kickoff 9 decision 12: "custom range
 * ≤ 366 days"): they are counted in the database (`report_*`), never read row by row.
 */
export const OWNER_CUSTOM_MAX_DAYS = 366;

/** The IST week (Monday to Sunday) holding `date`. */
export function weekOf(date: ISODate): Period {
  const back = (istWeekday(date) + 6) % 7;
  const from = addISTDays(date, -back);
  return { kind: "week", from, to: addISTDays(from, 6) };
}

/** The calendar month holding `date`. */
export function monthOf(date: ISODate): Period {
  const from = `${date.slice(0, 7)}-01` as ISODate;
  const next = new Date(`${from}T00:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const to = addISTDays(next.toISOString().slice(0, 10) as ISODate, -1);
  return { kind: "month", from, to };
}

function days(period: Pick<Period, "from" | "to">): number {
  return (
    Math.round(
      (Date.parse(`${period.to}T00:00:00Z`) - Date.parse(`${period.from}T00:00:00Z`)) / 86_400_000,
    ) + 1
  );
}

/**
 * The period the address asks for (`?period=week|month&at=<date>`, or `?from=&to=` for a custom
 * range), else this week. A custom range is clamped to `maxDays` (the Admin's `CUSTOM_MAX_DAYS`
 * unless given) and never runs past today; an unreadable one falls back to this week. With no
 * period at all it opens on `fallback`'s (v3.0: the Owner's reports open on this month).
 */
export function parsePeriod(
  params: Readonly<Record<string, string | string[] | undefined>>,
  today: ISODate,
  maxDays: number = CUSTOM_MAX_DAYS,
  /** The kind an address without one opens on: the Admin's report a week, the Owner's a month. */
  fallback: "week" | "month" = "week",
): Period {
  const one = (key: string) => {
    const value = params[key];
    return Array.isArray(value) ? value[0] : value;
  };
  const from = one("from");
  const to = one("to");
  if (isISODate(from) && isISODate(to) && from <= to && from <= today) {
    const end = to > today ? today : to;
    // Too long: keep the latest `maxDays` ending at To (the recent days are the ones asked about).
    const start = addISTDays(end, -(maxDays - 1));
    return start > from
      ? { kind: "custom", from: start, to: end, clipped: true }
      : { kind: "custom", from, to: end };
  }
  const at = one("at");
  const anchor = isISODate(at) && at <= today ? at : today;
  const kind = one("period") ?? fallback;
  return kind === "month" ? monthOf(anchor) : weekOf(anchor);
}

/** The period just before, the same kind and length ("last period beside it"). */
export function previousPeriod(period: Period): Period {
  if (period.kind === "week") return weekOf(addISTDays(period.from, -1));
  if (period.kind === "month") return monthOf(addISTDays(period.from, -1));
  const length = days(period);
  return {
    kind: "custom",
    from: addISTDays(period.from, -length),
    to: addISTDays(period.from, -1),
  };
}

/** The period after, or null when it would start after today (the pager's forward arrow). */
export function nextPeriod(period: Period, today: ISODate): Period | null {
  if (period.kind === "custom") return null;
  const start = addISTDays(period.to, 1);
  if (start > today) return null;
  return period.kind === "week" ? weekOf(start) : monthOf(start);
}

/** "This week", "Week of 28 Sep", "October 2026", "1 Oct – 15 Oct". */
export function periodLabel(period: Period, today: ISODate): string {
  const day = (date: ISODate, pattern: string) => formatIST(istDayStart(date), pattern);
  if (period.kind === "week") {
    return period.from === weekOf(today).from
      ? "This week"
      : `Week of ${day(period.from, "d MMM")}`;
  }
  if (period.kind === "month") {
    return period.from === monthOf(today).from ? "This month" : day(period.from, "MMMM yyyy");
  }
  return `${day(period.from, "d MMM")} – ${day(period.to, "d MMM")}`;
}

/** The period inside a sentence: "this week", "in October 2026", "from 1 Oct to 15 Oct". */
export function periodPhrase(period: Period, today: ISODate): string {
  const day = (date: ISODate, pattern: string) => formatIST(istDayStart(date), pattern);
  if (period.kind === "week") {
    return period.from === weekOf(today).from
      ? "this week"
      : `in the week of ${day(period.from, "d MMM")}`;
  }
  if (period.kind === "month") {
    return period.from === monthOf(today).from
      ? "this month"
      : `in ${day(period.from, "MMMM yyyy")}`;
  }
  return `from ${day(period.from, "d MMM")} to ${day(period.to, "d MMM")}`;
}

/**
 * The line under a custom range that was too long (owner walk, v3.0 step 6): "Showing 26 Nov 2025
 * – 26 Nov 2026 (up to a year)". Null when the range was shown whole.
 */
export function clippedWords(period: Period, maxDays: number): string | null {
  if (!period.clipped) return null;
  const day = (date: ISODate) => formatIST(istDayStart(date), "d MMM yyyy");
  const limit = maxDays >= 365 ? "up to a year" : `up to ${maxDays} days`;
  return `Showing ${day(period.from)} – ${day(period.to)} (${limit})`;
}

/**
 * The address of a period on a report (a view control: written with replace): `/reports` (the
 * Admin's work report) unless `base` names another (the Owner's People, Stage durations, Client
 * work).
 */
export function periodHref(period: Period, base: string = "/reports", query?: string): string {
  const more = query ? `&${query}` : "";
  if (period.kind === "custom") return `${base}?from=${period.from}&to=${period.to}${more}`;
  return `${base}?period=${period.kind}&at=${period.from}${more}`;
}

// The facts and the numbers ----------------------------------------------------------------------------

export type ReportFacts = {
  /** Every hand-in, with its task's deadline (v3.14: "Handed in on time"). */
  submissions: { taskId: string; at: string; primaryOwnerId: string; dueAt: string }[];
  reviews: {
    taskId: string;
    step: "admin" | "owner";
    decision: "approved" | "rejected";
    reviewerId: string;
    at: string;
    handedInAt: string | null;
    primaryOwnerId: string;
  }[];
  notes: { taskId: string; memberId: string; assignedAt: string; acknowledgedAt: string }[];
};

/** A value per engagement: the employees' and the freelancers'. */
export type Split<T> = Record<Engagement, T>;

export type ReworkValue = { sentBack: number; handedIn: number };

const HOUR = 3_600_000;

function inPeriod(instant: string, period: Pick<Period, "from" | "to">): boolean {
  const date = toISTDate(instant);
  return date >= period.from && date <= period.to;
}

/** The median of a list, null when empty. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] as number)
    : ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2;
}

function split<T>(make: () => T): Split<T> {
  return { permanent: make(), freelance: make() };
}

/**
 * **Rework** (PRODUCT §4.13): hand-ins sent back as *changes requested* ÷ hand-ins, in the period,
 * by the engagement of the task's primary owner (whose hand-in it is).
 */
export function rework(
  facts: ReportFacts,
  period: Pick<Period, "from" | "to">,
  engagementOf: (memberId: string) => Engagement,
): Split<ReworkValue> {
  const result = split<ReworkValue>(() => ({ sentBack: 0, handedIn: 0 }));
  for (const s of facts.submissions) {
    if (inPeriod(s.at, period)) result[engagementOf(s.primaryOwnerId)].handedIn += 1;
  }
  for (const r of facts.reviews) {
    if (r.decision === "rejected" && inPeriod(r.at, period)) {
      result[engagementOf(r.primaryOwnerId)].sentBack += 1;
    }
  }
  return result;
}

/**
 * **My turnaround**: the median hours from a task's Done (the hand-in reviewed) to **this Admin's
 * own** approval, in the period. The only KPI about the Admin.
 */
export function turnaround(
  facts: ReportFacts,
  period: Pick<Period, "from" | "to">,
  reviewerId: string,
  engagementOf: (memberId: string) => Engagement,
): Split<number | null> {
  const hours = split<number[]>(() => []);
  for (const r of facts.reviews) {
    if (r.reviewerId !== reviewerId || r.decision !== "approved" || !r.handedInAt) continue;
    if (!inPeriod(r.at, period)) continue;
    hours[engagementOf(r.primaryOwnerId)].push(
      (Date.parse(r.at) - Date.parse(r.handedInAt)) / HOUR,
    );
  }
  return { permanent: median(hours.permanent), freelance: median(hours.freelance) };
}

/**
 * **Acknowledgement lag**: the median hours from assignment to "Task Noted", for the notes tapped
 * in the period, by the engagement of the person the task was given to.
 */
export function acknowledgementLag(
  facts: ReportFacts,
  period: Pick<Period, "from" | "to">,
  engagementOf: (memberId: string) => Engagement,
): Split<number | null> {
  const hours = split<number[]>(() => []);
  for (const n of facts.notes) {
    if (!inPeriod(n.acknowledgedAt, period)) continue;
    hours[engagementOf(n.memberId)].push(
      Math.max(0, Date.parse(n.acknowledgedAt) - Date.parse(n.assignedAt)) / HOUR,
    );
  }
  return { permanent: median(hours.permanent), freelance: median(hours.freelance) };
}

/** An open task as the report reads it. */
export type OpenTask = {
  id: string;
  state: string;
  dueAt: string;
  primaryOwnerId: string;
  /** Active assignees. */
  assigneeIds: readonly string[];
  /** On hold since (v1.9 W8): its clock is stopped, so never overdue. */
  heldAt?: string | null;
  /** v5.5: a Drive link pasted in time is being copied: not overdue meanwhile. Never left out: a caller would count it. */
  copyingSince: string | null;
};

const FINAL = ["completed", "cancelled"];

/**
 * **Overdue now**: open tasks past their deadline, by the primary owner's engagement; never a held
 * one (v1.9 W8).
 */
export function overdueNow(
  open: readonly OpenTask[],
  now: Date,
  engagementOf: (memberId: string) => Engagement,
): Split<number> {
  const result = split(() => 0);
  for (const task of open) {
    if (isTaskOverdue(task, now)) {
      result[engagementOf(task.primaryOwnerId)] += 1;
    }
  }
  return result;
}

export type LoadRow = { memberId: string; open: number; overdue: number };

/**
 * **Who is loaded this week** (a list, never a rating): per person on open work, the open tasks
 * due by the end of this IST week (overdue ones included) and how many of them are overdue, from
 * the tasks the viewer sees. Most loaded first, then by name; split by engagement.
 */
export function loadThisWeek(
  open: readonly OpenTask[],
  today: ISODate,
  now: Date,
  engagementOf: (memberId: string) => Engagement,
  nameOf: (memberId: string) => string,
): Split<LoadRow[]> {
  const weekEnd = weekOf(today).to;
  const rows = new Map<string, LoadRow>();
  for (const task of open) {
    if (FINAL.includes(task.state) || toISTDate(task.dueAt) > weekEnd) continue;
    const overdue = isTaskOverdue(task, now);
    for (const memberId of task.assigneeIds) {
      const row = rows.get(memberId) ?? { memberId, open: 0, overdue: 0 };
      row.open += 1;
      if (overdue) row.overdue += 1;
      rows.set(memberId, row);
    }
  }
  const result = split<LoadRow[]>(() => []);
  for (const row of rows.values()) result[engagementOf(row.memberId)].push(row);
  for (const engagement of ENGAGEMENTS) {
    result[engagement].sort(
      (a, b) => b.open - a.open || nameOf(a.memberId).localeCompare(nameOf(b.memberId)),
    );
  }
  return result;
}

// Words ---------------------------------------------------------------------------------------------

/** "2 of 10 sent back (20%)", "None handed in". */
export function reworkWords({ sentBack, handedIn }: ReworkValue): string {
  if (handedIn === 0) return sentBack > 0 ? `${sentBack} sent back` : "None handed in";
  return `${sentBack} of ${handedIn} sent back (${Math.round((sentBack / handedIn) * 100)}%)`;
}

/** "3.5 h", "2 days", "No data". */
export function hoursWords(hours: number | null): string {
  if (hours === null) return "No data";
  if (hours < 48) return `${Math.round(hours * 10) / 10} h`;
  return `${Math.round((hours / 24) * 10) / 10} days`;
}

export function countWords(count: number): string {
  return count === 1 ? "1 task" : `${count} tasks`;
}

export function loadWords({ open, overdue }: LoadRow): string {
  const openWords = open === 1 ? "1 open" : `${open} open`;
  return overdue > 0 ? `${openWords} · ${overdue} overdue` : openWords;
}

/** How much of the period has passed by the end of today, 0..100 (the bars' "today" tick). */
export function periodShare(period: Pick<Period, "from" | "to">, today: ISODate): number {
  if (today < period.from) return 0;
  if (today >= period.to) return 100;
  return (days({ from: period.from, to: today }) / days(period)) * 100;
}

/**
 * Days left in the period counting today (IST), or null when today is not in it (a past or a
 * future period): the By Admin card's pace reads it (owner 1 Dec 2026).
 */
export function daysLeftIn(period: Pick<Period, "from" | "to">, today: ISODate): number | null {
  if (today < period.from || today > period.to) return null;
  return days({ from: today, to: period.to });
}

/**
 * The month clock's words for what is still open (owner 1 Dec 2026): "this month" while the period
 * runs; "at month end" once it has ended (the week's end, the period's end alike).
 */
export function clockWords(period: Period, today: ISODate): string {
  if (today <= period.to) {
    if (period.kind === "month") return "this month";
    if (period.kind === "week") return "this week";
    return "in this period";
  }
  if (period.kind === "month") return "at month end";
  if (period.kind === "week") return "at the week's end";
  return "at the period's end";
}

/**
 * The period before, named for the tiles' words ("4 fewer than Nov"): "Nov", "last week", "the
 * week of 3 Nov", "the days before".
 */
export function previousWords(period: Period, today: ISODate): string {
  const before = previousPeriod(period);
  if (period.kind === "month") return formatIST(istDayStart(before.from), "MMM");
  if (period.kind === "week") {
    return period.from === weekOf(today).from
      ? "last week"
      : `the week of ${formatIST(istDayStart(before.from), "d MMM")}`;
  }
  return "the days before";
}

/** Working days from `from` to `to`, both counted (the business calendar: weekly off, holidays). */
export function workingDaysBetween(from: ISODate, to: ISODate, rules: WorkingDayRules): number {
  let count = 0;
  for (let day = from; day <= to; day = addISTDays(day, 1))
    if (isWorkingDay(day, rules)) count += 1;
  return count;
}

/**
 * The share of the period's working days gone, today not counted (as the landing's clock), 0–100;
 * null when today is outside the period (the clock is not drawn then).
 */
export function workingShare(
  period: Pick<Period, "from" | "to">,
  today: ISODate,
  rules: WorkingDayRules,
): number | null {
  if (today < period.from || today > period.to) return null;
  const all = workingDaysBetween(period.from, period.to, rules);
  if (all === 0) return 100;
  const gone =
    today > period.from ? workingDaysBetween(period.from, addISTDays(today, -1), rules) : 0;
  return (gone / all) * 100;
}

/**
 * The By Admin clock's caption (locked drawing, page 3; owner 10 Dec 2026: working days): "56% of
 * working days gone · 48% done"; null when the clock is not drawn.
 */
export function periodClockCaption(
  share: number | null,
  facts: { done: number; planned: number },
): string | null {
  if (share === null) return null;
  const done = facts.planned > 0 ? Math.round((facts.done / facts.planned) * 100) : 0;
  return `${Math.round(share)}% of working days gone · ${done}% done`;
}

/**
 * The period the tiles compare against (owner, 10 Dec 2026). For the month running now, the same
 * point of the month before: its first working days up to the same working day as today
 * ("working day 16"; today counted, at least 1); a month shorter in working days ends at its end.
 * Every other period compares with the whole period before.
 */
export function comparedPeriod(
  period: Period,
  today: ISODate,
  rules: WorkingDayRules,
): { before: Period; workingDay: number | null } {
  const before = previousPeriod(period);
  if (period.kind !== "month" || today < period.from || today > period.to) {
    return { before, workingDay: null };
  }
  const workingDay = Math.max(1, workingDaysBetween(period.from, today, rules));
  let count = 0;
  let day = before.from;
  for (; day < before.to; day = addISTDays(day, 1)) {
    if (isWorkingDay(day, rules)) count += 1;
    if (count === workingDay) break;
  }
  return { before: { ...before, to: day }, workingDay };
}

/**
 * The line under the tiles (locked drawing; owner 10 Dec 2026): "Compared with the same point in
 * November (working day 16).", "Compared with November.", "Compared with last week.", "Compared
 * with the same number of days before."
 */
export function comparedWords(period: Period, today: ISODate, workingDay: number | null): string {
  const before = previousPeriod(period);
  if (period.kind === "month") {
    const month = formatIST(istDayStart(before.from), "MMMM");
    return workingDay === null
      ? `Compared with ${month}.`
      : `Compared with the same point in ${month} (working day ${workingDay}).`;
  }
  if (period.kind === "week") return `Compared with ${previousWords(period, today)}.`;
  return "Compared with the same number of days before.";
}

/**
 * The client page's Deliverables card pager (locked drawing, page 4): a month by its name
 * ("December 2026", this month too); a week or a custom range as `periodLabel` words them.
 */
export function summaryPeriodLabel(period: Period, today: ISODate): string {
  if (period.kind === "month") return formatIST(istDayStart(period.from), "MMMM yyyy");
  return periodLabel(period, today);
}
