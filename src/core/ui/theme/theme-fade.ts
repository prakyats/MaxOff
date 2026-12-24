import { flushSync } from "react-dom";

import { REDUCED_MOTION_QUERY } from "@/core/ui/motion/nav-types";

/** On `<html>` while the old look is being kept as a fading picture (`motion.css`). */
const THEME_FADE = "data-theme-fade";

/**
 * Light and dark change at once, as ever (`quiet-theme-change.ts`: nothing on the page eases its own
 * colour); the old look stays as one picture above the new one and fades. The plain change where a
 * browser can't, or less motion is asked for.
 */
export function fadeTheme(change: () => void): void {
  const root = document.documentElement;
  if (
    root.dataset["motion"] !== "ready" ||
    typeof document.startViewTransition !== "function" ||
    window.matchMedia(REDUCED_MOTION_QUERY).matches
  ) {
    change();
    return;
  }
  root.setAttribute(THEME_FADE, "");
  const fade = document.startViewTransition(() => {
    flushSync(change);
    root.removeAttribute(THEME_FADE);
  });
  // Skipped (another change began, the window is hidden): the look has changed all the same.
  fade.ready.catch(() => undefined);
}
