import { z } from "zod";

import { type ISODate, isISODate } from "@/core/time";

/**
 * What the Settings page's lines say, as `settings_overview()` answers it (DATA-MODEL §6 "The calm Settings'
 * reads"). Every key is optional: the database gives one only to a caller who may open that section. The words
 * are the page's own (`app/…/settings/line-words.ts`): they name things of several core areas, which a
 * module's domain never reads (ADR-0011).
 */
const count = z.number().int().nonnegative();
const overviewSchema = z
  .object({
    unreachable: count,
    emails_held_today: count,
    job_titles: count,
    task_types: count,
    /** Active custom fields by what they are for ("client", "task"). */
    fields: z.record(z.string(), count),
    stage_presets: count,
    templates: count,
    receipt_above: z.number(),
    pay_day: count,
    /** `drive_status()` as it is (`core/drive/status` reads it). */
    drive: z.record(z.string(), z.unknown()),
    company: z.string(),
    weekly_off_days: z.array(z.number()),
    next_holiday: z.object({ date: z.custom<ISODate>(isISODate), name: z.string() }).nullable(),
    working_hours_on: z.boolean(),
    work_start_time: z.string(),
    work_end_time: z.string(),
    late_grace_minutes: count,
    /** Two-step sign-in is on (the Owner's switch, Settings → Sign-in). */
    two_step: z.boolean(),
  })
  .partial();
export type SettingsOverview = z.output<typeof overviewSchema>;

/** The function's object, checked: anything else is an error, never a wrong line. */
export function toSettingsOverview(raw: unknown): SettingsOverview {
  return overviewSchema.parse(raw);
}
