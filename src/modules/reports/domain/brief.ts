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

/**
 * v3.7 (corrected locked design, 3 Dec 2026: working days everywhere): the Work card's line under
 * its title, "12 working days left, including today"; the last one "Last working day of the month";
 * after the month's last working day "No working days left this month".
 */
export function workingDaysLeftWords(left: number): string {
  if (left <= 0) return "No working days left this month";
  if (left === 1) return "Last working day of the month";
  return `${left} working days left, including today`;
}

/** The Work card's clock caption: "56% of working days gone · 48% done". */
export function clockCaption(gonePercent: number, donePercent: number): string {
  return `${gonePercent}% of working days gone · ${donePercent}% done`;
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
