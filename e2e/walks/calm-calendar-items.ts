import { nextWorkingDays, todayIST } from "../../src/core/time";
import { type Api } from "./as-member";
import { taskPath } from "./calm-today-items";

/**
 * What the Owner's walk of the calm Calendar uses on staging: `calm-calendar-items.walk.ts` makes it,
 * `calm-calendar-steps.walk.ts` walks the Owner's own steps on it, `calm-calendar-clear.walk.ts` takes it away.
 */
/** The Admin's shoot for the test Crew member, on the walk's day, 11 am to 1 pm. */
export const SHOOT = "WALK calendar · morning shoot";
export const PLACE = "Garden Lane";
/** The Owner's meeting for the test Crew member, that day 4 to 5 pm: an Admin never reads its name. */
export const MEETING = "WALK calendar · your meeting";
/** The Crew member's request for a day off, still waiting: the first day after the walk's day that it takes. */
export const LEAVE = "WALK calendar · a day off";

/** The day the shoot stands on, whenever it was made: a walk can come a day after its data. */
export async function shootDay(api: Api): Promise<string | undefined> {
  const [row] = await api<{ event_date: string }[]>(
    taskPath(SHOOT).replace("select=id,state", "select=event_date"),
  );
  return row?.event_date;
}

/**
 * The walk's day: the shoot's, else the next working day. Never a Sunday or a holiday (such as 25 December),
 * where the page says that instead of who is free.
 */
export async function walkDay(api: Api): Promise<string> {
  const made = await shootDay(api);
  if (made) return made;
  const off = await api<{ date: string }[]>(`holidays?date=gt.${todayIST()}&select=date`);
  const [next] = nextWorkingDays(
    todayIST(),
    { weeklyOffDays: [0], holidays: off.map(({ date }) => date) },
    1,
  );
  if (!next) throw new Error("no working day ahead");
  return next;
}
export const leavePath = `leave_requests?reason=eq.${encodeURIComponent(LEAVE)}&state=eq.submitted&select=id,start_date`;
export type Leave = { id: string; start_date: string };
