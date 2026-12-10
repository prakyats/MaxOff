import { dayFigure, type MonthSummary, workingSoFar } from "./summary";

/**
 * The Reports landing's Team card (v3.7): the team's IST month so far, from the Month report's own
 * figures (one row per person of `month_summary`, with `month_summary_hours`' counts). Pure.
 */

export type TeamMonth = {
  /** "131½": days worked so far, every person's (Σ month_summary_v2 rows). */
  worked: string;
  /** The working days so far, every person's ("of 144"): today counted. */
  working: number;
  workedShare: number;
  /**
   * "8 leave · 2 absent · 2½ not decided yet", each part with its colour; a part at zero stays in
   * its place ("0 absent", quiet: locked drawing, owner 8 Dec 2026).
   */
  away: { key: "leave" | "absent" | "waiting"; words: string; zero: boolean }[];
  /** Late starts in all, then "most: Asha Rao 4" (a full name: first names repeat). */
  late: { days: number; second: string | null };
  /** Overtime notes, then "3 earned comp leave". */
  overtime: { notes: number; second: string | null };
};

const sum = (people: readonly MonthSummary[], pick: (person: MonthSummary) => number) =>
  people.reduce((total, person) => total + pick(person), 0);

/**
 * The card's figures, every one the sum of the Month report's rows (`month_summary_v2`, with
 * `month_summary_hours`), so the landing's total is the sum of the page it opens. "Of 144" is each
 * person's working days so far (`workingSoFar`: their month's less the working days still ahead).
 */
export function teamMonth(
  people: readonly MonthSummary[],
  calendar: { working: number; soFarDays: number },
): TeamMonth {
  const working = sum(people, (person) => workingSoFar(person.workingDays, calendar));
  const worked = sum(people, (person) => person.daysWorked);
  const leave = sum(people, (person) => person.leaveDays);
  const absent = sum(people, (person) => person.absentDays);
  const waiting = sum(people, (person) => person.pendingDays);
  const away: TeamMonth["away"] = [
    { key: "leave", words: `${dayFigure(leave)} leave`, zero: leave === 0 },
    { key: "absent", words: `${dayFigure(absent)} absent`, zero: absent === 0 },
    { key: "waiting", words: `${dayFigure(waiting)} not decided yet`, zero: waiting === 0 },
  ];

  const late = people
    .map((person) => ({ name: person.fullName, days: person.hours?.lateDays ?? 0 }))
    .filter((person) => person.days > 0)
    .sort((a, b) => b.days - a.days || a.name.localeCompare(b.name, "en-IN"));
  const lateDays = late.reduce((total, person) => total + person.days, 0);
  const most = late[0];

  const notes = sum(people, (person) => person.overtimeNotes);
  const earned = sum(people, (person) => person.creditsGranted);

  return {
    worked: dayFigure(worked),
    working,
    workedShare: working > 0 ? Math.min(100, (worked / working) * 100) : 0,
    away,
    late: { days: lateDays, second: most ? `most: ${most.name} ${most.days}` : null },
    overtime: { notes, second: earned > 0 ? `${dayFigure(earned)} earned comp leave` : null },
  };
}
