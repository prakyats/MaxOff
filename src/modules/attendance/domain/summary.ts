import type { MonthHours } from "./hours";

/**
 * The month summary (PRODUCT §4.18, WORKFLOWS §2b, task 3b.4): one person's IST month as the
 * Owner reads it. The figures come from `month_summary()` (DATA-MODEL §7b), which is the rule;
 * this only names and orders the lines. No salary anywhere: the Owner works out pay.
 */
export type MonthSummary = {
  /** v1.9 W4: the month counts (`month_summary_hours()`), or null where none came back. */
  hours: MonthHours | null;
  memberId: string;
  fullName: string;
  role: "owner" | "admin" | "staff";
  workingDays: number;
  daysWorked: number;
  presentDays: number;
  leaveDays: number;
  halfDays: number;
  absentDays: number;
  compLeaveDays: number;
  additionalLeave: number;
  daysOffWorked: number;
  pendingDays: number;
  overtimeNotes: number;
  overtimeGranted: number;
  creditsGranted: number;
  creditsUsed: number;
  creditsExpired: number;
};

/** "4", "2½", "½", "0": halves are the only fractions a day count has. */
export function dayFigure(days: number): string {
  const whole = Math.floor(days);
  const half = Math.round((days - whole) * 2) === 1;
  if (!half) return String(whole);
  return whole === 0 ? "½" : `${whole}½`;
}

export type SummaryLine = {
  key: string;
  label: string;
  value: string;
  /** Extra words under the value, e.g. "3 present · 2 half days". */
  detail?: string;
  /** The line the Owner reads first (additional leave: the one that can reduce pay). */
  emphasis?: boolean;
};

/**
 * The half days that were half worked, from the server's own figures: days worked beyond the
 * present days, in halves (a half day, or a ½ comp day, worked its other half). Not `halfDays`:
 * since v2.0.1 a split day (½ comp + ½ leave, nothing worked) is one of the month's half days, and
 * a ½ comp day never was, so "Days worked"'s detail would name halves nobody worked.
 */
export function workedHalfDays(summary: Pick<MonthSummary, "daysWorked" | "presentDays">): number {
  return Math.max(0, Math.round((summary.daysWorked - summary.presentDays) * 2));
}

/** The lines of PRODUCT §4.18's table, in its order. */
export function summaryLines(summary: MonthSummary): SummaryLine[] {
  const workedHalves = workedHalfDays(summary);
  const lines: SummaryLine[] = [
    { key: "working", label: "Working days", value: dayFigure(summary.workingDays) },
    {
      key: "worked",
      label: "Days worked",
      value: dayFigure(summary.daysWorked),
      detail: `${summary.presentDays} present · ${workedHalves} half ${workedHalves === 1 ? "day" : "days"}`,
    },
    // W6 (v1.8 V4): three labelled rows, never "0 · 0 · 10" to decode.
    { key: "leave", label: "Leave", value: dayFigure(summary.leaveDays) },
    { key: "half", label: "Half days", value: String(summary.halfDays) },
    { key: "absent", label: "Absent", value: dayFigure(summary.absentDays) },
    { key: "comp", label: "Comp leave used", value: dayFigure(summary.compLeaveDays) },
    {
      key: "additional",
      label: "Additional leave",
      value: dayFigure(summary.additionalLeave),
      detail: "Leave + ½ × half days + absent. Comp leave never counts.",
      emphasis: true,
    },
    { key: "off", label: "Days off worked", value: dayFigure(summary.daysOffWorked) },
    {
      key: "overtime",
      label: "Overtime notes",
      value: String(summary.overtimeNotes),
      detail: `${summary.overtimeGranted} earned comp leave`,
    },
    {
      key: "credits",
      label: "Comp leave credits",
      // W6: each figure with its word.
      value: dayFigure(summary.creditsGranted),
      detail: `${dayFigure(summary.creditsGranted)} granted · ${dayFigure(summary.creditsUsed)} used · ${dayFigure(summary.creditsExpired)} expired`,
    },
  ];
  return lines;
}

/** "3 days waiting for your review", or null when nothing waits. */
export function pendingText(pendingDays: number): string | null {
  if (pendingDays === 0) return null;
  return `${pendingDays} ${pendingDays === 1 ? "day" : "days"} waiting for your review`;
}

/**
 * The team's month so far (v3.6; the locked Reports design, 3 Dec 2026): the working days so far
 * (every person's, from the day strips) split into worked, leave, absent and not decided, as shares
 * (0–100) of that whole, and the share worked for the ring. Days worked on days off can lift the sum
 * past the whole: the parts are then scaled back to it.
 */
export type TeamSoFarPart = "worked" | "leave" | "absent" | "waiting";

export function teamSoFar(
  team: Pick<MonthSummary, "daysWorked" | "leaveDays" | "absentDays" | "pendingDays">,
  soFar: number,
): { percent: number; parts: { part: TeamSoFarPart; share: number }[] } {
  if (soFar <= 0) return { percent: 0, parts: [] };
  const share = (days: number) => (Math.max(0, days) / soFar) * 100;
  const parts = [
    { part: "worked" as const, share: share(team.daysWorked) },
    { part: "leave" as const, share: share(team.leaveDays) },
    { part: "absent" as const, share: share(team.absentDays) },
    { part: "waiting" as const, share: share(team.pendingDays) },
  ];
  const total = parts.reduce((sum, part) => sum + part.share, 0);
  const scaled =
    total > 100 ? parts.map((part) => ({ ...part, share: (part.share / total) * 100 })) : parts;
  return {
    percent: Math.min(100, Math.round(share(team.daysWorked))),
    parts: scaled.filter((part) => part.share > 0),
  };
}

/**
 * A person's working days so far this month (the Month report's "of 16"): `month_summary` counts
 * the whole month from their joining day, so the working days still ahead come off it.
 */
export function workingSoFar(
  workingDays: number,
  calendar: { working: number; soFarDays: number },
): number {
  return Math.max(0, workingDays - (calendar.working - calendar.soFarDays));
}

/** The calendar the Month report shows (from the day strips; `stripTally`). */
export type MonthCalendar = {
  working: number;
  gone: number;
  soFarDays: number;
  todayWorking: boolean;
  /** The month shown is this IST month. */
  current: boolean;
};

/**
 * The team card's line under its title (locked Reports design, corrected 3 Dec 2026): this month
 * "Working day 16 of 27 · 15 gone, 12 left including today · 9 people"; on a day off "15 gone, 12
 * left"; an earlier month "21 working days".
 */
export function teamMonthWords(calendar: MonthCalendar, people: number): string {
  // No-break spaces: "· 9 people" never splits across lines; a line may break only before the "·"
  // (owner's phone walk, 10 Dec 2026).
  const who = `·\u00a0${people}\u00a0${people === 1 ? "person" : "people"}`;
  if (!calendar.current) return `${calendar.working} working days ${who}`;
  const left = calendar.working - calendar.gone;
  return calendar.todayWorking
    ? `Working day ${calendar.gone + 1} of ${calendar.working} · ${calendar.gone} gone, ${left} left including today ${who}`
    : `${calendar.gone} gone, ${left} left ${who}`;
}

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/**
 * The By person header's days (corrected 3 Dec 2026): "1–18 Dec · 16 working days" this month (to
 * today), "1–30 Nov · 21 working days" an earlier one. Dates are IST "YYYY-MM-DD".
 */
export function monthDaysWords(first: string, last: string, workingDays: number): string {
  const month = SHORT_MONTHS[Number(first.slice(5, 7)) - 1] ?? "";
  const day = (date: string) => Number(date.slice(8, 10));
  return `${day(first)}–${day(last)} ${month} · ${workingDays} working ${workingDays === 1 ? "day" : "days"}`;
}

/**
 * What a row says that its strip cannot (owner, 3 Dec 2026): left early and not answered
 * (amber), overtime notes and the comp leave they earned. Empty when there is none.
 */
export function monthAlso(
  summary: Pick<MonthSummary, "hours" | "overtimeNotes" | "creditsGranted">,
): { key: string; words: string; tone?: "attention" }[] {
  const also: { key: string; words: string; tone?: "attention" }[] = [];
  const unanswered = summary.hours?.leftUnanswered ?? 0;
  if (unanswered > 0) {
    also.push({
      key: "unanswered",
      words: `${unanswered} left early, not answered`,
      tone: "attention",
    });
  }
  if (summary.overtimeNotes > 0) {
    also.push({ key: "overtime", words: `${summary.overtimeNotes} overtime` });
  }
  if (summary.creditsGranted > 0) {
    also.push({ key: "comp", words: `${dayFigure(summary.creditsGranted)} comp leave` });
  }
  return also;
}

/** The team's month: every person's figures added up (the Month report's ring). */
type TeamFigures = Pick<
  MonthSummary,
  "workingDays" | "daysWorked" | "leaveDays" | "absentDays" | "pendingDays" | "halfDays"
>;

export function sumMonth(people: readonly TeamFigures[]): TeamFigures {
  const add = (pick: (p: (typeof people)[number]) => number) =>
    people.reduce((sum, person) => sum + pick(person), 0);
  return {
    workingDays: add((p) => p.workingDays),
    daysWorked: add((p) => p.daysWorked),
    leaveDays: add((p) => p.leaveDays),
    absentDays: add((p) => p.absentDays),
    pendingDays: add((p) => p.pendingDays),
    halfDays: add((p) => p.halfDays),
  };
}

/**
 * The Team card's four boxes and its footer (v3.12; the locked Reports design, Month): late starts
 * and how many people, left early not answered, overtime notes, comp leave earned and used, and the
 * days still waiting for the Owner's review with who they belong to (most first, then by name).
 * Every figure is the sum of the rows below it (each person's `month_summary` + hours).
 */
export type TeamFacts = {
  lateStarts: number;
  latePeople: number;
  leftUnanswered: number;
  overtimeNotes: number;
  compEarned: number;
  compUsed: number;
  waiting: number;
  waitingPeople: { memberId: string; fullName: string; days: number }[];
};

export function teamFacts(
  people: readonly Pick<
    MonthSummary,
    | "memberId"
    | "fullName"
    | "hours"
    | "overtimeNotes"
    | "creditsGranted"
    | "creditsUsed"
    | "pendingDays"
  >[],
): TeamFacts {
  const add = (pick: (p: (typeof people)[number]) => number) =>
    people.reduce((sum, person) => sum + pick(person), 0);
  return {
    lateStarts: add((p) => p.hours?.lateDays ?? 0),
    latePeople: people.filter((p) => (p.hours?.lateDays ?? 0) > 0).length,
    leftUnanswered: add((p) => p.hours?.leftUnanswered ?? 0),
    overtimeNotes: add((p) => p.overtimeNotes),
    compEarned: add((p) => p.creditsGranted),
    compUsed: add((p) => p.creditsUsed),
    waiting: add((p) => p.pendingDays),
    waitingPeople: people
      .filter((p) => p.pendingDays > 0)
      .map((p) => ({ memberId: p.memberId, fullName: p.fullName, days: p.pendingDays }))
      .sort((a, b) => b.days - a.days || a.fullName.localeCompare(b.fullName)),
  };
}

/** "2½ days waiting for your review", or the quiet line when none wait. */
export function waitingWords(days: number): string {
  if (days <= 0) return "Nothing waiting for your review";
  return `${dayFigure(days)} ${days <= 1 ? "day" : "days"} waiting for your review`;
}

/** A closed month's days that were still undecided when it was saved: "2½ days not decided at close". */
export function undecidedAtCloseWords(days: number): string {
  return `${dayFigure(days)} ${days <= 1 ? "day" : "days"} not decided at close`;
}

/**
 * v3.12 the person's month (the locked Reports design): additional leave shown with its sum,
 * "1 leave + 1 absent" (leave + ½ × half days + absent, only the parts above zero), or null when
 * there is none.
 */
export function additionalLeaveWords(
  summary: Pick<MonthSummary, "leaveDays" | "halfDays" | "absentDays">,
): string | null {
  const parts = [
    summary.leaveDays > 0 ? `${dayFigure(summary.leaveDays)} leave` : null,
    summary.halfDays > 0
      ? `½ × ${summary.halfDays} ${summary.halfDays === 1 ? "half day" : "half days"}`
      : null,
    summary.absentDays > 0 ? `${dayFigure(summary.absentDays)} absent` : null,
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(" + ") : null;
}
