/**
 * The emails the daily limit held back, in words (Settings → Notifications; the Owner, 23 Dec 2026: "Move it to
 * Settings", off Today). Pure: no React, no database.
 */

/** One day's emails by the limit that held them. */
export type HeldByLimit = { orgCap: number; memberCap: number };
export type HeldEmails = { today: HeldByLimit; yesterday: HeldByLimit };

type HeldDay = keyof HeldEmails;

/** "3 emails held back", the same words on the page and in the Settings line; the day is said after them. */
export function heldEmailsWords(count: number): string {
  return `${count} ${count === 1 ? "email" : "emails"} held back`;
}

/**
 * The limit that held them, with what can be done about it: the per-person one is set in Thresholds,
 * where the row opens; the email plan's own daily limit can't be changed here. One limit is named
 * alone, both with their counts.
 */
function limitWords({ memberCap, orgCap }: HeldByLimit): string {
  if (memberCap > 0 && orgCap > 0) {
    return `${memberCap} by the per-person limit (change it in Thresholds) · ${orgCap} by the email plan's, which can't be changed here`;
  }
  return memberCap > 0
    ? "By the per-person limit (change it in Thresholds)"
    : "By the email plan's limit, which can't be changed here";
}

/** A line a day, today first; a day with none has no line. */
export function heldEmailLines(
  held: HeldEmails,
): { day: HeldDay; title: string; reason: string }[] {
  return (["today", "yesterday"] as const).flatMap((day) => {
    const count = held[day].memberCap + held[day].orgCap;
    return count === 0
      ? []
      : [{ day, title: `${heldEmailsWords(count)} ${day}`, reason: limitWords(held[day]) }];
  });
}
