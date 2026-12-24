import "server-only";

import { createServerSupabase } from "@/core/db/server";

import type { StayPlan } from "../domain/stay-plans";

/**
 * "Stay until" for a day ahead (v7.2; DATA-MODEL `attendance_stay_plans`). Each function checks
 * `attendance.decide` itself, takes the person's lock, audits and tells them (ADR-0006).
 */

export type PersonStay = {
  /** Set from today on and not used yet, the soonest first; today's own once they have started. */
  plans: StayPlan[];
  /** `org_settings.work_end_time` (`HH:MM`), or null with working hours off: no Stay until then. */
  workEnd: string | null;
};

/** A person's Stay until, for the Owner on their page: two reads side by side. */
export async function getPersonStay(memberId: string): Promise<PersonStay> {
  const supabase = await createServerSupabase();
  const [plans, settings] = await Promise.all([
    supabase.rpc("attendance_stay_plans_ahead", { member_id: memberId }),
    supabase.from("org_settings").select("work_end_time, working_hours_on").maybeSingle(),
  ]);
  if (plans.error) throw plans.error;
  if (settings.error) throw settings.error;
  return {
    plans: plans.data.map((row) => ({
      id: row.id as string | null, // The generated type can't say that today's own has none.
      workDate: row.work_date,
      until: row.until,
      notUsed: row.not_used as StayPlan["notUsed"],
    })),
    workEnd: settings.data?.working_hours_on ? settings.data.work_end_time.slice(0, 5) : null,
  };
}

/** Sets it for a date, or changes that date's (`until`: an instant on it). */
export async function rpcStayPlanSet(
  memberId: string,
  workDate: string,
  until: string,
): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("attendance_stay_plan_set", {
    member_id: memberId,
    work_date: workDate,
    until,
  });
  if (error) throw error;
}

/** Changes one still ahead: its time, or onto another day. */
export async function rpcStayPlanMove(
  planId: string,
  workDate: string,
  until: string,
): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("attendance_stay_plan_move", {
    plan_id: planId,
    work_date: workDate,
    until,
  });
  if (error) throw error;
}

/** "Back to 6 pm": taken back, kept. */
export async function rpcStayPlanClear(planId: string): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("attendance_stay_plan_clear", { plan_id: planId });
  if (error) throw error;
}
