/**
 * The guide pictures' working day, from the time of the run (owner, 3 Dec 2026: "the pictures no
 * longer depend on the IST clock"). The app reads the real clock (Postgres `now()`, `core/time`),
 * so the demo day is built around the run instead: the pictures show the same people, wording and
 * states at any hour, and only an evening run stretches the end time.
 *
 * - Work starts at 10:00 whenever a day can show its asks to leave early (the oldest is 40 minutes
 *   before now, and at least an hour after the start); earlier in the morning it starts as late as
 *   that allows, never before 07:00.
 * - Work ends at 6:00 pm, or later in the evening: an hour after now, rounded up to the half hour,
 *   never after 11:30 pm.
 * - The late start is 22 minutes after the start; the on-time one, 2 minutes before it.
 *
 * Outside that (roughly before 8:40 am and after 10:30 pm IST) no such day fits in one IST date,
 * and the run is refused with a reason.
 */

/** 10:00, 07:00, 6:00 pm and 11:30 pm, in minutes after midnight IST. */
export const DAY_START = 10 * 60;
export const EARLIEST_START = 7 * 60;
export const DAY_END = 18 * 60;
export const LATEST_END = 23 * 60 + 30;
/** The oldest ask to leave early in any picture, in minutes before now (`ASKED_AGO`). */
export const OLDEST_ASK_MIN = 40;
/** How long after the start the oldest ask may be, at the least. */
export const ASK_AFTER_START_MIN = 60;
/** The late start's lateness (the strip's "Late 22 min"). */
export const LATE_MIN = 22;

/**
 * @param {number} nowMin minutes after midnight IST, 0 to 1439
 * @returns {{ ok: true, start: number, end: number, lateStart: number, onTimeStart: number }
 *   | { ok: false, reason: string }}
 */
export function guideDay(nowMin) {
  const latestStart = nowMin - OLDEST_ASK_MIN - ASK_AFTER_START_MIN;
  const start = Math.min(DAY_START, Math.floor(latestStart / 5) * 5);
  if (start < EARLIEST_START) {
    return {
      ok: false,
      reason: `guide:screenshots needs a working day that started by ${hhmm(EARLIEST_START)} with an ask to leave early 40 minutes ago: run it after ${hhmm(EARLIEST_START + OLDEST_ASK_MIN + ASK_AFTER_START_MIN)} IST.`,
    };
  }
  const end = Math.max(DAY_END, Math.ceil((nowMin + 60) / 30) * 30);
  if (end > LATEST_END) {
    return {
      ok: false,
      reason: `guide:screenshots needs the working day to end an hour after now, by ${hhmm(LATEST_END)} the same IST day: run it before ${hhmm(LATEST_END - 60)} IST.`,
    };
  }
  return { ok: true, start, end, lateStart: start + LATE_MIN, onTimeStart: start - 2 };
}

/** Minutes after midnight as "HH:MM". */
export function hhmm(minutes) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** Now in minutes after midnight IST. */
export function istMinutes(now) {
  const [hours, minutes] = now
    .toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour12: false })
    .split(":")
    .map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}
