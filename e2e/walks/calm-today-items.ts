import type { Api } from "./as-member";

/**
 * The names of what the Owner's walk of the calm Today uses on staging (`calm-today-items.walk.ts` makes
 * them, `calm-today.walk.ts` finds them where the walk script says, `calm-today-clear.walk.ts` takes them away).
 */
export const SHOOT = "WALK calm · terrace shoot";
export const REASON = "WALK calm: my cousin's wedding";
/** The leave's first day: far enough ahead to disturb nobody. */
export const LEAVE_IN_DAYS = 22;

export type WalkLeave = { id: string; start_date: string; end_date: string };

/** The walk's leave request while it waits for the Owner; undefined when there is none. */
export async function waitingLeave(api: Api): Promise<WalkLeave | undefined> {
  const rows = await api<WalkLeave[]>(
    `leave_requests?reason=eq.${encodeURIComponent(REASON)}&state=eq.submitted&select=id,start_date,end_date&limit=1`,
  );
  return rows[0];
}
