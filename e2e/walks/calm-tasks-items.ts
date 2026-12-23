import { addISTDays, istInstant, todayIST } from "../../src/core/time";

/**
 * What the Owner's walk of the calm Tasks uses on staging: `calm-tasks-items.walk.ts` makes it,
 * `calm-tasks-steps.walk.ts` walks the Owner's own steps on it, `calm-tasks-clear.walk.ts` takes it away.
 */
/** The Admin's, tomorrow 2 to 4 pm, for the test Crew member and themself; what they hand in is due a day later. */
export const FILM = "WALK tasks · harbour film, with a long name that a phone shows whole";
export const PLACE = "North Pier";
export const BRIEF = "Two wide shots, then one reel of the lights. Send both tonight.";
/** The Admin's, urgent, due tomorrow; the Crew member has handed it in, so it waits for the Admin's check. */
export const PHOTOS = "WALK tasks · menu photos, handed in";
/** The Admin's meeting for the Owner, tomorrow 4:30 to 5:30 pm, still to be noted. */
export const PLAN = "WALK tasks · plan for the new year";
/** The Owner's, due tomorrow at 6 pm, open; its person is on the film that day, so they are busy. */
export const CAPTIONS = "WALK tasks · captions for the reel";
/** The Crew member's suggestion, for the Owner to decide. */
export const IDEA = "WALK tasks · a reel of the new lights";

export const tomorrow = addISTDays(todayIST(), 1);
export const dayAfter = addISTDays(todayIST(), 2);
export const at = (day: string, clock: "14:00" | "16:00" | "16:30" | "17:30" | "18:00") =>
  istInstant(day, clock);

/** That suggestion while it waits. */
export const ideaPath = `task_requests?title=eq.${encodeURIComponent(IDEA)}&state=eq.pending&select=id`;
