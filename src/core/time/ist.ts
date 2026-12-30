import { isValid, parseISO } from "date-fns";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

import { type Clock, systemClock } from "./clock";

/**
 * IST helpers (ADR-0008). This file is the only place in `src/` that formats or
 * computes business dates. "Now" comes from `clock.ts` (re-exported here), the only place
 * allowed to call `new Date()` (the lint rule `no-restricted-syntax` enforces that outside
 * `core/time`).
 *
 * Mirrors the SQL helpers `app.today_ist()` / `app.to_ist_date()`.
 */

export const IST_TIMEZONE = "Asia/Kolkata";

/** A calendar date as `YYYY-MM-DD` (what Postgres `date` columns serialize to). */
export type ISODate = string;

/** Anything that names an instant: a Date, epoch milliseconds or an ISO 8601 string WITH a time. */
export type Instant = Date | number | string;

export { systemClock, type Clock } from "./clock";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Calendar-only arithmetic happens at UTC midnight, where no DST can shift a day. */
function calendarDate(date: ISODate): Date {
  return new Date(`${date}T00:00:00Z`);
}

function toDate(instant: Instant): Date {
  if (typeof instant === "string" && ISO_DATE.test(instant)) {
    // A bare date (what a Postgres `date` column serialises to) has no instant: parsing
    // it would pick the host's midnight, which differs per machine. Callers keep it as ISODate.
    throw new RangeError(
      `"${instant}" is a date, not an instant; pass a time or use it as ISODate`,
    );
  }
  const date = typeof instant === "string" ? parseISO(instant) : new Date(instant);
  if (!isValid(date)) {
    throw new RangeError(`Invalid instant: ${String(instant)}`);
  }
  return date;
}

/** The IST business date of an instant. `18:30:00Z` is already the next day. */
export function toISTDate(instant: Instant): ISODate {
  return formatInTimeZone(toDate(instant), IST_TIMEZONE, "yyyy-MM-dd");
}

/** Today's IST business date. Pass a clock in tests. */
export function todayIST(clock: Clock = systemClock): ISODate {
  return toISTDate(clock());
}

/** True for a well-formed, real calendar date such as `2026-09-21`. */
export function isISODate(value: unknown): value is ISODate {
  if (typeof value !== "string" || !ISO_DATE.test(value)) return false;
  const parsed = calendarDate(value);
  return isValid(parsed) && parsed.toISOString().slice(0, 10) === value;
}

function assertISODate(date: ISODate): void {
  if (!isISODate(date)) throw new RangeError(`Invalid ISO date: ${date}`);
}

/** The instant at which an IST business date starts (00:00 IST = 18:30 UTC the day before). */
export function istDayStart(date: ISODate): Date {
  assertISODate(date);
  return fromZonedTime(`${date}T00:00:00`, IST_TIMEZONE);
}

/**
 * The half-open range `[start, end)` covering an IST business date, as UTC instants.
 * Use it for "rows created today IST" queries: `created_at >= start and created_at < end`.
 */
export function istDayRange(date: ISODate): { start: Date; end: Date } {
  const start = istDayStart(date);
  return { start, end: new Date(start.getTime() + DAY_MS) };
}

/** Adds (or subtracts) whole days to an ISO date without any timezone drift. */
export function addISTDays(date: ISODate, days: number): ISODate {
  assertISODate(date);
  return new Date(calendarDate(date).getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

/** The last day of a date's month: "2028-02-10" → "2028-02-29" (`app.ist_month_end`). */
export function istMonthEnd(date: ISODate): ISODate {
  const nextMonth = addISTDays(`${date.slice(0, 7)}-28`, 4);
  return addISTDays(`${nextMonth.slice(0, 7)}-01`, -1);
}

/** A wall-clock time in IST, `HH:mm` on the 24-hour clock (what `<input type="time">` gives). */
export type ISTTime = string;

const IST_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** True for a well-formed `HH:mm` wall-clock time such as `18:00`. */
export function isISTTime(value: unknown): value is ISTTime {
  return typeof value === "string" && IST_TIME.test(value);
}

/**
 * The instant at which an IST date reaches a wall-clock time, as an ISO 8601 string in UTC:
 * `istInstant("2026-10-01", "18:00")` is `2026-10-01T12:30:00.000Z`. How a form's date and time
 * fields become a `timestamptz` (a task's deadline and event times, 4.3).
 */
export function istInstant(date: ISODate, time: ISTTime): string {
  assertISODate(date);
  if (!isISTTime(time)) throw new RangeError(`Invalid IST time: ${time}`);
  return fromZonedTime(`${date}T${time}:00`, IST_TIMEZONE).toISOString();
}

/** The IST wall-clock time of an instant, `HH:mm`: the other half of `istInstant`. */
export function toISTTime(instant: Instant): ISTTime {
  return formatInTimeZone(toDate(instant), IST_TIMEZONE, "HH:mm");
}

/**
 * The one way MaxOff shows a time of day (B1, UX review 2026-10-21; compact since the owner's 20 Dec
 * 2026 "shorter times everywhere"): `6 pm`, `9:51 am`, lower-case, on the 12-hour clock, the
 * minutes only when not :00. Every screen, notification body and email goes through `formatTime`,
 * `formatWallTime`, `formatDateTime` or `timeRange`; date patterns passed to `formatIST` carry no
 * time tokens (a unit test scans `src/` for them). Only the master export keeps the full
 * `6:00 pm` (`formatTimeFull`), and time inputs keep their native `HH:mm` (`toISTTime`).
 */
const TIME_PATTERN = "h:mm aaa";

/** `6`, `9:51`: an hour and its minutes, the minutes only when not :00. */
function compactClock(hours: number, minutes: string): string {
  return minutes === "00" ? String(hours) : `${hours}:${minutes}`;
}

/** Formats an instant in IST with a date-fns pattern. Default: `21 Sep 2026, 6:05 pm`. */
export function formatIST(instant: Instant, pattern?: string): string {
  if (pattern === undefined) return `${formatIST(instant, "d MMM yyyy")}, ${formatTime(instant)}`;
  return formatInTimeZone(toDate(instant), IST_TIMEZONE, pattern);
}

/** An instant's IST date and 24-hour time for a file name: `2026-12-18-1600` (the master export). */
export function formatFileStamp(instant: Instant): string {
  return formatIST(instant, "yyyy-MM-dd-HHmm");
}

/** The IST time of day of an instant: `6 pm`, `9:51 am`, `12 pm`. */
export function formatTime(instant: Instant): string {
  const [hours = "", minutes = "00", meridiem = ""] = formatIST(instant, "h mm aaa").split(" ");
  return `${compactClock(Number(hours), minutes)} ${meridiem}`;
}

/** The full `6:00 pm`, for the master export only (machine-friendly; owner 20 Dec 2026). */
export function formatTimeFull(instant: Instant): string {
  return formatIST(instant, TIME_PATTERN);
}

/**
 * A day in a short list (the Owner's Today, 22 Dec 2026): `Mon 21`, and `Mon 30 Nov` when it is not in
 * `today`'s month.
 */
export function formatShortDay(date: ISODate, today: ISODate): string {
  const sameMonth = date.slice(0, 7) === today.slice(0, 7);
  return formatIST(istDayStart(date), sameMonth ? "EEE d" : "EEE d MMM");
}

/**
 * Whether a date is a year or more from today, before or after: its day and month alone would then read as
 * the nearer one ("Wed 23 Dec" for last year's), so a list says its year.
 */
export function isYearAway(date: ISODate, today: ISODate): boolean {
  const sameDay = (years: number) => `${Number(today.slice(0, 4)) + years}${today.slice(4)}`;
  return date <= sameDay(-1) || date >= sameDay(1);
}

/** A date in a list that runs over months: `Mon 14 Dec`, `Mon 3 Nov 2025` once it is a year away. */
export function formatListDay(date: ISODate, today: ISODate): string {
  return formatIST(istDayStart(date), isYearAway(date, today) ? "EEE d MMM yyyy" : "EEE d MMM");
}

/** An instant's IST date and time: `19 Oct, 6 pm` (the date part is any date-only pattern). */
export function formatDateTime(instant: Instant, datePattern = "d MMM"): string {
  return `${formatIST(instant, datePattern)}, ${formatTime(instant)}`;
}

/** `19 Oct, 6:00 pm`: `formatDateTime` with the full time, for the master export only. */
export function formatDateTimeFull(instant: Instant, datePattern = "d MMM"): string {
  return `${formatIST(instant, datePattern)}, ${formatTimeFull(instant)}`;
}

/**
 * A wall-clock time stored as text (`HH:mm` or Postgres `time`'s `HH:mm:ss`), such as a settings
 * cutoff `05:00`, shown the same way: `5 am`, `9:30 am`.
 */
export function formatWallTime(time: string): string {
  const match = /^([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/.exec(time);
  if (!match) throw new RangeError(`Invalid wall-clock time: ${time}`);
  const hours = Number(match[1]);
  const twelve = hours % 12 === 0 ? 12 : hours % 12;
  return `${compactClock(twelve, match[2] ?? "00")} ${hours < 12 ? "am" : "pm"}`;
}

/**
 * An hour of the day as the hour rail says it, the 12-hour variant with no minutes: `12 am`,
 * `10 am`, `12 pm`, `1 pm` (the Day and Week timelines; the owner, 22 Oct). `hour` is 0–23.
 */
export function formatHour(hour: number): string {
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    throw new RangeError(`Invalid hour: ${hour}`);
  }
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelve} ${hour < 12 ? "am" : "pm"}`;
}
