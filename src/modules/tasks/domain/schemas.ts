import { z } from "zod";

import { reminderRulesSchema } from "@/core/lib/reminder-rules-schema";
import { requestKeySchema } from "@/core/lib/request-key";
import { businessDate, businessInstant } from "@/core/time/business-date-schema";

import {
  ASSIGNEES_MAX,
  COMMENT_MAX,
  DESCRIPTION_MAX,
  LOCATION_MAX,
  NOTE_MAX,
  PURPOSE_MAX,
  REASON_MAX,
  REQUEST_DETAILS_MAX,
  STAGE_NAME_MAX,
  STAGES_MAX,
  TEMPLATE_NAME_MAX,
  TITLE_MAX,
} from "./limits";
import {
  DEFAULT_TASK_TYPE_COLOR,
  TASK_TYPE_COLORS,
  TASK_TYPE_KINDS,
  TASK_TYPE_NAME_MAX,
} from "./task-types";
import { PRIORITIES, type TaskTypeKind } from "./types";

/**
 * What the task actions accept (ARCHITECTURE §4.2: zod first). The transition functions check
 * every rule again (4A); these keep a malformed request from reaching them and give each field
 * its own message.
 */

const instant = businessInstant("Pick a date and a time.");
const isoDate = businessDate("Pick a date.");

const title = z
  .string()
  .trim()
  .min(1, "Give the task a title.")
  .max(TITLE_MAX, `Keep the title under ${TITLE_MAX} characters.`);
const description = z
  .string()
  .trim()
  .max(DESCRIPTION_MAX, `Keep the description under ${DESCRIPTION_MAX} characters.`)
  .nullable();
const location = z
  .string()
  .trim()
  .max(LOCATION_MAX, `Keep the location under ${LOCATION_MAX} characters.`)
  .nullable();
const purpose = z
  .string()
  .trim()
  .max(PURPOSE_MAX, `Keep the purpose under ${PURPOSE_MAX} characters.`)
  .nullable();
const assigneeIds = z
  .array(z.uuid())
  .min(1, "Assign at least one person.")
  .max(ASSIGNEES_MAX, `Up to ${ASSIGNEES_MAX} people.`);
const customFields = z.record(z.string(), z.unknown());

/** A warning the person proceeded past (WORKFLOWS §3.1), recorded by the function. */
export const warningsSchema = z
  .array(
    z.object({
      kind: z.enum(["workload", "overlap", "on_leave"]),
      memberId: z.uuid(),
      details: z.record(z.string(), z.union([z.string(), z.number()])),
    }),
  )
  .max(ASSIGNEES_MAX * 3);
export type WarningsInput = z.input<typeof warningsSchema>;

export const createTaskSchema = z.object({
  title,
  description,
  taskTypeId: z.uuid({ error: "Choose a task type." }),
  clientId: z.uuid().nullable(),
  priority: z.enum(PRIORITIES, { error: "Pick a priority." }),
  dueAt: instant,
  eventDate: isoDate.nullable(),
  eventStartAt: instant.nullable(),
  eventEndAt: instant.nullable(),
  location,
  purpose,
  assigneeIds,
  primaryOwnerId: z.uuid({ error: "Choose the primary owner." }),
  /** The Owner's approving Admin; null = the Owner approves directly. An Admin's is themselves. */
  approvingAdminId: z.uuid().nullable(),
  stages: z
    .array(
      z
        .string()
        .trim()
        .min(1, "Name each stage, or remove it.")
        .max(STAGE_NAME_MAX, `Keep each stage under ${STAGE_NAME_MAX} characters.`),
    )
    .max(STAGES_MAX, `Up to ${STAGES_MAX} stages.`),
  customFields,
  warnings: warningsSchema,
  /** "Start from" a template (4.6): recorded on the task; it fixes nothing (PRODUCT §4.6). */
  templateId: z.uuid().nullable().default(null),
  /**
   * The task's own reminders (5.3). `[]` = "Using the default", resolved when the task is armed
   * (its template's, its type's, the organisation's): sent as `[]`, never left out, because
   * `task_create` takes a missing list as the type's default.
   */
  reminderRules: reminderRulesSchema.default([]),
  /** v7.0 unit 2: one per opened New task; a repeat returns the first task. */
  requestKey: requestKeySchema,
});
export type CreateTaskInput = z.input<typeof createTaskSchema>;

/**
 * An edit (`task_update_assignment`, 4A mechanics 4): only the fields that changed. The custom
 * fields are checked against the type the task will have: the one in `changes`, else the task's
 * own as read on the server (never a type the client names beside the changes; 4B review S3).
 */
export const updateTaskSchema = z.object({
  taskId: z.uuid(),
  changes: z
    .object({
      title,
      description,
      taskTypeId: z.uuid(),
      clientId: z.uuid().nullable(),
      priority: z.enum(PRIORITIES),
      dueAt: instant,
      eventDate: isoDate.nullable(),
      eventStartAt: instant.nullable(),
      eventEndAt: instant.nullable(),
      location,
      purpose,
      assigneeIds,
      primaryOwnerId: z.uuid(),
      customFields,
      reminderRules: reminderRulesSchema,
    })
    .partial()
    .strict()
    .refine((changes) => Object.keys(changes).length > 0, { message: "Nothing changed." }),
  warnings: warningsSchema,
});
export type UpdateTaskInput = z.input<typeof updateTaskSchema>;

/** The days a warning check reads (the deadline's and the event's), for the people picked. */
const availabilityDays = z.array(isoDate).min(1).max(2);
/**
 * The people named, or `everyone: true` (v6.0): the form's "Who's on it?" lists everyone the
 * caller may see for the day, and the warnings are computed from the same answer.
 */
export const availabilitySchema = z.union([
  z.object({ memberIds: z.array(z.uuid()).min(1).max(ASSIGNEES_MAX), days: availabilityDays }),
  z.object({ everyone: z.literal(true), days: availabilityDays }),
]);
export type AvailabilityInput = z.input<typeof availabilitySchema>;

/** A worker's action: for themselves (null) or for a freelancer they coordinate (ADR-0013). */
export const actingSchema = z.object({
  taskId: z.uuid(),
  onBehalfOf: z.uuid().nullable(),
});
export type ActingInput = z.input<typeof actingSchema>;

/** Remind (6b.2, `task_remind`): only the task; who may, and how often, is the database's. */
export const remindSchema = z.object({ taskId: z.uuid() });
export type RemindInput = z.input<typeof remindSchema>;

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .nullable()
    .transform((value) => (value ? value : null));

export const submitDoneSchema = z.object({
  taskId: z.uuid(),
  note: optionalText(NOTE_MAX, `Keep the note under ${NOTE_MAX} characters.`),
  lateReason: optionalText(REASON_MAX, `Keep the reason under ${REASON_MAX} characters.`),
  onBehalfOf: z.uuid().nullable(),
});
export type SubmitDoneInput = z.input<typeof submitDoneSchema>;

const reason = z
  .string()
  .trim()
  .min(3, "Please write a few more words.")
  .max(REASON_MAX, `Keep it under ${REASON_MAX} characters.`);

export const reviewSchema = z.discriminatedUnion("decision", [
  z.object({ taskId: z.uuid(), decision: z.literal("approved") }),
  z.object({
    taskId: z.uuid(),
    decision: z.literal("rejected"),
    reason,
    // v5.0 (owner 18 Dec 2026): the handed-in files ticked to redo; none is allowed.
    redoFileIds: z.array(z.uuid()).max(2000).optional(),
  }),
]);
export type ReviewInput = z.input<typeof reviewSchema>;

/** Cancel and reopen both need a reason (WORKFLOWS §3.1). */
export const reasonSchema = z.object({ taskId: z.uuid(), reason });
export type ReasonInput = z.input<typeof reasonSchema>;

/** Resume (v1.9 W8): a new deadline (an instant) when the old one has passed, else none. */
export const resumeSchema = z.object({
  taskId: z.uuid(),
  newDueAt: instant.nullable(),
});
export type ResumeInput = z.input<typeof resumeSchema>;

export const setApproverSchema = z.object({
  taskId: z.uuid(),
  approvingAdminId: z.uuid().nullable(),
});
export type SetApproverInput = z.input<typeof setApproverSchema>;

export const tickStageSchema = z.object({
  taskId: z.uuid(),
  stageId: z.uuid(),
  done: z.boolean(),
  onBehalfOf: z.uuid().nullable(),
});
export type TickStageInput = z.input<typeof tickStageSchema>;

export const addStageSchema = z.object({
  taskId: z.uuid(),
  name: z
    .string()
    .trim()
    .min(1, "Name the stage.")
    .max(STAGE_NAME_MAX, `Keep it under ${STAGE_NAME_MAX} characters.`),
});
export type AddStageInput = z.input<typeof addStageSchema>;

export const removeStageSchema = z.object({ taskId: z.uuid(), stageId: z.uuid() });
export type RemoveStageInput = z.input<typeof removeStageSchema>;

/** A stage moved to just after another (null: to the top), by whoever may edit the task (6b.18). */
export const moveStageSchema = z.object({
  taskId: z.uuid(),
  stageId: z.uuid(),
  afterStageId: z.uuid().nullable(),
});
export type MoveStageInput = z.input<typeof moveStageSchema>;

export const commentSchema = z.object({
  taskId: z.uuid(),
  body: z
    .string()
    .trim()
    .min(1, "Write something first.")
    .max(COMMENT_MAX, `Keep it under ${COMMENT_MAX} characters.`),
  onBehalfOf: z.uuid().nullable(),
  /** v7.0 unit 2: one per message; a resend after a lost reply is not posted twice. */
  requestKey: requestKeySchema,
});
export type CommentInput = z.input<typeof commentSchema>;

/**
 * Opening Chat marks the comments read (Kickoff 4 decision 28): up to the newest comment the
 * viewer was shown (the database never moves a read back, nor past its own clock).
 */
export const markReadSchema = z.object({
  taskId: z.uuid(),
  upTo: z.iso.datetime({ offset: true }),
});
export type MarkReadInput = z.input<typeof markReadSchema>;

/** Chat's "Load earlier" (v1.8 V5b E): the page before this message (its time and id). */
export const earlierCommentsSchema = z.object({
  taskId: z.uuid(),
  before: z.iso.datetime({ offset: true }),
  beforeId: z.uuid(),
});

// 4.5: Approvals ------------------------------------------------------------------------------------

export const approveTaskSchema = z.object({ taskId: z.uuid() });
export type ApproveTaskInput = z.input<typeof approveTaskSchema>;

/** "Approve all N" (Kickoff 4 decision 5: approve only): the ids on screen, one call each. */
export const approveTasksSchema = z.object({ taskIds: z.array(z.uuid()).min(1).max(200) });
export type ApproveTasksInput = z.input<typeof approveTasksSchema>;

// 4.6: Task requests -------------------------------------------------------------------------------

export const createRequestSchema = z.object({
  title,
  details: optionalText(
    REQUEST_DETAILS_MAX,
    `Keep the details under ${REQUEST_DETAILS_MAX} characters.`,
  ),
  clientId: z.uuid().nullable(),
  requestKey: requestKeySchema,
});
export type CreateRequestInput = z.input<typeof createRequestSchema>;

export const requestIdSchema = z.object({ requestId: z.uuid() });
export type RequestIdInput = z.input<typeof requestIdSchema>;

export const declineRequestSchema = z.object({ requestId: z.uuid(), reason });
export type DeclineRequestInput = z.input<typeof declineRequestSchema>;

/** Convert = the create dialog's fields, for this request (one transaction). */
export const convertRequestSchema = createTaskSchema.extend({ requestId: z.uuid() });
export type ConvertRequestInput = z.input<typeof convertRequestSchema>;

// 4.6: Task templates ------------------------------------------------------------------------------

export const templateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name the template.")
    .max(TEMPLATE_NAME_MAX, `Keep the name under ${TEMPLATE_NAME_MAX} characters.`),
  taskTypeId: z.uuid({ error: "Choose a task type." }),
  description,
  defaultPriority: z.enum(PRIORITIES, { error: "Pick a priority." }),
  stages: z
    .array(
      z
        .string()
        .trim()
        .min(1, "Name each stage, or remove it.")
        .max(STAGE_NAME_MAX, `Keep each stage under ${STAGE_NAME_MAX} characters.`),
    )
    .max(STAGES_MAX, `Up to ${STAGES_MAX} stages.`),
  fieldDefaults: customFields,
  /** The template's reminders (5.3); `[]` = its type's. */
  reminderRules: reminderRulesSchema,
});
export type TemplateInput = z.input<typeof templateSchema>;

export const saveTemplateSchema = z.object({
  templateId: z.uuid().nullable(),
  template: templateSchema,
});
export type SaveTemplateInput = z.input<typeof saveTemplateSchema>;

export const archiveTemplateSchema = z.object({ templateId: z.uuid(), archived: z.boolean() });
export const templateIdSchema = z.object({ templateId: z.uuid() });
export type TemplateIdInput = z.input<typeof templateIdSchema>;
export type ArchiveTemplateInput = z.input<typeof archiveTemplateSchema>;

// 4C: Settings → Task types (the Owner's, Kickoff 4 decision 15) ------------------------------------

const taskTypeName = z
  .string()
  .trim()
  .min(1, "Name the task type.")
  .max(TASK_TYPE_NAME_MAX, `Keep the name under ${TASK_TYPE_NAME_MAX} characters.`);

/** The two switches only an event has (the location is one of the event's fields). */
const taskTypeSwitches = {
  showsOnCalendar: z.boolean().default(false),
  hasLocation: z.boolean().default(false),
};

/** "Takes files" (v5.0 "Has hand-in", owner 25 Nov 2026): every kind, default on. */
const taskTypeHasHandin = z.boolean().default(true);

/** The type's calendar colour (Kickoff 6 decision 25): one of the palette, never red. */
const taskTypeColorSchema = z
  .string()
  .transform((value) => value.toLowerCase())
  .refine((value) => TASK_TYPE_COLORS.some((option) => option.value === value), {
    message: "Choose one of the colours.",
  })
  .default(DEFAULT_TASK_TYPE_COLOR);

export const addTaskTypeSchema = z
  .object({
    name: taskTypeName,
    kind: z.enum(TASK_TYPE_KINDS as [TaskTypeKind, ...TaskTypeKind[]], {
      error: "Choose what kind of task it is.",
    }),
    ...taskTypeSwitches,
    hasHandin: taskTypeHasHandin,
    color: taskTypeColorSchema,
    /** Its tasks' default reminders (5.3); `[]` = the organisation's. */
    defaultReminders: reminderRulesSchema.default([]),
  })
  .transform((data) =>
    data.kind === "event" ? data : { ...data, showsOnCalendar: false, hasLocation: false },
  );
export type AddTaskTypeInput = z.input<typeof addTaskTypeSchema>;

/** The kind is not here: it is fixed once the type exists (open tasks were shaped by it). */
export const editTaskTypeSchema = z.object({
  taskTypeId: z.uuid(),
  name: taskTypeName,
  ...taskTypeSwitches,
  hasHandin: z.boolean(),
  color: taskTypeColorSchema,
  defaultReminders: reminderRulesSchema,
});
export type EditTaskTypeInput = z.input<typeof editTaskTypeSchema>;

export const archiveTaskTypeSchema = z.object({ taskTypeId: z.uuid(), archived: z.boolean() });
export type ArchiveTaskTypeInput = z.input<typeof archiveTaskTypeSchema>;

export const moveTaskTypeSchema = z.object({
  taskTypeId: z.uuid(),
  direction: z.enum(["up", "down"]),
});
export type MoveTaskTypeInput = z.input<typeof moveTaskTypeSchema>;
