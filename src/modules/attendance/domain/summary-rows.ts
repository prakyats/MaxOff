import { z } from "zod";

import { displayName } from "@/core/lib/display-name";

import type { MonthHours } from "./hours";
import type { MonthSummary } from "./summary";

/**
 * The month summary's rows as the database gives them, and as the app reads them: one mapping for
 * the live reads (`month_summary_v2()` with `month_summary_hours()`) and for the team a closed
 * month keeps (owner 22 Dec 2026; DATA-MODEL §9a `team`), so both draw the same screen.
 *
 * The saved rows are read back for years. Every key here is in every document since the first; a
 * key added later must be optional.
 */

const count = z.number();

const summaryRowSchema = z.object({
  id: z.string(),
  full_name: z.string().nullable(),
  role: z.enum(["owner", "admin", "staff"]),
  working_days: count,
  days_worked: count,
  present_days: count,
  leave_days: count,
  half_days: count,
  absent_days: count,
  comp_leave_days: count,
  additional_leave: count,
  days_off_worked: count,
  pending_days: count,
  overtime_notes: count,
  overtime_granted: count,
  credits_granted: count,
  credits_used: count,
  credits_expired: count,
});

/** One person's month (`month_summary_v2`), with their month counts when they were read. */
export function toMonthSummary(
  row: z.output<typeof summaryRowSchema>,
  hours: MonthHours | null,
): MonthSummary {
  return {
    hours,
    memberId: row.id,
    fullName: displayName(row.full_name),
    role: row.role,
    workingDays: Number(row.working_days),
    daysWorked: Number(row.days_worked),
    presentDays: Number(row.present_days),
    leaveDays: Number(row.leave_days),
    halfDays: Number(row.half_days),
    absentDays: Number(row.absent_days),
    compLeaveDays: Number(row.comp_leave_days),
    additionalLeave: Number(row.additional_leave),
    daysOffWorked: Number(row.days_off_worked),
    pendingDays: Number(row.pending_days),
    overtimeNotes: Number(row.overtime_notes),
    overtimeGranted: Number(row.overtime_granted),
    creditsGranted: Number(row.credits_granted),
    creditsUsed: Number(row.credits_used),
    creditsExpired: Number(row.credits_expired),
  };
}

const hoursRowSchema = z.object({
  late_days: count.nullable(),
  late_minutes: count.nullable(),
  left_unanswered: count.nullable(),
  early_leaves_approved: count.nullable(),
  half_days_morning: count.nullable(),
  half_days_afternoon: count.nullable(),
});

/** One person's month counts (`month_summary_hours`). */
export function toMonthHours(row: z.output<typeof hoursRowSchema>): MonthHours {
  return {
    lateDays: Number(row.late_days ?? 0),
    lateMinutes: Number(row.late_minutes ?? 0),
    leftUnanswered: Number(row.left_unanswered ?? 0),
    earlyLeavesApproved: Number(row.early_leaves_approved ?? 0),
    halfDaysMorning: Number(row.half_days_morning ?? 0),
    halfDaysAfternoon: Number(row.half_days_afternoon ?? 0),
  };
}

const savedTeamSchema = z.array(
  summaryRowSchema.extend({
    hours: hoursRowSchema.nullable(),
    /** One word a day of the month, in date order (`report_people_days_v2`). */
    days: z.array(z.string()).nullable(),
  }),
);

/** Month as a closed month kept it: each person's figures, in the page's order, and their days. */
export function savedTeam(report: unknown): {
  summaries: MonthSummary[];
  days: { memberId: string; statuses: string[] }[];
} {
  const saved = savedTeamSchema.safeParse(report);
  if (!saved.success) throw new Error("A closed month's team couldn't be read.");
  return {
    summaries: saved.data.map((row) =>
      toMonthSummary(row, row.hours ? toMonthHours(row.hours) : null),
    ),
    days: saved.data.map((row) => ({ memberId: row.id, statuses: row.days ?? [] })),
  };
}
