import type { ISODate } from "@/core/time";

import type { ItemRow, ProjectState } from "./types";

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

/**
 * One of a client's open deliverables as the client Overview reads it (v3.16, owner 17 Dec 2026):
 * the item row with its project's state and delivery date and the day it became undated.
 */
export type ClientOpenItem = ItemRow & {
  projectState: ProjectState;
  deliveryDate: ISODate | null;
  undatedSince: ISODate;
};

function working(item: ClientOpenItem): boolean {
  return (
    (item.projectState === "open" || item.projectState === "in_progress") &&
    item.projectHeldAt === null
  );
}

function byPlan(a: ClientOpenItem, b: ClientOpenItem): number {
  if (a.plannedDate !== b.plannedDate) {
    if (a.plannedDate === null) return 1;
    if (b.plannedDate === null) return -1;
    return a.plannedDate < b.plannedDate ? -1 : 1;
  }
  return a.position < b.position ? -1 : a.position > b.position ? 1 : a.id < b.id ? -1 : 1;
}

/**
 * Each working, not held project's **next** deliverable (the client Overview's Active projects,
 * owner 17 Dec 2026): its open one with the earliest planned date, the undated ones after the
 * dated ones (then the list's order). Keyed by project.
 */
export function nextUpByProject(items: readonly ClientOpenItem[]): Map<string, ClientOpenItem> {
  const next = new Map<string, ClientOpenItem>();
  for (const item of [...items].filter(working).sort(byPlan)) {
    if (!next.has(item.projectId)) next.set(item.projectId, item);
  }
  return next;
}

/** A client's deliverables that need a date (`needsDate`), the longest undated first. */
export function clientUndated(items: readonly ClientOpenItem[], today: ISODate): ClientOpenItem[] {
  return items
    .filter((item) =>
      needsDate(item, {
        periodDate: item.cyclePeriodEnd ?? item.deliveryDate,
        working: working(item),
        today,
      }),
    )
    .sort((a, b) =>
      a.undatedSince !== b.undatedSince ? (a.undatedSince < b.undatedSince ? -1 : 1) : byPlan(a, b),
    );
}

/** "waiting 6 days" (since it became undated), "waiting today" on the day itself. */
export function waitingWords(since: ISODate, today: ISODate): string {
  const days = Math.round(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${since}T00:00:00Z`)) / 86_400_000,
  );
  if (days <= 0) return "waiting since today";
  return `waiting ${days} ${days === 1 ? "day" : "days"}`;
}

/** The client Overview's heading: "3 deliverables need a date". */
export function needDateTitle(count: number): string {
  return `${count} ${count === 1 ? "deliverable needs" : "deliverables need"} a date`;
}
