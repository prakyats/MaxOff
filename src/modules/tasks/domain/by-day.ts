import { formatTime, type ISODate, toISTDate } from "@/core/time";

import type { TaskListRow } from "./lists";

/**
 * The Owner's open tasks by day (owner, 22 Dec 2026: "a task name is enough"; when, then the name,
 * as "This week" on Today). A shoot, visit or meeting stands on its day, at its start ("11 am", "All
 * day"); every other task on its deadline ("Due 6 pm"). Once the event's day has passed the task
 * waits for its deadline, so it stands there. The days in order; within a day the all-day events
 * first, then by time and title. Pure (ADR-0011).
 */
export type AgendaTask = { row: TaskListRow; when: string };
export type AgendaTaskDay = { date: ISODate; tasks: AgendaTask[] };

/** `limit`: how many tasks the screen lists before "All tasks", the soonest ones. */
export function openByDay(
  rows: readonly TaskListRow[],
  today: ISODate,
  limit = Number.POSITIVE_INFINITY,
): AgendaTaskDay[] {
  const placed = rows.map((row) => {
    const event = row.event && row.event.date >= today ? row.event : null;
    if (!event) {
      return {
        row,
        date: toISTDate(row.dueAt),
        at: Date.parse(row.dueAt),
        when: `Due ${formatTime(row.dueAt)}`,
      };
    }
    return {
      row,
      date: event.date,
      at: event.startAt ? Date.parse(event.startAt) : Number.NEGATIVE_INFINITY,
      when: event.startAt ? formatTime(event.startAt) : "All day",
    };
  });
  placed.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      // Two all-day events: never `-Infinity - -Infinity`.
      (a.at === b.at ? 0 : a.at - b.at) ||
      a.row.title.localeCompare(b.row.title),
  );
  const days: AgendaTaskDay[] = [];
  for (const { row, date, when } of placed.slice(0, limit)) {
    const last = days.at(-1);
    if (last?.date === date) last.tasks.push({ row, when });
    else days.push({ date, tasks: [{ row, when }] });
  }
  return days;
}
