/**
 * The names of what the Owner's walk of the calm Today uses on staging (`calm-today-items.walk.ts` makes
 * them, `calm-today.walk.ts` finds them where the walk script says, `calm-today-clear.walk.ts` takes them
 * away). No leave request: v4.10.2's walk, the same morning, counts the ones that wait.
 */
/** The Admin's, today 4 to 6 pm, for the test Crew member and themself. */
export const SHOOT = "WALK calm · terrace shoot";
/** The Owner's, due today at 6 pm; the Crew member has handed it in, so it waits for the Owner. */
export const HANDED_IN = "WALK calm · captions for the reel";
export const NOTE = "Two versions. The second is the shorter one.";

/** That task while it is open (`state` is the way PostgREST filters it). */
export const taskPath = (title: string, state = "not.in.(completed,cancelled)") =>
  `tasks?title=eq.${encodeURIComponent(title)}&state=${state}&select=id,state&limit=1`;
export type WalkTask = { id: string; state: string };
