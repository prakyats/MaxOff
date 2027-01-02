/**
 * On `<html>` from the second press of a double tap to its click (`soft-motion.ts`): it is nobody's tap. For a
 * listener that may stand before that one's.
 */
export const HELD_BACK = "data-held-back";

/**
 * When the person last went back, by the event's own time (`overlay-history.ts`, which knows it from a step
 * the app takes itself after closing a layer). The next tap is one of its own then, on the same spot too.
 */
export const personsBack = { at: -Infinity };

/**
 * A step back that a tap on "‹ Back" asked for (`BackLink`): the tap's own answer, not the person's Back
 * gesture, so the second tap of a double tap is still known after it. Its `popstate` comes a moment later.
 */
let tapsBack = -Infinity;
/** One this old never landed. */
const LOST_MS = 5_000;
export function backByTap(steps: number): void {
  tapsBack = performance.now();
  window.history.go(-steps);
}
let landed = -Infinity;
/** Whether the step back heard at `at` (its event's time) is that one. Two listeners ask, in either order. */
export function wasBackByTap(at: number): boolean {
  if (at - tapsBack < LOST_MS) landed = at;
  tapsBack = -Infinity;
  return at === landed;
}
