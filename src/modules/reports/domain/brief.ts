import { type BoardFacts, percentOf } from "./owner-reports";
import { STUCK_RED_DAYS, stuckCount } from "./stuck";

/**
 * The Reports brief's words and the report rows' key numbers (v3.4 "Reports at a glance", owner
 * 1–2 Dec 2026). Pure.
 */

/**
 * "30 days left, including today" (the pace's own count, today included); on the month's last
 * day "Last day of the month".
 */
export function daysLeftWords(days: number): string {
  if (days <= 1) return "Last day of the month";
  return `${days} days left, including today`;
}

/** "3 stuck over 3 days" ("200+" past the read's limit), or that nothing is. */
export function briefStuckWords(count: number): string {
  if (count <= 0) return "Nothing stuck over 3 days";
  return `${stuckCount(count)} stuck over 3 days`;
}

/** A report row's key number and its mini bar's parts (percentages that add up to 100 or less). */
export type RowKey = {
  text: string;
  tone: "plain" | "quiet";
  parts: { part: string; share: number }[];
};

/** Client work: "6 of 17 done", the five parts as the bar. */
export function clientWorkKey(totals: BoardFacts): RowKey {
  if (totals.planned === 0) return { text: "Nothing planned", tone: "quiet", parts: [] };
  const share = (count: number) => (Math.max(0, count) / totals.planned) * 100;
  return {
    text: `${totals.done} of ${totals.planned} done`,
    tone: "plain",
    parts: [
      { part: "done", share: share(totals.done) },
      { part: "overdue", share: share(totals.overdue) },
      { part: "noDate", share: share(totals.noDate) },
      { part: "onTrack", share: share(totals.onTrack) },
      { part: "held", share: share(totals.held) },
    ].filter((part) => part.share > 0),
  };
}

/**
 * Where work is stuck: "4 waiting", the bar split by how long (red from 5 days, amber below: the
 * report's own tones).
 */
export function stuckKey(waiting: readonly { waitingDays: number }[]): RowKey {
  if (waiting.length === 0) return { text: "Nothing stuck", tone: "quiet", parts: [] };
  const red = waiting.filter((item) => item.waitingDays >= STUCK_RED_DAYS).length;
  const share = (count: number) => (count / waiting.length) * 100;
  return {
    text: `${stuckCount(waiting.length)} waiting`,
    tone: "plain",
    parts: [
      { part: "red", share: share(red) },
      { part: "amber", share: share(waiting.length - red) },
    ].filter((part) => part.share > 0),
  };
}

/** Month: "41 of 66 days worked" so far (the team), the share worked as the bar. */
export function monthKey(people: readonly { workingDays: number; daysWorked: number }[]): RowKey {
  const working = people.reduce((sum, person) => sum + person.workingDays, 0);
  const worked = people.reduce((sum, person) => sum + person.daysWorked, 0);
  if (working === 0) return { text: "No working days yet", tone: "quiet", parts: [] };
  return {
    text: `${halves(worked)} of ${halves(working)} days worked`,
    tone: "plain",
    parts: [{ part: "worked", share: Math.min(100, percentOf(worked, working) ?? 0) }],
  };
}

/** "4", "2½": halves are the only fractions a day count has. */
function halves(value: number): string {
  const whole = Math.floor(value);
  if (Math.round((value - whole) * 2) !== 1) return String(whole);
  return whole === 0 ? "½" : `${whole}½`;
}
