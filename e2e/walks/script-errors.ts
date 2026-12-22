import { type Page } from "@playwright/test";

/**
 * React's error 419 (a part of the page had not come when the page's stream ended) comes in two kinds.
 *
 * - **On a page being left.** A tab tapped before the page's scripts are in loads the next page as a
 *   whole. The browser cuts the old one off in the middle of its stream, and React, still starting in
 *   it, says so as it goes. Nobody sees that page any more. Main does it as often (22 Dec 2026, reads
 *   slowed by 150 ms: 2 of 8 rounds on main, 1 of 8 on v4.10.2). Such a page never reached
 *   DOMContentLoaded.
 * - **On a page that stays.** Its stream really ended too early: a fault.
 */
export type Seen419 = { left: number; stayed: number };

/** Counts both kinds on every page `page` opens from here on, across page loads. */
export async function watch419(page: Page): Promise<() => Promise<Seen419>> {
  await page.addInitScript(() => {
    window.addEventListener("error", (event) => {
      if (!event.message.includes("#419")) return;
      const [load] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
      const kind = load?.domContentLoadedEventStart ? "stayed419" : "left419";
      sessionStorage.setItem(kind, String(Number(sessionStorage.getItem(kind) ?? 0) + 1));
    });
  });
  return () =>
    page.evaluate(() => ({
      left: Number(sessionStorage.getItem("left419") ?? 0),
      stayed: Number(sessionStorage.getItem("stayed419") ?? 0),
    }));
}

/** The errors a page's scripts threw, but not React's 419, which `watch419` tells apart. */
export function otherErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    if (!error.message.includes("#419")) errors.push(error.message);
  });
  return errors;
}
