import { isTaskOverdue } from "@/core/lib/one-truth";
import { addISTDays, formatIST, istDayStart, type ISODate, toISTDate } from "@/core/time";

import {
  type AdminFacts,
  type BoardFacts,
  type ClientRow,
  percentOf,
  rowKey,
  type Tone,
} from "./owner-reports";
import type { Engagement, OpenTask, Period, ReportFacts } from "./work-report";

/**
 * The Admin's Reports (v3.14, locked 3 Dec 2026, page 13): the words and figures of the page, from
 * the Admin's own reads (`report_my_client_board`, `report_my_admin_facts`) and the tasks the Admin
 * sees (RLS). Pure. Never money, attendance or leave.
 */

/** One of the Admin's clients: By client's row plus since when its held work waits. */
export type MyClientRow = ClientRow & {
  /** The earliest hold of its held, unfinished projects (IST date); null: none held. */
  heldSince: ISODate | null;
};

/** The Admin's card facts (`report_my_admin_facts`). */
export type MyAdminFacts = Pick<
  AdminFacts,
  "sentBack" | "approveMedianHours" | "overdueEarlier" | "dueThisWeek" | "oldestOverdue" | "nextDue"
> & {
  /** Done to approved, the period before (the "was 9 h"). */
  prevApproveMedianHours: number | null;
  /** The period's working days, and those before today (IST). */
  workingDays: number;
  workingDaysGone: number;
};

/** "3 clients", "1 client". */
export function clientsWords(count: number): string {
  return count === 1 ? "1 client" : `${count} clients`;
}

/**
 * A client row's one number (the drawing's `keyOf`, By client's `rowKey`), with since when its
 * held work waits: "3 on hold · since 8 Dec".
 */
export function myRowKey(row: MyClientRow): { text: string; tone: Tone } {
  const key = rowKey(row);
  if (row.heldSince && row.overdue === 0 && row.noDate === 0 && row.held > 0 && row.planned > 0) {
    return {
      ...key,
      text: `${key.text} · since ${formatIST(istDayStart(row.heldSince), "d MMM")}`,
    };
  }
  return key;
}

/** Everything stuck over 3 days on the Admin's clients (owner decision 2, 3 Dec 2026). */
export function myStuck(rows: readonly Pick<ClientRow, "stuck">[]): number {
  return rows.reduce((sum, row) => sum + row.stuck, 0);
}

/** The client whose work has waited longest (the stuck row's tap), or null. */
export function oldestStuckClient<T extends Pick<ClientRow, "stuck" | "stuckOldestDays">>(
  rows: readonly T[],
): T | null {
  let oldest: T | null = null;
  for (const row of rows) {
    if (row.stuck <= 0) continue;
    if (!oldest || (row.stuckOldestDays ?? 0) > (oldest.stuckOldestDays ?? 0)) oldest = row;
  }
  return oldest;
}

/** "On time · 4 pts better than Nov", "… worse than Nov", "… same as Nov", or plain "On time". */
export function onTimeTrendWords(
  totals: Pick<BoardFacts, "done" | "doneOnTime" | "prevDone" | "prevDoneOnTime">,
  versus: string,
): string {
  const now = percentOf(totals.doneOnTime, totals.done);
  const before = percentOf(totals.prevDoneOnTime, totals.prevDone);
  if (now === null || before === null) return "On time";
  if (now === before) return `On time · same as ${versus}`;
  const points = Math.abs(now - before);
  return `On time · ${points} ${points === 1 ? "pt" : "pts"} ${now > before ? "better" : "worse"} than ${versus}`;
}

/** Hours in a few words: "6 h", "1.5 d". */
export function shortHours(hours: number | null): string {
  if (hours === null) return "—";
  if (hours < 24) return `${Math.round(hours)} h`;
  return `${(hours / 24).toFixed(1)} d`;
}

/**
 * A figure against the period before, for a figure where less is better (hours, a share sent
 * back): "better, was 9 h", "worse, was 9 h", "same as before", or null when either is missing.
 */
export function lowerIsBetterWords(
  now: number | null,
  before: number | null,
  say: (value: number) => string,
): string | null {
  if (now === null || before === null) return null;
  if (say(now) === say(before)) return "same as before";
  return `${now < before ? "better" : "worse"}, was ${say(before)}`;
}

/** The same, for a figure where more is better (a share on time). */
export function higherIsBetterWords(
  now: number | null,
  before: number | null,
  say: (value: number) => string,
): string | null {
  return lowerIsBetterWords(now === null ? null : -now, before === null ? null : -before, (value) =>
    say(-value),
  );
}

/**
 * The period before, up to the same point (the tasks' "vs the same point in November"): the
 * period before, cut to as many days as have gone in this one, today included. A period that has
 * ended compares with the whole period before.
 */
export function samePointBefore(
  period: Pick<Period, "from" | "to">,
  before: Pick<Period, "from" | "to">,
  today: ISODate,
): { from: ISODate; to: ISODate } {
  if (today < period.from || today >= period.to) return { from: before.from, to: before.to };
  const gone = Math.round(
    (istDayStart(today).getTime() - istDayStart(period.from).getTime()) / 86_400_000,
  );
  const to = addISTDays(before.from, gone);
  return { from: before.from, to: to < before.to ? to : before.to };
}

function inRange(instant: string, range: { from: ISODate; to: ISODate }): boolean {
  const date = toISTDate(instant);
  return date >= range.from && date <= range.to;
}

/** A share in whole percent: "12%", or "—" when there is nothing to divide. */
export function percentWords(value: number | null): string {
  return value === null ? "—" : `${value}%`;
}

/**
 * **Rework** over every task the Admin sees, in a range: hand-ins sent back as changes requested,
 * of all hand-ins (whole percent), or null when none were handed in.
 */
export function reworkShare(
  facts: Pick<ReportFacts, "submissions" | "reviews">,
  range: { from: ISODate; to: ISODate },
): number | null {
  const handedIn = facts.submissions.filter((s) => inRange(s.at, range)).length;
  const sentBack = facts.reviews.filter(
    (r) => r.decision === "rejected" && inRange(r.at, range),
  ).length;
  return percentOf(sentBack, handedIn);
}

/** The median of a list, or null when it is empty. */
function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? null)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/** **Acknowledgement lag**: median hours from assignment to Task Noted, tapped in the range. */
export function ackLagHours(
  facts: Pick<ReportFacts, "notes">,
  range: { from: ISODate; to: ISODate },
): number | null {
  return median(
    facts.notes
      .filter((n) => inRange(n.acknowledgedAt, range))
      .map((n) => Math.max(0, Date.parse(n.acknowledgedAt) - Date.parse(n.assignedAt)) / 3_600_000),
  );
}

/**
 * **Handed in on time**: of the tasks first handed in during the range, the share whose first
 * hand-in came on or before the deadline (the landing's "completed late" rule, turned round).
 * Each task counts once, by its first hand-in in the facts. Null when none were handed in.
 */
export function handedInOnTime(
  facts: Pick<ReportFacts, "submissions">,
  range: { from: ISODate; to: ISODate },
): number | null {
  const first = new Map<string, { at: string; dueAt: string }>();
  for (const s of facts.submissions) {
    const seen = first.get(s.taskId);
    if (!seen || Date.parse(s.at) < Date.parse(seen.at)) first.set(s.taskId, s);
  }
  let total = 0;
  let onTime = 0;
  for (const s of first.values()) {
    if (!inRange(s.at, range)) continue;
    total += 1;
    if (Date.parse(s.at) <= Date.parse(s.dueAt)) onTime += 1;
  }
  return percentOf(onTime, total);
}

/**
 * **Overdue now**, with who holds them: the open tasks past their deadline (never a held one),
 * counted by primary owner, most first: `{ total: 4, people: [["Arjun", 3], ["Dev", 1]] }`.
 */
export function overdueByOwner(
  open: readonly OpenTask[],
  now: Date,
  nameOf: (memberId: string) => string,
): { total: number; people: { memberId: string; name: string; count: number }[] } {
  const counts = new Map<string, number>();
  for (const task of open) {
    if (!isTaskOverdue(task, now)) continue;
    counts.set(task.primaryOwnerId, (counts.get(task.primaryOwnerId) ?? 0) + 1);
  }
  const people = [...counts.entries()]
    .map(([memberId, count]) => ({ memberId, name: nameOf(memberId), count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return { total: people.reduce((sum, p) => sum + p.count, 0), people };
}

/** "Arjun 3 · Dev 1" (first names, as drawn), or "None overdue". */
export function overdueNamesWords(people: readonly { name: string; count: number }[]): string {
  if (people.length === 0) return "None overdue";
  return people.map((p) => `${p.name.split(" ")[0] ?? p.name} ${p.count}`).join(" · ");
}

/** "longest 3 days", "longest 1 day", "" under a day (the drawing's Posting row). */
export function longestWords(days: number): string {
  const whole = Math.floor(days);
  if (whole < 1) return "";
  return `longest ${whole} ${whole === 1 ? "day" : "days"}`;
}

/** "9 open · by next stage". */
export function openByStageWords(open: number): string {
  return `${open} open · by next stage`;
}

/** Who is loaded this week: Employees first, then Freelancers, as drawn. */
export const LOAD_GROUPS: readonly { engagement: Engagement; label: string }[] = [
  { engagement: "permanent", label: "Employees" },
  { engagement: "freelance", label: "Freelancers" },
];
