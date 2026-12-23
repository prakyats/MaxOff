import { formatIST, istDayStart } from "../../src/core/time";
import { type Api } from "./as-member";

/**
 * What the walk of v7.2 (Clear Late, Stay until for any day) shares on staging: `v72-items.walk.ts` makes it,
 * `v72.walk.ts` walks it, `v72-clear.walk.ts` settles it. The Admin's late day is known by this reason:
 * nobody else's day is ever touched.
 */
export const REASON = "WALK v7.2 · no signal on the way in";

export type WalkDay = {
  id: string;
  member_id: string;
  work_date: string;
  state: string;
  started_at: string | null;
  late_minutes: number | null;
  late_cleared_at: string | null;
  offline_in_time: boolean | null;
};
const DAY =
  "select=id,member_id,work_date,state,started_at,late_minutes,late_cleared_at,offline_in_time";

/** The walk's own late days that still wait for the Owner, the newest first. */
export const waitingLates = (api: Api) =>
  api<WalkDay[]>(
    `attendance_days?late_reason=eq.${encodeURIComponent(REASON)}&state=eq.pending_review&${DAY}&order=work_date.desc`,
  );

/** The signed-in member's own day today, once there is one. */
export async function ownDay(api: Api): Promise<WalkDay | undefined> {
  const [today] = await api<{ day_id: string | null }[]>("rpc/attendance_own_today", {});
  if (!today?.day_id) return undefined;
  return (await api<WalkDay[]>(`attendance_days?id=eq.${today.day_id}&${DAY}`))[0];
}

/** Today's working hours for the signed-in member. */
export async function ownHours(api: Api) {
  const [hours] = await api<
    { rules_on: boolean; late_applies: boolean; late_after: string; end_at: string }[]
  >("rpc/attendance_own_hours", {});
  return hours!;
}

/** The test Crew member the walk signs in as (`roleSession()`: the first active one), as the Owner reads them. */
export async function crewMember(api: Api): Promise<string> {
  const [first] = await api<{ id: string }[]>(
    "members?role=eq.staff&status=eq.active&select=id&order=created_at.asc&limit=1",
  );
  return first!.id;
}

export type WalkPlan = { id: string; work_date: string; until: string };
/** The days they are still asked to stay; today's own, once they have started, comes without an id. */
export const plansAhead = async (api: Api, memberId: string) =>
  (
    await api<(WalkPlan | (Omit<WalkPlan, "id"> & { id: null }))[]>(
      "rpc/attendance_stay_plans_ahead",
      { member_id: memberId },
    )
  ).filter((plan): plan is WalkPlan => plan.id !== null);

/** "Fri 25 Dec", as a person's page says a day. */
export const dayWords = (date: string) => formatIST(istDayStart(date), "EEE d MMM");
