import { z } from "zod";

import { ATTENDANCE_REASON_MAX_LENGTH, OVERTIME_REASON_MIN_LENGTH } from "./limits";

import { CORRECT_CHOICES, DAY_STATUSES, type DayStatus, PROMPT_LEAVE_CHOICES } from "./choices";
import { EARLY_REASON_MAX_LENGTH, type Half, HALVES, LATE_REASON_MAX_LENGTH } from "./hours";
import { DURATION_OPTIONS, EXTRA_WORK_KINDS, NOTE_DECISIONS } from "./notes";

const isoDate = z.iso.date({ error: "The date is missing. Reload the page." });

/**
 * The Start-day prompt's "On leave today? Choose leave" (3b.1): Leave or Half day, an optional
 * reason (WORKFLOWS §1, 2.1). Comp leave is requested from the leave form (decision 16).
 */
export const chooseLeaveTodaySchema = z
  .object({
    choice: z.enum(PROMPT_LEAVE_CHOICES, { error: "Choose Leave or Half day." }),
    reason: z
      .string()
      .trim()
      .max(
        ATTENDANCE_REASON_MAX_LENGTH,
        `Keep it under ${ATTENDANCE_REASON_MAX_LENGTH} characters.`,
      )
      .optional()
      .transform((value) => (value ? value : null)),
    // v1.9 W4: a half day says which half (Morning off / Afternoon off, sample §4).
    half: z
      .enum(HALVES, { error: "Choose Morning off or Afternoon off." })
      .nullable()
      .default(null),
  })
  .superRefine((value, ctx) => {
    if (value.choice === "half_day" && value.half === null) {
      ctx.addIssue({
        code: "custom",
        path: ["half"],
        message: "Choose Morning off or Afternoon off.",
      });
    }
    if (value.choice !== "half_day" && value.half !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["half"],
        message: "Morning or afternoon is only for a half day.",
      });
    }
  });
export type ChooseLeaveTodayInput = z.input<typeof chooseLeaveTodaySchema>;

/**
 * v7.2: when this phone first tried today with no network, and its clock as this is sent. Only a
 * note: one that makes no sense is dropped, it never stands in the way of a start or a reason.
 */
const offlineTrySchema = z
  .object({ triedAt: z.iso.datetime(), phoneNow: z.iso.datetime() })
  .nullish()
  .transform((value) => value ?? null)
  .catch(null);

/**
 * Start day (v1.9 W4): the tap is the start; a late start may carry its one-line reason, sent with
 * it (sample §1: the late sheet's Start day). Empty means none: it never blocks.
 */
export const startDaySchema = z.object({
  lateReason: z
    .string()
    .trim()
    .max(LATE_REASON_MAX_LENGTH, `Keep it to one line (${LATE_REASON_MAX_LENGTH} characters).`)
    .optional()
    .transform((value) => (value ? value : null)),
  offlineTry: offlineTrySchema,
});
export type StartDayInput = z.input<typeof startDaySchema>;

/** Today's late reason, added after the start (`attendance_late_reason`). */
export const lateReasonSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, "Add a short reason.")
    .max(LATE_REASON_MAX_LENGTH, `Keep it to one line (${LATE_REASON_MAX_LENGTH} characters).`),
  /** The start was saved and its answer lost: the phone's first try goes with the reason instead. */
  offlineTry: offlineTrySchema,
});
export type LateReasonInput = z.input<typeof lateReasonSchema>;

/** "Ask to leave early" (`attendance_ask_leave_early`, sample §2): why, required. */
export const askLeaveEarlySchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, "Say why you need to leave early.")
    .max(EARLY_REASON_MAX_LENGTH, `Keep it short (${EARLY_REASON_MAX_LENGTH} characters).`),
});
export type AskLeaveEarlyInput = z.input<typeof askLeaveEarlySchema>;

/**
 * The Owner's answer to an early-leave request (`early_leave_decide`, sample §3): Approve or Stay
 * a waiting one; Approve or Correct (what the day was, and a reason the person reads) one left
 * unanswered.
 */
export const decideEarlyLeaveSchema = z
  .object({
    requestId: z.uuid(),
    decision: z.enum(["approve", "stay", "correct"], { error: "Choose Approve, Stay or Correct." }),
    status: z.enum(DAY_STATUSES, { error: "Choose what the day should be." }).optional(),
    reason: z
      .string()
      .trim()
      .max(
        ATTENDANCE_REASON_MAX_LENGTH,
        `Keep it under ${ATTENDANCE_REASON_MAX_LENGTH} characters.`,
      )
      .optional()
      .transform((value) => (value ? value : null)),
  })
  .superRefine((value, ctx) => {
    if (value.decision !== "correct") return;
    if (!value.status) {
      ctx.addIssue({ code: "custom", path: ["status"], message: "Choose what the day should be." });
    }
    if (!value.reason || value.reason.length < OVERTIME_REASON_MIN_LENGTH) {
      ctx.addIssue({ code: "custom", path: ["reason"], message: "Please write a few more words." });
    }
  });
export type DecideEarlyLeaveInput = z.input<typeof decideEarlyLeaveSchema>;

/** v5.1.3: Approve on the line of a day somebody asked to leave early on (`early_leave_settle`). */
export const approveEarlyLeaveSchema = z.object({ requestId: z.uuid() });
export type ApproveEarlyLeaveInput = z.input<typeof approveEarlyLeaveSchema>;

/** The Owner's "Stay until" (sample §3): a time later today (`HH:MM`, IST), or null to clear it. */
export const stayUntilSchema = z.object({
  memberId: z.uuid(),
  until: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time, like 8 pm.")
    .nullable(),
});
export type StayUntilInput = z.input<typeof stayUntilSchema>;

/** v7.2: the Owner's "Stay until" for a date, today or ahead (`attendance_stay_plan_set`). */
export const stayPlanSchema = z.object({
  memberId: z.uuid(),
  workDate: z.iso.date({ error: "Choose a day." }),
  until: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time, like 8 pm."),
  /** The one being changed (`attendance_stay_plan_move`), its time or its day; none: a new one. */
  planId: z.uuid().nullish(),
});
export type StayPlanInput = z.input<typeof stayPlanSchema>;

/** v7.2: "Back to 6 pm" for one set ahead (`attendance_stay_plan_clear`). */
export const clearStayPlanSchema = z.object({ planId: z.uuid() });
export type ClearStayPlanInput = z.input<typeof clearStayPlanSchema>;

/** v7.2: the Owner's Clear Late, or its Undo (`attendance_clear_late`). */
export const clearLateSchema = z.object({ dayId: z.uuid(), undo: z.boolean().default(false) });
export type ClearLateInput = z.input<typeof clearLateSchema>;

/**
 * An extra work note (PRODUCT §4.3a, 3b.2): the day (one of the last 8, the database checks the
 * window), its kind by the calendar, a rough duration for overtime, and what they worked on.
 */
export const submitNoteSchema = z.object({
  kind: z.enum(EXTRA_WORK_KINDS, { error: "Pick the day." }),
  workDate: isoDate,
  durationMinutes: z
    .union([z.literal(null), ...DURATION_OPTIONS.map((minutes) => z.literal(minutes))])
    .default(null),
  note: z
    .string()
    .trim()
    .min(OVERTIME_REASON_MIN_LENGTH, "Say what you worked on.")
    .max(ATTENDANCE_REASON_MAX_LENGTH, `Keep it under ${ATTENDANCE_REASON_MAX_LENGTH} characters.`),
});
export type SubmitNoteInput = z.input<typeof submitNoteSchema>;

/**
 * The Owner's decision on a note (decision 12): grant ½ or 1 day with its last day (v5.1.0; the database allows
 * this month's and next month's), or none; a day off worked.
 */
export const decideNoteSchema = z.object({
  noteId: z.uuid(),
  decision: z.enum(NOTE_DECISIONS, { error: "Choose what the note earns." }),
  markDayWorked: z.boolean().default(false),
  useBy: isoDate.optional(),
  note: z
    .string()
    .trim()
    .max(ATTENDANCE_REASON_MAX_LENGTH, `Keep it under ${ATTENDANCE_REASON_MAX_LENGTH} characters.`)
    .optional()
    .transform((value) => (value ? value : null)),
});
export type DecideNoteInput = z.input<typeof decideNoteSchema>;

/** End day (3b.1) with the confirmation's optional overtime note (3b.2). */
export const endDaySchema = z.object({
  // Empty means "no note"; a note that is there says what they worked on, as on the Extra work tab.
  overtimeNote: z
    .string()
    .trim()
    .max(ATTENDANCE_REASON_MAX_LENGTH, `Keep it under ${ATTENDANCE_REASON_MAX_LENGTH} characters.`)
    .refine((value) => value === "" || value.length >= OVERTIME_REASON_MIN_LENGTH, {
      message: "Say what you worked on.",
    })
    .optional()
    .transform((value) => (value ? value : null)),
  overtimeMinutes: z
    .union([z.literal(null), ...DURATION_OPTIONS.map((minutes) => z.literal(minutes))])
    .default(null),
});
export type EndDayInput = z.input<typeof endDaySchema>;

/** Owner review (2.4): approve one day. Approve never asks for a reason (PRODUCT "Approvals"). */
export const approveDaySchema = z.object({ dayId: z.uuid() });
export type ApproveDayInput = z.input<typeof approveDaySchema>;

/** "Approve all N": only the ids that were on screen, one call each (WORKFLOWS §1). */
export const approveDaysSchema = z.object({
  dayIds: z.array(z.uuid()).min(1, "Nothing to approve.").max(200, "Approve at most 200 at once."),
});
export type ApproveDaysInput = z.input<typeof approveDaysSchema>;

/**
 * A correction always asks for a reason, which the member reads (owner decision 2026-09-24).
 * v2.0.1 (WORKFLOWS §2 "Settled in v2.0.1"): **Half day** names the half that is off (`half`,
 * required) and may be a ½ comp day (`comp`: that same half is comp leave); **"Full day: ½ comp +
 * ½ leave"** (`split`) names the comp half (`half`, required). The output is
 * `attendance_decide`'s own arguments: a split day is status `leave` with `compHalf`, a ½ comp day
 * `half_day` with `half` = `compHalf`; every other status sends neither.
 */
export const correctDaySchema = z
  .object({
    dayId: z.uuid(),
    // v5.1.3: corrected from the line of an ask to leave early: it is settled with the day.
    askId: z.uuid().nullable().default(null),
    status: z.enum(CORRECT_CHOICES, { error: "Choose what the day should be." }),
    half: z.enum(HALVES, { error: "Choose Morning or Afternoon." }).nullable().default(null),
    comp: z.boolean().default(false),
    reason: z
      .string()
      .trim()
      .min(OVERTIME_REASON_MIN_LENGTH, "Please write a few more words.")
      .max(
        ATTENDANCE_REASON_MAX_LENGTH,
        `Keep it under ${ATTENDANCE_REASON_MAX_LENGTH} characters.`,
      ),
  })
  .superRefine((value, ctx) => {
    if (value.status === "half_day" && value.half === null) {
      ctx.addIssue({ code: "custom", path: ["half"], message: "Choose which half was off." });
    }
    if (value.status === "split" && value.half === null) {
      ctx.addIssue({ code: "custom", path: ["half"], message: "Choose which half is comp leave." });
    }
  })
  .transform(
    (
      value,
    ): {
      dayId: string;
      askId: string | null;
      status: DayStatus;
      half: Half | null;
      compHalf: Half | null;
      reason: string;
    } => {
      if (value.status === "split") {
        return {
          dayId: value.dayId,
          askId: value.askId,
          status: "leave",
          half: null,
          compHalf: value.half,
          reason: value.reason,
        };
      }
      if (value.status === "half_day") {
        return {
          dayId: value.dayId,
          askId: value.askId,
          status: "half_day",
          half: value.half,
          compHalf: value.comp ? value.half : null,
          reason: value.reason,
        };
      }
      return {
        dayId: value.dayId,
        askId: value.askId,
        status: value.status,
        half: null,
        compHalf: null,
        reason: value.reason,
      };
    },
  );
export type CorrectDayInput = z.input<typeof correctDaySchema>;

export { ATTENDANCE_REASON_MAX_LENGTH, OVERTIME_REASON_MIN_LENGTH };
