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
  "off",
  "none",
  "ahead",
] as const;
export type DayStatus = (typeof DAY_STATUSES)[number];

export function isDayStatus(value: unknown): value is DayStatus {
  return typeof value === "string" && (DAY_STATUSES as readonly string[]).includes(value);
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

/** The days that need a word ("3 late · 1 absent · 1 waiting"), each only above zero. */
export function dayWords(days: readonly { status: DayStatus }[]): string[] {
  const count = (status: DayStatus) => days.filter((day) => day.status === status).length;
  return [
    count("late") > 0 ? `${count("late")} late` : null,
    count("absent") > 0 ? `${count("absent")} absent` : null,
    count("leave") > 0 ? `${count("leave")} on leave` : null,
    count("waiting") > 0 ? `${count("waiting")} waiting` : null,
  ].filter((part): part is string => part !== null);
}

/** A strip's spoken label on Month: its name, then the days that need a word, or that none do. */
export function stripLabel(name: string, days: readonly { status: DayStatus }[]): string {
  const words = dayWords(days);
  return `${name}: ${words.length > 0 ? words.join(" · ") : "no late, absent, leave or waiting days"}`;
}

/**
 * The month's working days from the strips (locked Reports design, 3 Dec 2026: "16 of 27 working
 * days gone"): `working` the month's working days (every day but a day off), `gone` those up to
 * today, from the calendar (the first strip: days off and holidays are the same for everyone), and
 * each person's working days so far, the ring's and the row's "of 16".
 */
export function stripTally(strips: readonly PersonDays[]): {
  working: number;
  gone: number;
  soFar: ReadonlyMap<string, number>;
  soFarTotal: number;
} {
  const first = strips[0]?.days ?? [];
  const soFar = new Map(
    strips.map((strip) => [
      strip.memberId,
      strip.days.filter((day) => day.status !== "off" && day.status !== "ahead").length,
    ]),
  );
  return {
    working: first.filter((day) => day.status !== "off").length,
    gone: first.filter((day) => day.status !== "off" && day.status !== "ahead").length,
    soFar,
    soFarTotal: [...soFar.values()].reduce((total, days) => total + days, 0),
  };
}
