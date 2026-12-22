import type { Page } from "@playwright/test";

/**
 * The app's own step back, under way (fix-flaky-specs, 22 Dec 2026). A sheet or a dialog closed by
 * its own button, by Escape or by its saved action takes its history entries out with
 * `history.back()` (`core/ui/overlay/overlay-history.ts`), which lands a moment later, one step
 * after another. An address opened in that moment meets a traversal still on its way, and the
 * browser drops one of the two: `page.goto: net::ERR_ABORTED` (`expenses.spec`, 5 of 16 on a busy
 * machine; `task-settings.spec`, `deliverables.spec`). No person types an address in those
 * milliseconds, so the shared page wrapper (`document-loads.ts`) opens it once the step has
 * landed.
 *
 * The signal is the browser's: from `history.back()` or `history.go()` to its `popstate` (or to
 * the page's end, when the step leaves the document). A close that keeps its history entry takes
 * no step, so nothing is waited for.
 */
type Stepping = { __stepBack?: boolean };

/** Runs before the app's scripts: marks the time from a step to its landing. */
export function markStepsBack(): void {
  const w = window as unknown as Stepping;
  const back = history.back.bind(history);
  const go = history.go.bind(history);
  history.back = () => {
    w.__stepBack = true;
    back();
  };
  history.go = (delta) => {
    w.__stepBack = Boolean(delta);
    go(delta);
  };
  const landed = () => {
    w.__stepBack = false;
  };
  // Before the app's own `popstate` listener, which may take the next step at once.
  window.addEventListener("popstate", landed, true);
  window.addEventListener("pagehide", landed, true);
}

/** The longest a step is waited for; after it the address is opened as before. */
export const LANDS_WITHIN_MS = 5_000;

/**
 * Waits while a step back of the app's is under way; returns at once when none is. False when it never
 * landed: a fault of the app's, for the caller to say.
 */
export async function stepBackLanded(page: Page): Promise<boolean> {
  const until = performance.now() + LANDS_WITHIN_MS;
  const underWay = () =>
    page
      .evaluate(() => (window as unknown as Stepping).__stepBack === true)
      // The page is on its way to another document: the step has done its work.
      .catch(() => false);
  while (await underWay()) {
    if (performance.now() >= until) return false;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return true;
}
