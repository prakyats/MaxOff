"use server";

import { revalidateScreens } from "@/core/lib/revalidate-screens";
import { action, ok, type Result } from "@/core/errors";
import { captureException } from "@/core/observability/capture";
import { dispatchPushSoon } from "@/core/notifications/push/dispatch";
import { assertPermission } from "@/core/permissions/server";
import { istInstant, todayIST } from "@/core/time";

import * as repo from "../data/hours";
import { rpcStayPlanClear, rpcStayPlanMove, rpcStayPlanSet } from "../data/stay-plans";
import {
  type AskLeaveEarlyInput,
  askLeaveEarlySchema,
  type ClearLateInput,
  clearLateSchema,
  type ClearStayPlanInput,
  clearStayPlanSchema,
  type DecideEarlyLeaveInput,
  decideEarlyLeaveSchema,
  type LateReasonInput,
  lateReasonSchema,
  type StayPlanInput,
  stayPlanSchema,
  type StayUntilInput,
  stayUntilSchema,
} from "../domain/schemas";

/**
 * Working hours (v1.9 W4; WORKFLOWS §1 "Working hours, late starts and leaving early"; ARCHITECTURE
 * §4.2): zod → `assertPermission()` → the transition function (ADR-0006: the rules, the person's
 * lock, the audit and the notification are the database's) → revalidate → `Result`. Thin.
 */

/** The strip, the prompt, Approvals and Today all read the day: the whole signed-in tree. */
function revalidateHours(): void {
  revalidateScreens();
}

/**
 * The one-line reason for today's late start; with it when their phone first tried, if the start that was
 * saved didn't bring that (v7.2). The note goes first and never stands in the reason's way, as in `startDay`.
 */
export const addLateReason = action(async (input: LateReasonInput): Promise<Result<null>> => {
  const data = lateReasonSchema.parse(input);
  await assertPermission("attendance.self");
  if (data.offlineTry) await repo.rpcNoteOfflineTry(data.offlineTry).catch(captureException);
  await repo.rpcLateReason(data.reason);
  revalidateHours();
  return ok(null);
});

/** "Ask to leave early": the person stays checked in; the Owner gets a push. */
export const askLeaveEarly = action(async (input: AskLeaveEarlyInput): Promise<Result<null>> => {
  const data = askLeaveEarlySchema.parse(input);
  await assertPermission("attendance.self");
  await repo.rpcAskLeaveEarly(data.reason);
  revalidateHours();
  dispatchPushSoon();
  return ok(null);
});

/** The Owner's answer: Approve (the day ends at the ask) or Stay; later Approve or Correct. */
export const decideEarlyLeave = action(
  async (input: DecideEarlyLeaveInput): Promise<Result<{ state: string }>> => {
    const data = decideEarlyLeaveSchema.parse(input);
    await assertPermission("attendance.decide");
    const state = await repo.rpcDecideEarlyLeave({
      requestId: data.requestId,
      decision: data.decision,
      status: data.status ?? null,
      reason: data.reason,
    });
    revalidateHours();
    dispatchPushSoon();
    return ok({ state });
  },
);

/** The Owner's "Stay until" a time today (IST), or null to clear it; the person is told at once. */
export const setStayUntil = action(async (input: StayUntilInput): Promise<Result<null>> => {
  const data = stayUntilSchema.parse(input);
  await assertPermission("attendance.decide");
  await repo.rpcStayUntil(data.memberId, data.until ? istInstant(todayIST(), data.until) : null);
  revalidateHours();
  dispatchPushSoon();
  return ok(null);
});

/**
 * v7.2: the Owner's one tap on a Late whose Start day was first tried in time with no network, or its
 * Undo. Sent at once, unlike Approve's six seconds: "Approve 3 on time" reads the day as the server
 * has it. It decides nothing (the day still waits) and nobody is told.
 */
export const clearLate = action(async (input: ClearLateInput): Promise<Result<null>> => {
  const data = clearLateSchema.parse(input);
  await assertPermission("attendance.decide");
  await repo.rpcClearLate(data.dayId, data.undo);
  revalidateHours();
  return ok(null);
});

/**
 * v7.2: the Owner's "Stay until" for a person's date, today or up to 60 days ahead; they are told at
 * once. One changed, its time or its day, is one step and one alert.
 */
export const setStayPlan = action(async (input: StayPlanInput): Promise<Result<null>> => {
  const data = stayPlanSchema.parse(input);
  await assertPermission("attendance.decide");
  const until = istInstant(data.workDate, data.until);
  if (data.planId) await rpcStayPlanMove(data.planId, data.workDate, until);
  else await rpcStayPlanSet(data.memberId, data.workDate, until);
  revalidateHours();
  dispatchPushSoon();
  return ok(null);
});

/** v7.2: "Back to 6 pm" for a Stay until set ahead; they are told. */
export const clearStayPlan = action(async (input: ClearStayPlanInput): Promise<Result<null>> => {
  const data = clearStayPlanSchema.parse(input);
  await assertPermission("attendance.decide");
  await rpcStayPlanClear(data.planId);
  revalidateHours();
  dispatchPushSoon();
  return ok(null);
});
