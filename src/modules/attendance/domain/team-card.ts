import { dayFigure, type MonthSummary } from "./summary";

/**
 * The Reports landing's Team card (v3.7): the team's IST month so far, from the Month report's own
 * figures (one row per person of `month_summary`, with `month_summary_hours`' counts). Pure.
 */

export type TeamMonth = {
  /** "41½". */
  worked: string;
  working: number;
  workedShare: number;
  /** "2 leave · 1 absent · 3 not decided yet", amber when any is above zero. */
  away: { words: string; attention: boolean };
  /** Late starts in all, then "3 people · most: Asha 4". */
  late: { days: number; second: string };
  /** Overtime notes, then "2 earned comp leave". */
  overtime: { notes: number; second: string };
};

const sum = (people: readonly MonthSummary[], pick: (person: MonthSummary) => number) =>
  people.reduce((total, person) => total + pick(person), 0);

export function teamMonth(people: readonly MonthSummary[]): TeamMonth {
  const working = sum(people, (person) => person.workingDays);
  const worked = sum(people, (person) => person.daysWorked);
  const leave = sum(people, (person) => person.leaveDays);
  const absent = sum(people, (person) => person.absentDays);
  const waiting = sum(people, (person) => person.pendingDays);
  const away = [
    leave > 0 ? `${dayFigure(leave)} leave` : null,
    absent > 0 ? `${dayFigure(absent)} absent` : null,
    waiting > 0 ? `${dayFigure(waiting)} not decided yet` : null,
  ].filter((part): part is string => part !== null);

  const late = people
    .map((person) => ({ name: person.fullName, days: person.hours?.lateDays ?? 0 }))
    .filter((person) => person.days > 0)
    .sort((a, b) => b.days - a.days || a.name.localeCompare(b.name, "en-IN"));
  const lateDays = late.reduce((total, person) => total + person.days, 0);
  const most = late[0];

  const notes = sum(people, (person) => person.overtimeNotes);
  const granted = sum(people, (person) => person.overtimeGranted);

  return {
    worked: dayFigure(worked),
    working,
    workedShare: working > 0 ? Math.min(100, (worked / working) * 100) : 0,
    away: {
      words: away.length > 0 ? away.join(" · ") : "No leave, absence or days to decide",
      attention: away.length > 0,
    },
    late: {
      days: lateDays,
      second: most
        ? `${late.length} ${late.length === 1 ? "person" : "people"} · most: ${firstName(most.name)} ${most.days}`
        : "No late starts",
    },
    overtime: {
      notes,
      second: granted > 0 ? `${granted} earned comp leave` : "No comp leave earned",
    },
  };
}

function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}
