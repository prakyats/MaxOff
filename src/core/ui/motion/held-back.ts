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
