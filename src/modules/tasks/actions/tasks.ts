"use server";

import { revalidateScreens } from "@/core/lib/revalidate-screens";
import { validateCustomFieldsFor } from "@/core/custom-fields/server";
import { action, AppError, ok, type Result } from "@/core/errors";
import { dispatchPushSoon } from "@/core/notifications/push/dispatch";
import { assertPermission } from "@/core/permissions/server";

import * as repo from "../data/tasks";
import {
  type ActingInput,
  actingSchema,
  type AddStageInput,
  addStageSchema,
  type CommentInput,
  commentSchema,
  type CreateTaskInput,
  createTaskSchema,
  type MoveStageInput,
  moveStageSchema,
  type ReasonInput,
  reasonSchema,
  type RemindInput,
  remindSchema,
  type RemoveStageInput,
  removeStageSchema,
  type ResumeInput,
  resumeSchema,
  type ReviewInput,
  reviewSchema,
  type SetApproverInput,
  setApproverSchema,
  type SubmitDoneInput,
  submitDoneSchema,
  type TickStageInput,
  tickStageSchema,
  type UpdateTaskInput,
  updateTaskSchema,
  type WarningsInput,
} from "../domain/schemas";
import { remindAgainLabel } from "../domain/task";

/**
 * Staff tasks (4.3, 4.4; ARCHITECTURE §4): zod → `assertPermission()` → the repository (a
 * `task_*` transition function, or a guarded plain edit for stages and comments) → revalidate →
 * `Result`. Thin on purpose (ADR-0011): who may act, in which state, on whose behalf, is decided
 * by the database (4A). Notifications are rows named in the functions' comments, delivered by
 * 5.1 (WORKFLOWS §9); nothing here sends one.
 */

/**
 * A task's state changed: its page, the lists and the badges (the Tasks and Approvals counts live
 * in the `(app)` layout, 4.5), so the whole signed-in tree refreshes, as Approvals does.
 */
function refresh(): void {
  revalidateScreens();
}

function warningRows(warnings: WarningsInput) {
  return warnings.map((warning) => ({
    kind: warning.kind,
    member_id: warning.memberId,
    details: warning.details,
  }));
}

/** The create dialog (4.3). Returns the new task's id; the dialog opens its page. */
export const createTask = action(
  async (input: CreateTaskInput): Promise<Result<{ id: string }>> => {
    const data = createTaskSchema.parse(input);
    await assertPermission("tasks.create");
    const customFields = await validateCustomFieldsFor("task", data.customFields, {
      taskTypeId: data.taskTypeId,
    });
    const id = await repo.rpcCreateTask(
      { ...data, customFields },
      {
        approvingAdminId: data.approvingAdminId,
        stages: data.stages,
        warnings: warningRows(data.warnings),
        templateId: data.templateId,
        requestKey: data.requestKey,
      },
    );
    revalidateScreens();
    dispatchPushSoon();
    return ok({ id });
  },
);

/** The edit dialog: `task_update_assignment` with only what changed (4A mechanics 4). */
export const updateTask = action(
  async (input: UpdateTaskInput): Promise<Result<{ fields: string[] }>> => {
    const data = updateTaskSchema.parse(input);
    await assertPermission("tasks.create");
    const changes = { ...data.changes };
    if (changes.customFields) {
      // The fields are checked against the type the task will have, read here rather than taken
      // from the client (4B review S3); an archived field's value is kept, read-only (WORKFLOWS
      // §4a): the task's own values are the `previous` the validation keeps them from.
      const current = await repo.getTask(data.taskId);
      if (!current) throw new AppError("NOT_FOUND", "This task is gone. Refresh the page.");
      changes.customFields = await validateCustomFieldsFor("task", changes.customFields, {
        taskTypeId: changes.taskTypeId ?? current.taskTypeId,
        previous: current.customFields,
      });
    }
    const fields = await repo.rpcUpdateTask(data.taskId, changes, warningRows(data.warnings));
    refresh();
    dispatchPushSoon();
    return ok({ fields });
  },
);

/** "Task Noted", for oneself or for a freelancer one coordinates (ADR-0013). */
export const acknowledgeTask = action(async (input: ActingInput): Promise<Result<null>> => {
  const data = actingSchema.parse(input);
  await assertPermission("tasks.work");
  await repo.rpcAcknowledge(data.taskId, data.onBehalfOf);
  refresh();
  return ok(null);
});

export const startTask = action(async (input: ActingInput): Promise<Result<null>> => {
  const data = actingSchema.parse(input);
  await assertPermission("tasks.work");
  await repo.rpcStart(data.taskId, data.onBehalfOf);
  refresh();
  return ok(null);
});

/** Done: the note (links allowed) and, past the deadline, the late reason (WORKFLOWS §3.1). */
export const submitDone = action(async (input: SubmitDoneInput): Promise<Result<null>> => {
  const data = submitDoneSchema.parse(input);
  await assertPermission("tasks.work");
  await repo.rpcSubmitDone(data);
  refresh();
  dispatchPushSoon();
  return ok(null);
});

/** The approving Admin's check or the Owner's final approval; a reject carries its reason. */
export const reviewTask = action(async (input: ReviewInput): Promise<Result<null>> => {
  const data = reviewSchema.parse(input);
  await assertPermission(["tasks.approve_admin", "tasks.approve_final"]);
  // A send-back with files ticked to redo (v5.0, owner 18 Dec 2026) goes through task_review_files,
  // which runs task_review itself; any other review is task_review as before.
  if (data.decision === "rejected" && data.redoFileIds !== undefined) {
    await repo.rpcReviewWithFiles(data.taskId, data.reason, data.redoFileIds);
  } else {
    await repo.rpcReview(
      data.taskId,
      data.decision,
      data.decision === "rejected" ? data.reason : null,
    );
  }
  refresh();
  dispatchPushSoon();
  return ok(null);
});

export const cancelTask = action(async (input: ReasonInput): Promise<Result<null>> => {
  const data = reasonSchema.parse(input);
  await assertPermission("tasks.create");
  await repo.rpcCancel(data.taskId, data.reason);
  refresh();
  dispatchPushSoon();
  return ok(null);
});

/**
 * Put on hold (v1.9 W8; WORKFLOWS §3.1a): the task's creator or the Owner, with a reason.
 * `task_hold` decides who, which states, and notifies the people on it quietly.
 */
export const holdTask = action(async (input: ReasonInput): Promise<Result<null>> => {
  const data = reasonSchema.parse(input);
  await assertPermission("tasks.create");
  await repo.rpcHold(data.taskId, data.reason);
  refresh();
  dispatchPushSoon();
  return ok(null);
});

/** Resume (v1.9 W8): a new deadline when the old one passed (`task_resume` requires it then). */
export const resumeTask = action(async (input: ResumeInput): Promise<Result<{ dueAt: string }>> => {
  const data = resumeSchema.parse(input);
  await assertPermission("tasks.create");
  const dueAt = await repo.rpcResume(data.taskId, data.newDueAt);
  refresh();
  dispatchPushSoon();
  return ok({ dueAt });
});

export const reopenTask = action(async (input: ReasonInput): Promise<Result<null>> => {
  const data = reasonSchema.parse(input);
  await assertPermission("tasks.create");
  await repo.rpcReopen(data.taskId, data.reason);
  refresh();
  dispatchPushSoon();
  return ok(null);
});

/**
 * Remind (6b.2): the task's creator, its approving Admin or the Owner asks its people about it, at
 * most once an hour (`task_remind` decides who, when and how often). Returns when it can be used
 * again, so the button says so.
 */
export const remindTask = action(
  async (input: RemindInput): Promise<Result<{ againAt: string; label: string }>> => {
    const data = remindSchema.parse(input);
    await assertPermission("tasks.create");
    const againAt = await repo.rpcRemind(data.taskId);
    revalidateScreens();
    dispatchPushSoon();
    return ok({ againAt, label: remindAgainLabel(againAt) });
  },
);

/** The Owner changes or removes the approving Admin (`task_set_approver`). */
export const setTaskApprover = action(async (input: SetApproverInput): Promise<Result<null>> => {
  const data = setApproverSchema.parse(input);
  await assertPermission("tasks.approve_final");
  await repo.rpcSetApprover(data.taskId, data.approvingAdminId);
  refresh();
  dispatchPushSoon();
  return ok(null);
});

export const tickStage = action(async (input: TickStageInput): Promise<Result<null>> => {
  const data = tickStageSchema.parse(input);
  await assertPermission("tasks.work");
  await repo.setStageDone(data);
  revalidateScreens();
  return ok(null);
});

export const addTaskStage = action(async (input: AddStageInput): Promise<Result<null>> => {
  const data = addStageSchema.parse(input);
  await assertPermission("tasks.create");
  await repo.addStage(data.taskId, data.name);
  revalidateScreens();
  return ok(null);
});

export const removeTaskStage = action(async (input: RemoveStageInput): Promise<Result<null>> => {
  const data = removeStageSchema.parse(input);
  await assertPermission("tasks.create");
  await repo.removeStage(data.taskId, data.stageId);
  revalidateScreens();
  return ok(null);
});

/**
 * Drag to reorder (6b.18, owner 2026-10-15): only whoever may edit the task moves its stages (the
 * Owner, its creator, its approving Admin), never Crew; `task_stage_move` decides who, when, and
 * keeps the ticks.
 */
export const moveTaskStage = action(async (input: MoveStageInput): Promise<Result<null>> => {
  const data = moveStageSchema.parse(input);
  await assertPermission("tasks.create");
  await repo.rpcMoveStage(data);
  revalidateScreens();
  return ok(null);
});

export const addTaskComment = action(
  async (input: CommentInput): Promise<Result<{ id: string }>> => {
    const data = commentSchema.parse(input);
    await assertPermission("tasks.work");
    const id = await repo.addComment(data);
    revalidateScreens();
    dispatchPushSoon();
    return ok({ id });
  },
);
