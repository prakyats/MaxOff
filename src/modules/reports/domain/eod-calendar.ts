import { z } from "zod";

import {
  addISTDays,
  formatIST,
  type ISODate,
  istDayStart,
  istWeekday,
  isWorkingDay,
  type WorkingDayRules,
} from "@/core/time";

/**
 * v3.13 "End of day" (locked design, owner 3 Dec 2026, page 9): the month calendar that replaces the
 * 31-row list, and the pace card above it. Each saved day carries the three figures of its strip
 * (deliverables done, tasks completed, overdue at close) as three small bars on one scale; the pace
 * card reads the deliverables done a day over the last 14 closed working days against what is
 * needed to finish the month (not done ÷ working days left, IST, today not counted). Pure (ADR-0011).
 */

const count = z.number().int().min(0);

/** The two keys of a saved report the calendar reads (`data->strip`, `data->day_off`). */
export const eodDayFactsSchema = z.object({
  strip: z
    .object({ deliverables_done: count, tasks_completed: count, overdue_now: count })
    .nullish(),
  day_off: z.object({ holiday: z.string().nullish(), weekly_off: z.boolean().nullish() }).nullish(),
});

/** A saved day as the calendar needs it. */
export type EodSavedDay = {
  date: ISODate;
  /** When the job saved it (the Yesterday row's "Saved 18 Dec, 5:00 am"). */
  generatedAt: string;
  /** Null for a day saved before v3.1 (its report has no strip). */
  bars: EodBars | null;
  /** The saved report's own word on the day: a weekly off day or a holiday. */
  off: boolean;
};

export type EodBars = { done: number; tasks: number; overdue: number };

/** One saved row of the range read, checked; a report without the keys reads as no strip, a working day. */
export function eodSavedDay(row: {
  date: ISODate;
  generatedAt: string;
  strip: unknown;
  dayOff: unknown;
}): EodSavedDay {
  const parsed = eodDayFactsSchema.safeParse({ strip: row.strip, day_off: row.dayOff });
  const facts = parsed.success ? parsed.data : { strip: null, day_off: null };
  return {
    date: row.date,
    generatedAt: row.generatedAt,
    bars: facts.strip
      ? {
          done: facts.strip.deliverables_done,
          tasks: facts.strip.tasks_completed,
          overdue: facts.strip.overdue_now,
        }
      : null,
    off: Boolean(facts.day_off?.weekly_off) || Boolean(facts.day_off?.holiday),
  };
}

// The calendar ------------------------------------------------------------------------------------

/**
 * v3.15 E2 (owner, 10 Dec 2026): two scales, never capped. Done and completed share the month's
 * busiest day ("work"); overdue has its own, the month's highest overdue, so a month of 20+ overdue
 * no longer fills every cell and hides the done bars' differences.
 */
export type EodScales = { work: number; overdue: number };

export function eodScales(cells: readonly Pick<EodCalendarCell, "bars">[]): EodScales {
  let work = 1;
  let overdue = 1;
  for (const cell of cells) {
    if (!cell.bars) continue;
    work = Math.max(work, cell.bars.done, cell.bars.tasks);
    overdue = Math.max(overdue, cell.bars.overdue);
  }
  return { work, overdue };
}

/** A bar's height as a share of the cell's bar box, 0–100, on its scale (its month's highest). */
export function eodBarHeight(value: number, full: number): number {
  const top = Math.max(1, full);
  return Math.round((Math.min(Math.max(value, 0), top) / top) * 100);
}

export type EodCalendarCell = {
  date: ISODate;
  day: number;
  /** future: not yet, no link; today: live; saved: has a report; missing: past, nothing saved. */
  state: "future" | "today" | "saved" | "missing";
  off: boolean;
  bars: EodBars | null;
  /** The cell's spoken name, the figures included. */
  label: string;
};

/**
 * The month's cells, Monday first: `blanks` empty places before the 1st, then a cell a day. A
 * saved day says itself whether it was off; a day without a report asks the working-day rules.
 */
export function eodCalendar(input: {
  from: ISODate;
  to: ISODate;
  today: ISODate;
  saved: readonly EodSavedDay[];
  rules: WorkingDayRules;
}): { blanks: number; cells: EodCalendarCell[] } {
  const byDate = new Map(input.saved.map((day) => [day.date, day]));
  const cells: EodCalendarCell[] = [];
  for (let date = input.from; date <= input.to; date = addISTDays(date, 1)) {
    const saved = byDate.get(date);
    const state: EodCalendarCell["state"] =
      date > input.today ? "future" : date === input.today ? "today" : saved ? "saved" : "missing";
    const off = saved ? saved.off : !isWorkingDay(date, input.rules);
    const bars = state === "saved" && !off ? (saved?.bars ?? null) : null;
    cells.push({
      date,
      day: Number(date.slice(8, 10)),
      state,
      off,
      bars,
      label: cellLabel(date, state, off, bars),
    });
  }
  return { blanks: (istWeekday(input.from) + 6) % 7, cells };
}

export function cellLabel(
  date: ISODate,
  state: EodCalendarCell["state"],
  off: boolean,
  bars: EodBars | null,
): string {
  const day = formatIST(istDayStart(date), "EEE d MMM");
  if (state === "today") return `${day}: today, live`;
  if (state === "future") return `${day}: not yet`;
  if (off) return `${day}: day off`;
  if (state === "missing") return `${day}: not saved`;
  if (!bars) return `${day}: saved`;
  // One or many in the words a screen reader says ("1 deliverable done", owner's walk C4).
  const deliverables = bars.done === 1 ? "deliverable" : "deliverables";
  const tasks = bars.tasks === 1 ? "task" : "tasks";
  return `${day}: ${bars.done} ${deliverables} done, ${bars.tasks} ${tasks} completed, ${bars.overdue} overdue at close`;
}

// The pace card -----------------------------------------------------------------------------------

/** The average's window: the last 14 closed working days (locked design, 3 Dec correction). */
export const EOD_PACE_DAYS = 14;

export type EodPaceAverage = {
  /** The closed working days counted, oldest first, with their deliverables done. */
  days: { date: ISODate; done: number }[];
  total: number;
  /** Deliverables done a day; null when no closed working day has a strip yet. */
  perDay: number | null;
};

/**
 * Deliverables done a day over the last 14 closed working days: saved days before today that
 * were not off and carry a strip (today is live, so it is left out; a working day with nothing
 * done counts as 0). Until 14 such days exist, the days there are.
 */
export function eodPaceAverage(saved: readonly EodSavedDay[], today: ISODate): EodPaceAverage {
  const days = saved
    .filter((day) => day.date < today && !day.off && day.bars !== null)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, EOD_PACE_DAYS)
    .reverse()
    .map((day) => ({ date: day.date, done: day.bars?.done ?? 0 }));
  const total = days.reduce((sum, day) => sum + day.done, 0);
  return { days, total, perDay: days.length > 0 ? total / days.length : null };
}

/** The working days after today up to the month's last day (IST, today not counted). */
export function workingDaysAfter(
  today: ISODate,
  monthEnd: ISODate,
  rules: WorkingDayRules,
): number {
  let left = 0;
  for (let date = addISTDays(today, 1); date <= monthEnd; date = addISTDays(date, 1)) {
    if (isWorkingDay(date, rules)) left += 1;
  }
  return left;
}

/** Deliverables needed a day to finish the month: not done ÷ working days left; null with none left. */
export function eodPaceNeeded(notDone: number, daysLeft: number): number | null {
  if (daysLeft <= 0) return null;
  return Math.max(0, notDone) / daysLeft;
}

/** "2.0": one decimal, as the card shows a rate. */
export function rateWords(value: number): string {
  return value.toFixed(1);
}

/** "2.7 a day needed to finish December", or why there is no rate. */
export function neededWords(needed: number | null, notDone: number, month: string): string {
  if (notDone <= 0) return `Nothing left to finish ${month}`;
  if (needed === null) return `No working days left in ${month}`;
  return `${rateWords(needed)} a day needed to finish ${month}`;
}

/** "last 14 closed working days (2–17 Dec)"; the real count until 14 exist. */
export function paceWindowWords(days: readonly { date: ISODate }[]): string {
  const n = days.length;
  const first = days[0]?.date;
  const last = days[n - 1]?.date;
  if (!first || !last) return "last 14 closed working days";
  const what = n === 1 ? "last closed working day" : `last ${n} closed working days`;
  return `${what} (${spanWords(first, last)})`;
}

function spanWords(first: ISODate, last: ISODate): string {
  if (first === last) return formatIST(istDayStart(first), "d MMM");
  if (first.slice(0, 7) === last.slice(0, 7)) {
    return `${Number(first.slice(8, 10))}–${formatIST(istDayStart(last), "d MMM")}`;
  }
  return `${formatIST(istDayStart(first), "d MMM")} – ${formatIST(istDayStart(last), "d MMM")}`;
}

/** "28 done in 14 days. Needed = 30 not done ÷ 11 working days left after today." */
export function paceNote(average: EodPaceAverage, notDone: number, daysLeft: number): string {
  const n = average.days.length;
  const done = `${average.total} done in ${n} ${n === 1 ? "day" : "days"}.`;
  if (notDone <= 0 || daysLeft <= 0) return done;
  const left = `${daysLeft} working ${daysLeft === 1 ? "day" : "days"} left after today`;
  return `${done} Needed = ${notDone} not done ÷ ${left}.`;
}
