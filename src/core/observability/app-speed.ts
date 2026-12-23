import { postInBackground } from "@/core/http/background";

import { APP_SPEED_AT_ONCE } from "./screen-speed";
import { watchOpenings } from "./screen-speed-watch";

/** Where a phone's times go (`app/api/app-speed/route.ts`). */
export const APP_SPEED_PATH = "/api/app-speed";

/** What one sending says: the version the phone ran, and each screen's times, in milliseconds. */
export type AppSpeedTimes = { version: string; times: Record<string, number[]> };

/**
 * The times by screen, the screens by name and each one's times by size: nothing in it says in what
 * order the screens were opened.
 */
export function timesByScreen(opened: readonly { screen: string; ms: number }[]) {
  const times: Record<string, number[]> = {};
  const sorted = [...opened].sort((a, b) => a.screen.localeCompare(b.screen) || a.ms - b.ms);
  for (const { screen, ms } of sorted) (times[screen] ??= []).push(ms);
  return times;
}

/**
 * MaxOff's own count of how fast its screens open (owner, 2, 3 and 23 Dec 2026: timings only, no name,
 * no role, kept 30 days; DATA-MODEL §9.z, ARCHITECTURE §18.4), for the Owner's App speed page. Loaded
 * after the page (`pwa-after-page.tsx`), whether or not Sentry is on.
 *
 * **What goes:** a tap answered by a warm server, which is what the 300 ms limit is about: the screen's
 * pattern (`screen-speed.ts`) and its whole milliseconds, no more than `APP_SPEED_AT_ONCE` of them, the
 * newest. Never who, on what phone, at what time or after which screen.
 *
 * **When:** once, as the app is put away, in one small request that outlives the page. **Never while
 * the app is in use**, so no tap or screen waits for it, and never again: a sending that fails is lost,
 * and nobody is told. A phone that knows it is offline keeps its times for the next time it is put
 * away.
 *
 * Returns a stop. Never throws: a browser that keeps no such records sends nothing.
 */
export function startAppSpeed(version: string): () => void {
  let held: { screen: string; ms: number }[] = [];
  try {
    return watchOpenings({
      take({ how, server, screen, answer }) {
        if (how !== "tap" || server !== "warm") return;
        held = [...held.slice(1 - APP_SPEED_AT_ONCE), { screen, ms: Math.round(answer) }];
      },
      putAway() {
        if (held.length === 0 || !navigator.onLine) return;
        const body: AppSpeedTimes = { version, times: timesByScreen(held) };
        held = [];
        void postInBackground<null>(APP_SPEED_PATH, body);
      },
    });
  } catch {
    return () => undefined;
  }
}
