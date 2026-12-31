"use server";

import { revalidateScreens } from "@/core/lib/revalidate-screens";
import { action, type BulkOutcome, eachId, ok, type Result } from "@/core/errors";
import { dispatchPushSoon } from "@/core/notifications/push/dispatch";
import { assertPermission } from "@/core/permissions/server";

import * as repo from "../data/review";
import {
  type ApproveDayInput,
  approveDaySchema,
  type ApproveDaysInput,
  type ApproveEarlyLeaveInput,
  approveEarlyLeaveSchema,
  approveDaysSchema,
  type CorrectDayInput,
  correctDaySchema,
} from "../domain/schemas";

/**
 * The Owner's attendance decisions (task 2.4, ARCHITECTURE §4.2): zod → `assertPermission()` →
 * `attendance_decide()` → revalidate → `Result`. The rules live in the function. An ask to leave early is
 * settled only from a line that shows it (v5.1.3, `early_leave_settle()`, with its day): never by these.
 */

function revalidateReview(): void {
  // The layout carries the Approvals badge, so the whole signed-in tree refreshes.
  revalidateScreens();
}

export const approveDay = action(async (input: ApproveDayInput): Promise<Result<null>> => {
  const data = approveDaySchema.parse(input);
  await assertPermission("attendance.decide");
  await repo.rpcApproveDay(data.dayId);
  revalidateReview();
  dispatchPushSoon();
  return ok(null);
});

/** The line of a day somebody asked to leave early on: the ask, and the day if it still waits. */
export const approveEarlyLeave = action(
  async (input: ApproveEarlyLeaveInput): Promise<Result<null>> => {
    const data = approveEarlyLeaveSchema.parse(input);
    await assertPermission("attendance.decide");
    await repo.rpcSettleEarlyLeave(data.requestId);
    revalidateReview();
    dispatchPushSoon();
    return ok(null);
  },
);

/** "Approve all N": one call per day on screen, each its own audit entry; per-day results. */
export const approveDays = action(async (input: ApproveDaysInput): Promise<Result<BulkOutcome>> => {
  const data = approveDaysSchema.parse(input);
  await assertPermission("attendance.decide");
  const outcome = await eachId(data.dayIds, repo.rpcApproveDay);
  revalidateReview();
  dispatchPushSoon();
  return ok(outcome);
});

export const correctDay = action(async (input: CorrectDayInput): Promise<Result<null>> => {
  const data = correctDaySchema.parse(input);
  await assertPermission("attendance.decide");
  const halves = { half: data.half, compHalf: data.compHalf };
  if (data.askId) {
    await repo.rpcSettleEarlyLeave(data.askId, {
      ...halves,
      status: data.status,
      reason: data.reason,
    });
  } else {
    await repo.rpcCorrectDay(data.dayId, data.status, data.reason, halves);
  }
  revalidateReview();
  dispatchPushSoon();
  return ok(null);
});
