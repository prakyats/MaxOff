import { istDayStart, toISTDate, type ISODate } from "@/core/time";

import { stagesByItem } from "./items";
import type { Cycle, Item, ItemStage } from "./types";

/**
 * The Admin's work report's item KPIs (7.4; PRODUCT §4.13, kickoff 7 decision 25), from the items
 * the viewer sees (RLS: an Admin's clients). Pure, unit-tested.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * **On time**: items approved on or before their planned date ÷ items with a planned date, over
 * the items planned in the period (closed and carried ones left out: they were not delivered
 * there).
 */
export function onTime(
  items: readonly Pick<Item, "plannedDate" | "state" | "approvedAt">[],
  period: { from: ISODate; to: ISODate },
): { onTime: number; planned: number } {
  let planned = 0;
  let early = 0;
  for (const item of items) {
    if (!item.plannedDate || item.plannedDate < period.from || item.plannedDate > period.to)
      continue;
    if (item.state === "cancelled" || item.state === "carried") continue;
    planned += 1;
    if (
      item.state === "approved" &&
      item.approvedAt &&
      toISTDate(item.approvedAt) <= item.plannedDate
    ) {
      early += 1;
    }
  }
  return { onTime: early, planned };
}

/** "6 of 8 on time (75%)", "Nothing planned". */
export function onTimeWords({
  onTime: early,
  planned,
}: {
  onTime: number;
  planned: number;
}): string {
  if (planned === 0) return "Nothing planned";
  return `${early} of ${planned} on time (${Math.round((early / planned) * 100)}%)`;
}

/**
 * **Cycle progress**: done ÷ planned over the current cycles' items (closed and carried-out ones
 * left out, as the progress line; amendment D3: done is approved, one figure).
 */
export function cycleProgressWords(progress: { total: number; done: number }): string {
  if (progress.total === 0) return "No current deliverables";
  return `${progress.done} of ${progress.total} done`;
}

export type SitRow = {
  stage: string;
  count: number;
  medianDays: number;
  /** v3.14 (the Admin's "Where your deliverables sit"): the longest wait there now. */
  longestDays: number;
};

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/**
 * **Where items sit longest**: the open items grouped by their first unticked stage (the item's
 * own active stages in order, amendment D2), each with its count and the median days waiting
 * there: since the previous stage's tick; with none, since the cycle's start or since it was made,
 * whichever is later (owner, 24 Dec 2026: work added later in a month; the rule of "stuck",
 * `v425_stuck_from_its_own_day`). A deliverable carried on from an earlier cycle was made there, so the
 * cycle's start counts; a one-time cycle has none, so its making. Items with no stages, or with every stage ticked, are left out. Grouped by the
 * stage's name. Longest wait first.
 */
export function sitLongest(input: {
  items: readonly Pick<Item, "id" | "cycleId" | "state" | "createdAt" | "carriedFromItemId">[];
  stages: readonly ItemStage[];
  cycles: readonly Pick<Cycle, "id" | "periodStart">[];
  now: Date;
}): SitRow[] {
  const stagesOf = stagesByItem(input.stages);
  const startOf = new Map(input.cycles.map((cycle) => [cycle.id, cycle.periodStart]));
  const groups = new Map<string, { stage: string; days: number[] }>();
  for (const item of input.items) {
    if (item.state !== "open") continue;
    const stages = stagesOf.get(item.id) ?? [];
    if (stages.length === 0) continue;
    const index = stages.findIndex((stage) => stage.doneAt === null);
    if (index < 0) continue;
    const stage = stages[index];
    if (!stage) continue;
    const previous = index > 0 ? (stages[index - 1]?.doneAt ?? undefined) : undefined;
    const periodStart = startOf.get(item.cycleId);
    const made = Date.parse(item.createdAt);
    const start = periodStart ? istDayStart(periodStart).getTime() : null;
    const since = previous
      ? Date.parse(previous)
      : start === null
        ? made
        : item.carriedFromItemId === null
          ? Math.max(start, made)
          : start;
    const days = Math.max(0, (input.now.getTime() - since) / DAY_MS);
    // A stage in a named group is its own row (6b): the same name in two groups is two rows. In
    // this sentence the group goes in brackets, "Collect info (Edit stage)": its "·" already
    // parts the count from the median, so "Edit stage · Collect info" read as two stages (owner
    // walk, v3.0 step 12). v3.0 (R7): names match ignoring case ("Edit" and "edit" are one row),
    // shown as first seen.
    const name = stage.groupLabel === null ? stage.name : `${stage.name} (${stage.groupLabel})`;
    const key = name.toLocaleLowerCase("en-IN");
    const group = groups.get(key) ?? { stage: name, days: [] };
    group.days.push(days);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map(({ stage, days }) => ({
      stage,
      count: days.length,
      medianDays: median(days),
      longestDays: Math.max(...days),
    }))
    .sort(
      (a, b) => b.medianDays - a.medianDays || b.count - a.count || a.stage.localeCompare(b.stage),
    );
}

/** "8 waiting at Edit · median 3 days"; in a named group "4 waiting at Collect info (Edit stage) · …". */
export function sitWords(row: Pick<SitRow, "stage" | "count" | "medianDays">): string {
  // W6 (v1.8 V4): whole days, never "20.2".
  const days = Math.round(row.medianDays);
  return `${row.count} waiting at ${row.stage} · median ${days} ${days === 1 ? "day" : "days"}`;
}
