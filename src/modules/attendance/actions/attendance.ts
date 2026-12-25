"use server";

import { revalidateScreens } from "@/core/lib/revalidate-screens";
import { setHomeHint } from "@/core/auth/server";
import { action, ok, type Result, toAppError } from "@/core/errors";
import { captureException } from "@/core/observability/capture";
import { dispatchPushSoon } from "@/core/notifications/push/dispatch";
import { assertPermission } from "@/core/permissions/server";

import {
  type ChooseLeaveTodayInput,
  chooseLeaveTodaySchema,
  type EndDayInput,
  endDaySchema,
  type StartDayInput,
  startDaySchema,
} from "../domain/schemas";
import * as repo from "../data/attendance";
import { getOwnHours, rpcLateReason, rpcNoteOfflineTry } from "../data/hours";

/**
 * Attendance actions (ARCHITECTURE §4.2): zod → `assertPermission()` → transition function →
 * revalidate → `Result`. The rules (states, dates, the day changing) live in the functions.
 */

/**
 * The `(app)` layout carries the Start-day prompt and the home screens carry the strip, so a
 * change to today's day refreshes the whole signed-in tree.
 */
function revalidateDay(): void {
  revalidateScreens();
}

/**
 * Start day (PRODUCT §4.2, 3b.1): the tap is the start. The database opens today's day when
 * there is none and refuses a day off, a second start or a day already on leave. The home hint's
 * daily refresh (2.7, `core/auth/home-hint.ts`) rides on it, as it rode on the day gate's pass.
 */
export const startDay = action(
  async (input: StartDayInput = {}): Promise<Result<{ dayId: string }>> => {
    const data = startDaySchema.parse(input);
    const member = await assertPermission("attendance.self");
    // v7.2: when their phone first tried with no network. A note that can't be kept is reported, never said
    // to them. It goes before the reason, which may fail, and with a start that was saved already too: the
    // answer to the first request may have been lost (the database takes it once, for a Late day of theirs).
    const note = async () => {
      if (data.offlineTry) await rpcNoteOfflineTry(data.offlineTry).catch(captureException);
    };
    let dayId: string;
    try {
      dayId = await repo.rpcStartDay();
    } catch (error) {
      if (toAppError(error).code === "INVALID_STATE") await note();
      throw error;
    }
    await note();
    // v1.9 W4 (sample §1): the late sheet's reason goes with the start. Only when the database marked
    // the day Late: a tap the phone thought late but the server did not (its clock) sends nothing.
    if (data.lateReason && (await getOwnHours())?.lateMinutes != null) {
      await rpcLateReason(data.lateReason);
    }
    await setHomeHint(member.id, member.role);
    revalidateDay();
    return ok({ dayId });
  },
);

/**
 * End day: final for the day; after midnight it lands on yesterday's started day. The
 * confirmation's optional overtime note (3b.2) lands with it, in the same transaction.
 */
export const endDay = action(
  async (input: EndDayInput = {}): Promise<Result<{ dayId: string; workDate: string }>> => {
    const data = endDaySchema.parse(input);
    await assertPermission("attendance.self");
    const ended = await repo.rpcEndDay(data.overtimeNote, data.overtimeMinutes);
    revalidateDay();
    return ok(ended);
  },
);

/** The prompt's "On leave today? Choose leave": Leave or Half day for today, for the Owner. */
export const chooseLeaveToday = action(
  async (input: ChooseLeaveTodayInput): Promise<Result<null>> => {
    const data = chooseLeaveTodaySchema.parse(input);
    await assertPermission("attendance.self");
    await repo.rpcChooseLeaveToday(data.choice, data.reason, data.half);
    revalidateDay();
    dispatchPushSoon();
    return ok(null);
  },
);
