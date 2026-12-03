import { type ISODate, istDayStart } from "@/core/time";

/**
 * The People report's day strips (v3.6 "Reports at a glance" part 2, owner-approved sample 1–2 Dec
 * 2026): one cell per IST day, in one word from `report_people_days`. Pure.
 */

export const DAY_STATUSES = [
  "in",
  "late",
  "half",
  "leave",
  "absent",
  "waiting",
  "off",
  "none",
  "ahead",
] as const;
export type DayStatus = (typeof DAY_STATUSES)[number];

/** The longest period a strip draws (advisor 3 Dec): Week and Month always, Custom up to this. */
export const STRIP_MAX_DAYS = 31;

export function isDayStatus(value: unknown): value is DayStatus {
  return typeof value === "string" && (DAY_STATUSES as readonly string[]).includes(value);
}

/** Whether a period's strip is drawn: at most `STRIP_MAX_DAYS` days, both ends counted. */
export function showsStrip(period: { from: string; to: string }): boolean {
  const span =
    istDayStart(period.to as ISODate).getTime() - istDayStart(period.from as ISODate).getTime();
  const days = Math.round(span / 86_400_000) + 1;
  return days <= STRIP_MAX_DAYS;
}

export type PersonDays = { memberId: string; days: { date: string; status: DayStatus }[] };

/** The read's rows as one strip per person, days in order; an unknown word reads "none". */
export function stripsOf(
  rows: readonly { memberId: string; date: string; status: string }[],
): PersonDays[] {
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

/**
 * The row's end, as the sample: the days that need a word ("3 late · 1 absent · 1 waiting"), then
 * the tasks ("7 tasks · 6 on time"). Each only above zero; "No tasks" when none were completed.
 */
export function stripWords(
  days: readonly { status: DayStatus }[],
  tasks: { completed: number; onTime: number } | null,
): string {
  const count = (status: DayStatus) => days.filter((day) => day.status === status).length;
  const attendance = [
    count("late") > 0 ? `${count("late")} late` : null,
    count("absent") > 0 ? `${count("absent")} absent` : null,
    count("leave") > 0 ? `${count("leave")} on leave` : null,
    count("waiting") > 0 ? `${count("waiting")} waiting` : null,
  ].filter((part): part is string => part !== null);
  const work =
    tasks && tasks.completed > 0
      ? `${tasks.completed} ${tasks.completed === 1 ? "task" : "tasks"} · ${tasks.onTime} on time`
      : "No tasks";
  return [...attendance, work].join(" · ");
}
