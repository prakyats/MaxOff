import { type DelayFact, type DelayGroup, delayPatterns } from "./owner-reports";
import type { PersonTasks } from "./tasks-by-person";
import type { Engagement } from "./work-report";

/**
 * "Late and overdue tasks" on Tasks by person (v3.11; the locked design, page 6; owner 8 Dec 2026,
 * answer E): the tasks completed late in the period and those overdue now (`report_task_delays_v2`,
 * the rows' own completed_late and overdue_now), employees in the charts and the list, freelancers counted apart.
 * Red for overdue now, amber for handed in late. Never money.
 */

const DAY_MS = 86_400_000;

/** At most this many bars per chart; past it, the smallest fold into one "Other" bar. */
export const CHART_BARS = 5;
/** The list's first rows; the rest open in place under "See all n". */
export const LATE_LIST_FIRST = 3;

/** Overdue now (still with its people, past its deadline); otherwise completed late in the period. */
export function isOverdue(fact: DelayFact): boolean {
  return fact.open;
}

/** Whole days past the deadline: to the hand-in, or to now while still open; at least 1. */
export function daysPast(fact: DelayFact, now: Date): number {
  const until = !fact.open && fact.handedInAt ? Date.parse(fact.handedInAt) : now.getTime();
  return Math.max(1, Math.round((until - Date.parse(fact.dueAt)) / DAY_MS));
}

export type LateSplit = { employees: DelayFact[]; freelancers: DelayFact[] };

/** Employees' facts and freelancers' facts; someone the directory doesn't know counts as an employee. */
export function splitLate(
  facts: readonly DelayFact[],
  engagementOf: (memberId: string) => Engagement | undefined,
): LateSplit {
  const split: LateSplit = { employees: [], freelancers: [] };
  for (const fact of facts) {
    (engagementOf(fact.primaryOwnerId) === "freelance" ? split.freelancers : split.employees).push(
      fact,
    );
  }
  return split;
}

/**
 * The facts split by the rows' own people (owner's audit, 8 Dec 2026): only a task whose primary
 * owner has a row on the page is listed (never the Owner's own), each under that row's block, so the
 * heading's counts equal the blocks' subtotals (late == completed late, overdue == overdue).
 */
export function lateForRows(facts: readonly DelayFact[], rows: readonly PersonTasks[]): LateSplit {
  const engagement = new Map(rows.map((row) => [row.memberId, row.engagement]));
  return splitLate(
    facts.filter((fact) => engagement.has(fact.primaryOwnerId)),
    (id) => engagement.get(id),
  );
}

export type LateCounts = { total: number; late: number; overdue: number };

export function lateCounts(facts: readonly DelayFact[]): LateCounts {
  const overdue = facts.filter(isOverdue).length;
  return { total: facts.length, late: facts.length - overdue, overdue };
}

/** The list's order: overdue now first, longest past first; then handed in late, latest first. */
export function sortLate(facts: readonly DelayFact[], now: Date): DelayFact[] {
  return [...facts].sort(
    (a, b) =>
      Number(isOverdue(b)) - Number(isOverdue(a)) ||
      daysPast(b, now) - daysPast(a, now) ||
      a.title.localeCompare(b.title) ||
      a.taskId.localeCompare(b.taskId),
  );
}

/** A chart's bars, most first: at most five, the smallest folded into "Other" past that. */
export function chartBars(groups: readonly DelayGroup[]): DelayGroup[] {
  if (groups.length <= CHART_BARS) return [...groups];
  const kept = groups.slice(0, CHART_BARS - 1);
  const rest = groups.slice(CHART_BARS - 1).reduce((sum, group) => sum + group.count, 0);
  return [...kept, { key: "__other", label: "Other", count: rest }];
}

/** The two charts' bars, as drawn: by task type and by client label ("No label" for none). */
export function lateCharts(facts: readonly DelayFact[]): {
  byType: DelayGroup[];
  byLabel: DelayGroup[];
} {
  const patterns = delayPatterns(facts, () => "");
  return {
    byType: chartBars(patterns.byType),
    byLabel: chartBars(
      patterns.byClient.map((group) =>
        group.key === "" ? { ...group, label: "No label" } : group,
      ),
    ),
  };
}

/**
 * "Employees · 14 in the period: 6 completed late · 8 overdue now"; a closed month's saved figures
 * say "2 overdue at close" (owner 22 Dec 2026).
 */
export function lateHeadingWords(counts: LateCounts, saved = false): string {
  return `Employees · ${counts.total} in the period: ${counts.late} completed late · ${counts.overdue} overdue ${saved ? "at close" : "now"}`;
}

/** "Freelancers apart: 1 completed late · 1 overdue". */
export function freelancersApartWords(counts: LateCounts): string {
  return `Freelancers apart: ${counts.late} completed late · ${counts.overdue} overdue`;
}

function dayWords(days: number): string {
  return days === 1 ? "1 day" : `${days} days`;
}

/**
 * A row's second line, as drawn: "Arjun · Edit · Delta Motors · overdue 6 days", or "Meera ·
 * Script · Bluepeak · handed in 2 days late · “Brief changed on the 9th”". No type or label: left out.
 */
export function lateRowWords(fact: DelayFact, ownerName: string, now: Date): string {
  const days = daysPast(fact, now);
  const parts = [ownerName, fact.typeName, fact.clientName].filter(
    (part): part is string => part !== null && part !== "",
  );
  parts.push(isOverdue(fact) ? `overdue ${dayWords(days)}` : `handed in ${dayWords(days)} late`);
  if (fact.lateReason) parts.push(`“${fact.lateReason}”`);
  return parts.join(" · ");
}

/** v3.15 T2 (owner, 10 Dec 2026): the charts show from this many late tasks; fewer are a list. */
export const LATE_CHARTS_FROM = 3;

/**
 * v3.15 T2: the "see the rest" row's words: "See the overdue task" (or "See the late task") for one,
 * "See both tasks" for two, "See all 5" from three.
 */
export function seeAllWords(
  employees: readonly DelayFact[],
  /** Listed apart in the same row: named when they are all there is ("See all 0", 23 Dec 2026). */
  freelancers: readonly DelayFact[] = [],
): string {
  const facts = employees.length > 0 ? employees : freelancers;
  if (facts.length === 1) {
    const only = facts[0];
    return only && isOverdue(only) ? "See the overdue task" : "See the late task";
  }
  if (facts.length === 2) return "See both tasks";
  return `See all ${facts.length}`;
}

/** The charts' line: "most: Maple & Moss Florists, 3" (the chart's first bar). */
export function lateFoldWords(byLabel: readonly DelayGroup[]): string {
  const most = byLabel[0];
  return most ? `most: ${most.label}, ${most.count}` : "";
}
