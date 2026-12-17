import type { ISODate } from "@/core/time";

/**
 * v3.16 "Dates first" (owner 17 Dec 2026, Option B): every client deliverable gets a planned date.
 * The rule for "needs a date" is the reports' one truth (`app.deliverable_status(...) = 'no_date'`):
 * open, no planned date, its period (its cycle's end, or a one-time project's delivery date) not
 * ended, its project working and not held. Pure: the screens pass what they read.
 */
export function needsDate(
  item: { state: string; plannedDate: ISODate | null },
  context: {
    /** The cycle's end, or a one-time project's delivery date; null when it has neither. */
    periodDate: ISODate | null;
    /** The project is open or in progress and not on hold. */
    working: boolean;
    today: ISODate;
  },
): boolean {
  if (item.state !== "open" || item.plannedDate !== null || !context.working) return false;
  return context.periodDate === null || context.periodDate >= context.today;
}

/** One undated deliverable of the caller's clients (`my_undated_deliverables()`). */
export type UndatedDeliverable = {
  itemId: string;
  title: string;
  projectId: string;
  projectName: string;
  clientId: string;
  clientName: string;
  cycleLabel: string | null;
  /** The day it has been undated since (added, or its date last changed). */
  since: ISODate;
};

/** A client's line on Admin Today's card: "Blue Bakery · 3 deliverables". */
export type UndatedClient = {
  clientId: string;
  clientName: string;
  items: UndatedDeliverable[];
};

/** The card's lines, one per client, in the read's order (by name). */
export function undatedByClient(rows: readonly UndatedDeliverable[]): UndatedClient[] {
  const byClient = new Map<string, UndatedClient>();
  for (const row of rows) {
    const line = byClient.get(row.clientId) ?? {
      clientId: row.clientId,
      clientName: row.clientName,
      items: [],
    };
    line.items.push(row);
    byClient.set(row.clientId, line);
  }
  return [...byClient.values()];
}

export function deliverablesWords(count: number): string {
  return `${count} ${count === 1 ? "deliverable" : "deliverables"}`;
}

/** The card's heading: "Date 4 deliverables". */
export function dateCardTitle(count: number): string {
  return `Date ${deliverablesWords(count)}`;
}

/** Set dates' commit button: "Save 3 dates", "Save 1 date"; nothing picked yet, "Pick a date". */
export function saveDatesLabel(picked: number): string {
  if (picked === 0) return "Pick a date";
  return `Save ${picked} ${picked === 1 ? "date" : "dates"}`;
}

/**
 * The picks grouped by date, so each date is one `items_set_planned_date` call (one transaction,
 * one audited row per deliverable), earliest date first.
 */
export function picksByDate(
  picks: Readonly<Record<string, ISODate>>,
): { plannedDate: ISODate; itemIds: string[] }[] {
  const groups = new Map<ISODate, string[]>();
  for (const [itemId, date] of Object.entries(picks)) {
    groups.set(date, [...(groups.get(date) ?? []), itemId]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([plannedDate, itemIds]) => ({ plannedDate, itemIds }));
}
