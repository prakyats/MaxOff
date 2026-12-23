import { addISTDays, type ISODate } from "@/core/time";

/**
 * The day strips (v3.6 "Reports at a glance" part 2; the locked Reports design, 3 Dec 2026, put them
 * on Month, each person's row): one cell per IST day, in one word from `report_people_days`. Pure.
 */

export const DAY_STATUSES = [
  "in",
  "late",
  "half",
  "leave",
  "absent",
  "waiting",
  // A waiting day whose choice is a half day (advisor 3 Dec 2026: "Half not decided").
  "waiting_half",
  "off",
  "none",
  "ahead",
] as const;
export type DayStatus = (typeof DAY_STATUSES)[number];

export function isDayStatus(value: unknown): value is DayStatus {
  return typeof value === "string" && (DAY_STATUSES as readonly string[]).includes(value);
}

export type PersonDays = { memberId: string; days: { date: string; status: DayStatus }[] };

/** One person's IST day, in the read's own word. */
export type PersonDay = { memberId: string; date: string; status: string };

/** Each person's day words from `first` on, spread into a row a day (the read's and a closed month's). */
export function daysFrom(
  first: ISODate,
  people: readonly { memberId: string; statuses: readonly string[] }[],
): PersonDay[] {
  return people.flatMap(({ memberId, statuses }) =>
    statuses.map((status, index) => ({ memberId, date: addISTDays(first, index), status })),
  );
}

/** The read's rows as one strip per person, days in order; an unknown word reads "none". */
export function stripsOf(rows: readonly PersonDay[]): PersonDays[] {
  const byPerson = new Map<string, { date: string; status: DayStatus }[]>();
  for (const row of rows) {
    const days = byPerson.get(row.memberId) ?? [];
    days.push({ date: row.date, status: isDayStatus(row.status) ? row.status : "none" });
    byPerson.set(row.memberId, days);
  }
  return [...byPerson].map(([memberId, days]) => ({
    memberId,
    days: days.sort((a, b) => a.date.localeCompare(b.date)),
  }));
}

/** "1", "1½", "½": a waiting half day is half a day. */
function halves(count: number): string {
  const whole = Math.floor(count);
  if (count === whole) return String(whole);
  return whole === 0 ? "½" : `${whole}½`;
}

/** The days that need a word ("3 late · 1 absent · 1½ waiting"), each only above zero. */
export function dayWords(days: readonly { status: DayStatus }[]): string[] {
  const count = (status: DayStatus) => days.filter((day) => day.status === status).length;
  const waiting = count("waiting") + count("waiting_half") / 2;
  return [
    count("late") > 0 ? `${count("late")} late` : null,
    count("absent") > 0 ? `${count("absent")} absent` : null,
    count("leave") > 0 ? `${count("leave")} on leave` : null,
    waiting > 0 ? `${halves(waiting)} waiting` : null,
  ].filter((part): part is string => part !== null);
}

/** A strip's spoken label on Month: its name, then the days that need a word, or that none do. */
export function stripLabel(name: string, days: readonly { status: DayStatus }[]): string {
  const words = dayWords(days);
  return `${name}: ${words.length > 0 ? words.join(" · ") : "no late, absent, leave or waiting days"}`;
}

/**
 * The month's calendar from the strips (locked Reports design, corrected 3 Dec 2026: "Working day
 * 16 of 27 · 15 gone, 12 left including today", "1–18 Dec · 16 working days"): a date is a day
 * off when any strip says so (days off and holidays are the same for everyone; a person who came
 * in on one still shows it worked), `working` the month's other days, `gone` those before today,
 * `soFarDays` those up to and including today.
 */
export function stripTally(
  strips: readonly PersonDays[],
  today: string,
): { working: number; gone: number; soFarDays: number; todayWorking: boolean } {
  const off = new Set(
    strips.flatMap((strip) => strip.days.filter((day) => day.status === "off").map((d) => d.date)),
  );
  const dates = (strips[0]?.days ?? []).map((day) => day.date).filter((date) => !off.has(date));
  return {
    working: dates.length,
    gone: dates.filter((date) => date < today).length,
    soFarDays: dates.filter((date) => date <= today).length,
    todayWorking: dates.includes(today),
  };
}

/** A calendar cell's word for each state (v3.12, the person's month). */
const CALENDAR_WORDS: Record<DayStatus, string> = {
  in: "In",
  late: "Late",
  half: "Half day",
  leave: "Leave",
  absent: "Absent",
  waiting: "Not decided",
  waiting_half: "Not decided",
  off: "Off",
  none: "",
  ahead: "",
};

/**
 * v3.12 the person's month calendar (the locked Reports design): their strip's days, each with its
 * word; a late start says its clock time instead ("10:42 am", from `startTimes` by date).
 */
export function calendarDays(
  days: readonly { date: string; status: DayStatus }[],
  startTimes: ReadonlyMap<string, string>,
): { date: string; status: DayStatus; word: string }[] {
  return days.map((day) => ({
    ...day,
    word:
      day.status === "late"
        ? (startTimes.get(day.date) ?? CALENDAR_WORDS.late)
        : CALENDAR_WORDS[day.status],
  }));
}
