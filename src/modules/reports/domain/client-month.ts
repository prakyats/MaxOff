import { formatIST, istDayStart, type ISODate } from "@/core/time";

import type { BoardFacts, ClientRow, ClientSummary, ProjectPart } from "./owner-reports";
import { type Period, periodLabel } from "./work-report";

/**
 * The words of a client's month (the calm Clients, owner 23 Dec 2026): its line on the client's page
 * ("December", "1 of 6 done") and the panel it opens, which says **only what is not zero**. Pure,
 * unit-tested.
 */

/** "December"; another year's in full, "November 2025"; a custom range by its dates. */
export function monthTitle(period: Period, today: ISODate): string {
  if (period.kind !== "month") return periodLabel(period, today);
  const from = istDayStart(period.from);
  return formatIST(from, period.from.slice(0, 4) === today.slice(0, 4) ? "MMMM" : "MMMM yyyy");
}

/** The line's one fact: "1 of 6 done", "Nothing planned", or that the read failed. */
export function monthFact(summary: ClientSummary | null): string {
  if (summary === null) return "Couldn't load";
  const { done, planned } = summary.client;
  return planned === 0 ? "Nothing planned" : `${done} of ${planned} done`;
}

export type MonthPart = "late" | "no_date" | "on_track" | "on_hold";

/** What is not done, each part only when there is some. */
export function monthCounts(
  facts: Pick<BoardFacts, "overdue" | "noDate" | "onTrack" | "held">,
): { key: MonthPart; label: string; count: number }[] {
  const parts: { key: MonthPart; label: string; count: number }[] = [
    { key: "late", label: "Late", count: facts.overdue },
    { key: "no_date", label: "No date", count: facts.noDate },
    { key: "on_track", label: "On track", count: facts.onTrack },
    { key: "on_hold", label: "On hold", count: facts.held },
  ];
  return parts.filter((part) => part.count > 0);
}

/** A project's one word in the panel: what is wrong with a dot, else plainly how it stands. */
export function monthKey(project: ProjectPart): {
  words: string;
  tone: "danger" | "attention" | null;
} {
  // Amber, as on the Owner's card: a running project with nothing in the month is worth a look.
  if (project.planned === 0) return { words: "Nothing planned", tone: "attention" };
  if (project.overdue > 0) return { words: `${project.overdue} late`, tone: "danger" };
  if (project.noDate > 0) return { words: `${project.noDate} no date`, tone: "attention" };
  if (project.held > 0) return { words: `${project.held} on hold`, tone: "attention" };
  if (project.onTrack > 0) return { words: `${project.onTrack} on track`, tone: null };
  return { words: "All done", tone: null };
}

/** "4 · oldest 52 days at Idea"; null when nothing is stuck. */
export function stuckInAMonth(
  row: Pick<ClientRow, "stuck" | "stuckOldestDays" | "stuckOldestStage">,
): string | null {
  if (row.stuck <= 0) return null;
  const days = Math.floor(row.stuckOldestDays ?? 0);
  const at = row.stuckOldestStage ? ` at ${row.stuckOldestStage}` : "";
  return `${row.stuck} · oldest ${days} ${days === 1 ? "day" : "days"}${at}`;
}

/** "Once", "3 times"; null when nothing was sent back. */
export function sentBackTimes(count: number): string | null {
  if (count <= 0) return null;
  return count === 1 ? "Once" : `${count} times`;
}
