import { getInBackground } from "@/core/http/background";
import { type ISODate, toISTDate } from "@/core/time";

import { type AvailabilityDay, availabilityDays } from "../domain/warnings";

/** Everyone's day, as "Who's on it?" lists it; `failed` when it could not be read. */
export type DayAnswer = { rows: AvailabilityDay[]; failed: boolean };

/** One read for everyone (v6.0). A plain request, never a server action (ARCHITECTURE §4.4). */
export function readDays(days: readonly ISODate[]): Promise<DayAnswer> {
  return getInBackground<AvailabilityDay[]>("/api/tasks/availability", {
    everyone: "1",
    day: [...days],
  }).then((result) => ({ rows: result.ok ? result.data : [], failed: !result.ok }));
}

type Ahead = {
  taskId: string;
  key: string;
  /** On the page's own clock (`performance.now()`): how old the answer is, never a date. */
  at: number;
  read: Promise<DayAnswer>;
  answer: DayAnswer | null;
};
let ahead: Ahead | null = null;

/** Long enough to pick Edit from the menu; a menu left open longer asks again. */
const FRESH_MS = 15_000;

/**
 * Asks for a task's days, its deadline's and its event's, as its ⋯ opens, a moment before Edit (the
 * owner's walk, 23 Dec 2026): the form's people list then stands in its groups from its first moment,
 * instead of sorting itself under the reader. Each opening asks again.
 */
export function askAheadFor(task: { id: string; dueAt: string; eventDate: ISODate | null }): void {
  const days = availabilityDays(toISTDate(task.dueAt), task.eventDate);
  if (days.length === 0) return;
  const mine: Ahead = {
    taskId: task.id,
    key: days.join(","),
    at: performance.now(),
    read: readDays(days),
    answer: null,
  };
  ahead = mine;
  void mine.read.then((answer) => (mine.answer = answer));
}

/**
 * What this task's ⋯ asked for exactly these days (`days.join(",")`), answered or still on its way.
 * Only for the Edit of the task it was asked for, and only while fresh: any other form, or a menu that
 * stood open, asks for itself, or someone booked since would still stand under "Free then".
 */
export function askedAhead(taskId: string, key: string): Ahead | null {
  if (ahead?.taskId !== taskId || ahead.key !== key) return null;
  return performance.now() - ahead.at <= FRESH_MS ? ahead : null;
}

/** It served one opening: the next one asks for itself. */
export function forgetAhead(): void {
  ahead = null;
}
