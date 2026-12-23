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

type Ahead = { key: string; read: Promise<DayAnswer>; answer: DayAnswer | null };
let ahead: Ahead | null = null;

/**
 * Asks for a task's days as its ⋯ opens, a moment before Edit (the owner's walk, 23 Dec 2026): the
 * form's people list then stands in its groups from its first moment, instead of sorting itself under
 * the reader. Each opening asks again, so what Edit shows is never older than the menu.
 */
export function askAhead(days: readonly ISODate[]): void {
  if (days.length === 0) return;
  const mine: Ahead = { key: days.join(","), read: readDays(days), answer: null };
  ahead = mine;
  void mine.read.then((answer) => (mine.answer = answer));
}

/** The same for one task: its deadline's day and its event's. */
export function askAheadFor(task: { dueAt: string; eventDate: ISODate | null }): void {
  askAhead(availabilityDays(toISTDate(task.dueAt), task.eventDate));
}

/** What was asked ahead for exactly these days (`days.join(",")`), answered or still on its way. */
export function askedAhead(key: string): Ahead | null {
  return ahead?.key === key ? ahead : null;
}

/** It served one opening: the next one asks for itself. */
export function forgetAhead(): void {
  ahead = null;
}
