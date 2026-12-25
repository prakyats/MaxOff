import { postInBackground } from "@/core/http/background";

import { APP_SPEED_AT_ONCE } from "./screen-speed";
import { type SpeedDevice, watchOpenings } from "./screen-speed-watch";

/** Where a phone's or a laptop's times go (`app/api/app-speed/route.ts`). */
export const APP_SPEED_PATH = "/api/app-speed";

type Times = Record<string, number[]>;
/**
 * What one sending says: the version the device ran, and each screen's times, in milliseconds. A laptop's
 * stand under another name, so a server that knows only phones refuses them instead of mixing them in.
 */
export type AppSpeedTimes = { version: string } & ({ times: Times } | { laptop: Times });

/**
 * The times by screen, the screens by name and each one's times by size: nothing in it says in what
 * order the screens were opened.
 */
export function timesByScreen(opened: readonly { screen: string; ms: number }[]) {
  const times: Times = {};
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
 * newest; and from a laptop the one word that it is one (owner, 24 Dec 2026). Never who, on what phone or
 * laptop, at what time or after which screen.
 *
 * **When:** once, as the app is put away, in one small request that outlives the page. **Never while
 * the app is in use**, so no tap or screen waits for it, and never again: a sending that fails is lost,
 * and nobody is told. A device that knows it is offline keeps its times for the next time it is put
 * away. On a laptop "put away" is another tab or window in front of it.
 *
 * Returns a stop. Never throws: a browser that keeps no such records sends nothing.
 */
export function startAppSpeed(version: string): () => void {
  let held: { screen: string; ms: number }[] = [];
  let heldOn: SpeedDevice = "phone";
  try {
    return watchOpenings({
      take({ how, server, screen, answer, device }) {
        if (how !== "tap" || server !== "warm") return;
        // A tablet's keyboard folded away: what was held is the other kind's, and the two never mix.
        if (device !== heldOn) held = [];
        heldOn = device;
        held = [...held.slice(1 - APP_SPEED_AT_ONCE), { screen, ms: Math.round(answer) }];
      },
      putAway() {
        if (held.length === 0 || !navigator.onLine) return;
        const times = timesByScreen(held);
        const body: AppSpeedTimes =
          heldOn === "laptop" ? { version, laptop: times } : { version, times };
        held = [];
        void postInBackground<null>(APP_SPEED_PATH, body);
      },
    });
  } catch {
    return () => undefined;
  }
}
