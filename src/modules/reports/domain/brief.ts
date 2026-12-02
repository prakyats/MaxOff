import { stuckCount } from "./stuck";

/**
 * The Reports brief's words (v3.4 "Reports at a glance", owner 1–2 Dec 2026). Pure.
 */

/** "1 day left in December", "30 days left in December" (today counts: the pace's own count). */
export function daysLeftWords(days: number, month: string): string {
  return `${days} ${days === 1 ? "day" : "days"} left in ${month}`;
}

/** "3 stuck over 3 days" ("200+" past the read's limit), or that nothing is (the row still opens Where work is stuck). */
export function briefStuckWords(count: number): string {
  if (count <= 0) return "Nothing stuck over 3 days";
  return `${stuckCount(count)} stuck over 3 days`;
}
