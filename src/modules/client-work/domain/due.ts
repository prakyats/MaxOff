import { addISTDays, formatIST, istDayStart, type ISODate } from "@/core/time";

import type { Due, DueGroupKey, DueStatus } from "./due-words";
import { daysBetween, shortDate, weekEnd } from "./items";
import type { ItemState } from "./types";

/**
 * **When a deliverable is due, as every count says it** (the calm Clients, owner 23 Dec 2026; the
 * reports' one truth, `app.deliverable_status`): an open one is **late** past its planned date or,
 * with none, past the end of its month or week (a one-time project's delivery date); until then it
 * has **no date**; one of a held project is **on hold** and neither. So "3 late" beside a client is the
 * three late rows on that client's page and under Late in All deliverables. Pure: the screens pass
 * what they read. Worked out on the server; what a row then says is `due-words.ts`.
 */
export type DueItem = {
  state: ItemState;
  plannedDate: ISODate | null;
  /** Its month's or week's end, or a one-time project's delivery date; null when it has neither. */
  periodDate: ISODate | null;
  /** Its project is on hold: its clock is stopped. */
  held: boolean;
};

/** "Today", "Tomorrow", "24 Dec". */
export function whenWords(date: ISODate, today: ISODate): string {
  if (date === today) return "Today";
  if (date === addISTDays(today, 1)) return "Tomorrow";
  return shortDate(date);
}

export function dueOf(item: DueItem, today: ISODate): Due {
  const when = item.plannedDate === null ? null : whenWords(item.plannedDate, today);
  if (item.state !== "open") return { status: "finished", when, late: null };
  if (item.held) return { status: "on_hold", when, late: null };
  const date = item.plannedDate ?? item.periodDate;
  if (date !== null && date < today) {
    const days = daysBetween(date, today);
    return { status: "late", when, late: `${days} ${days === 1 ? "day" : "days"} late` };
  }
  return { status: item.plannedDate === null ? "no_date" : "dated", when, late: null };
}

const RANK: Record<DueStatus, number> = {
  late: 0,
  dated: 1,
  no_date: 2,
  on_hold: 3,
  finished: 4,
};

/** What matters first: the latest late one, then the nearest date, then no date, then held. */
export function sortByDue<
  T extends {
    id: string;
    title: string;
    due: Due;
    plannedDate: ISODate | null;
    periodDate: ISODate | null;
  },
>(rows: readonly T[]): T[] {
  const date = (row: T) => row.plannedDate ?? row.periodDate ?? "9999";
  return [...rows].sort(
    (a, b) =>
      RANK[a.due.status] - RANK[b.due.status] ||
      date(a).localeCompare(date(b)) ||
      a.title.localeCompare(b.title) ||
      a.id.localeCompare(b.id),
  );
}

/** Its group in All deliverables; "This week" is up to Sunday, as an Admin's Today counts it. */
export function dueGroupOf(
  item: { due: Due; plannedDate: ISODate | null },
  today: ISODate,
): DueGroupKey | null {
  if (item.due.status === "finished") return null;
  if (item.due.status !== "dated") return item.due.status;
  return item.plannedDate !== null && item.plannedDate <= weekEnd(today) ? "week" : "later";
}

/**
 * "November", when a deliverable belongs to another month than this one (its cycle's label,
 * "November 2026"; the same month of another year in full); null for this month's, a week's or a
 * one-time project's.
 */
export function otherMonth(cycleLabel: string | null, today: ISODate): string | null {
  const month = cycleLabel?.match(/^([A-Z][a-z]+) (\d{4})$/);
  if (!month) return null;
  const now = istDayStart(today);
  if (month[1] !== formatIST(now, "MMMM")) return month[1] ?? null;
  return month[2] === formatIST(now, "yyyy") ? null : cycleLabel;
}
