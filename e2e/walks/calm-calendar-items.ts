import { addISTDays, todayIST } from "../../src/core/time";

/**
 * What the Owner's walk of the calm Calendar uses on staging: `calm-calendar-items.walk.ts` makes it,
 * `calm-calendar-steps.walk.ts` walks the Owner's own steps on it, `calm-calendar-clear.walk.ts` takes it away.
 */
/** The Admin's shoot for the test Crew member, tomorrow 11 am to 1 pm. */
export const SHOOT = "WALK calendar · morning shoot";
export const PLACE = "Garden Lane";
/** The Owner's meeting for the test Crew member, tomorrow 4 to 5 pm: an Admin never reads its name. */
export const MEETING = "WALK calendar · your meeting";
/** The Crew member's request for a day off, still waiting: the first day from the day after tomorrow it takes. */
export const LEAVE = "WALK calendar · a day off";

export const tomorrow = addISTDays(todayIST(), 1);
export const leavePath = `leave_requests?reason=eq.${encodeURIComponent(LEAVE)}&state=eq.submitted&select=id,start_date`;
export type Leave = { id: string; start_date: string };
