import { z } from "zod";

import { formatIST, istDayStart } from "@/core/time";

/**
 * The month close reminder (v3.5 U6; kickoff 9 decision 19, v3.5 Q8 and Q9; WORKFLOWS §7.3): from the
 * 6th of the month after M (IST), the oldest month from the first priced month on that is still not
 * closed, and how many more. The Owner's Reports line says it; the weekly digest says the same words
 * (`app.month_close_reminder_line`, its SQL twin). The month only, never an amount.
 */
export type MonthReminder = { month: string; more: number };

/** `month_close_reminder()`'s answer: `{month, more}` or null when every due month is closed. */
export const monthReminderSchema = z
  .object({
    month: z.string().regex(/^\d{4}-\d{2}-01$/),
    more: z.number().int().min(0),
  })
  .nullable();

/**
 * "September isn't closed yet", "September and 1 more month aren't closed yet", "September and 2
 * more months aren't closed yet"; the year only when it is not today's ("December 2026 isn't
 * closed yet" in January). `today` is the IST date (`YYYY-MM-DD`).
 */
export function monthReminderLine(reminder: MonthReminder, today: string): string {
  const name = reminderMonthName(reminder, today);
  if (reminder.more <= 0) return `${name} isn't closed yet`;
  return `${name} and ${reminder.more} more ${reminder.more === 1 ? "month" : "months"} aren't closed yet`;
}

/** The line's action, naming the month it opens: "Close September" (the close screen's own words). */
export function monthReminderAction(reminder: MonthReminder, today: string): string {
  return `Close ${reminderMonthName(reminder, today)}`;
}

/** "September", or "December 2026" when the month's year is not today's. */
function reminderMonthName(reminder: MonthReminder, today: string): string {
  const start = istDayStart(`${reminder.month.slice(0, 7)}-01`);
  return reminder.month.slice(0, 4) === today.slice(0, 4)
    ? formatIST(start, "MMMM")
    : formatIST(start, "MMMM yyyy");
}

/**
 * The Reports month close line's read (`month_close_line()`, v3.5; the locked Reports design, page
 * 1): the reminder's `{month, more}` when a month is due, and the latest closed month (its latest
 * version and the time of its first close) for the quiet line. Months only, never an amount.
 */
export type MonthCloseLine = {
  due: MonthReminder | null;
  lastClosed: { month: string; version: number; firstClosedAt: string } | null;
};

const monthCloseLineSchema = z.object({
  due: monthReminderSchema,
  last_closed: z
    .object({
      month: z.string().regex(/^\d{4}-\d{2}-01$/),
      version: z.number().int().positive(),
      first_closed_at: z.string(),
    })
    .nullable(),
});

export function toMonthCloseLine(data: unknown): MonthCloseLine {
  const parsed = monthCloseLineSchema.safeParse(data);
  if (!parsed.success) throw new Error("The month close line couldn't be read.");
  const last = parsed.data.last_closed;
  return {
    due: parsed.data.due,
    lastClosed: last
      ? { month: last.month, version: last.version, firstClosedAt: last.first_closed_at }
      : null,
  };
}

/**
 * The quiet line when no month is due: "November closed 3 Dec · v1" (the first close's day, the
 * latest version; the month's year only when it is not today's), or "No month waiting to close"
 * before any close.
 */
export function monthClosedLine(line: MonthCloseLine, today: string): string {
  const last = line.lastClosed;
  if (!last) return "No month waiting to close";
  const name = reminderMonthName({ month: last.month, more: 0 }, today);
  return `${name} closed ${formatIST(last.firstClosedAt, "d MMM")} · v${last.version}`;
}
