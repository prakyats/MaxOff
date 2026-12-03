import { stuckCount } from "./stuck";

/**
 * The Work card's words (v3.4 "Reports at a glance", owner 1–2 Dec 2026; v3.7 the landing's Work
 * card). Pure.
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

/**
 * v3.7 the Work card's second row: "2 clients with nothing planned" (Active clients with no
 * deliverable this month), or, at zero, the quiet line that keeps the row's place.
 */
export function unplannedWords(count: number): string {
  if (count <= 0) return "Every active client has work planned";
  return `${count} ${count === 1 ? "client" : "clients"} with nothing planned`;
}
