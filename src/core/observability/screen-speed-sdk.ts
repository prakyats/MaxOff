import { systemClock } from "@/core/time/clock";
import { NAV_ARRIVED_EVENT, type NavArrival } from "@/core/ui/navigation/attributes";

import {
  type Move,
  openFromMove,
  openFromPageLoad,
  type ScreenOpen,
  screenPattern,
  serverStart,
  type ServerStart,
  speedMetrics,
} from "./screen-speed";

/** The part of the Sentry SDK the phone speed uses. */
export interface SpeedSdk<Scope = unknown> {
  metrics: {
    distribution(
      name: string,
      value: number,
      options: { unit: string; attributes: Record<string, string>; scope: Scope },
    ): void;
  };
  Scope: new () => Scope;
  flush(timeout?: number): PromiseLike<boolean>;
}

/** Openings held before they are sent anyway (they normally go when the app is put away). */
export const HELD_OPENS = 40;
/** The router's answers remembered: a screen's own is among the last few, its prefetches too. */
const REMEMBERED_ANSWERS = 120;

type Opening = ScreenOpen & { screen: string; server: ServerStart };
/** A move whose answer the browser has not recorded yet (it does once the answer is complete). */
type Waiting = Move & { screen: string; asked: string };

/** Only the signed-in app: never the sign-in pages, nor the public upload page's visitors. */
function signedIn(): boolean {
  return document.querySelector('[data-slot="app-shell"]') !== null;
}

/**
 * Starts the phone speed measure (`screen-speed.ts`), once per page load. It arrives with the
 * Sentry SDK, after the page is idle, so the first load carries none of it, and it only listens:
 * `NavProgress` says when a move ended (`NAV_ARRIVED_EVENT`), and the browser keeps its own
 * record of the page load and of the router's answers. Everything is timed on the browser's one
 * clock (`performance.now()`), never against the wall clock's: the two part while a phone sleeps.
 *
 * The times are held and sent **together when the app is put away** (or at `HELD_OPENS`), so
 * they never share a weak connection with a screen that is opening. Each batch goes out under a
 * **scope of its own**: the SDK's shared one carries the page's trace id, which an error report
 * from the same page carries beside the member id, and the two could then be put together.
 *
 * Returns a stop, for the tests.
 */
export function startScreenSpeed<Scope>(sdk: SpeedSdk<Scope>, version: string): () => void {
  const held: Opening[] = [];
  let waiting: Waiting[] = [];
  /** The router's answers by their full address, oldest first. */
  const answers = new Map<string, PerformanceResourceTiming>();
  /** When the app was last put away, or null if it never was. */
  let hiddenAt = document.visibilityState === "hidden" ? performance.now() : null;

  const send = () => {
    if (held.length === 0) return;
    const scope = new sdk.Scope();
    for (const { screen, server, ...open } of held.splice(0)) {
      for (const { name, value, attributes } of speedMetrics(open, { screen, server, version })) {
        sdk.metrics.distribution(name, value, { unit: "millisecond", attributes, scope });
      }
    }
    void sdk.flush(2_000);
  };

  const hold = (open: ScreenOpen | null, screen: string, server: ServerStart) => {
    if (open === null) return;
    held.push({ ...open, screen, server });
    if (held.length >= HELD_OPENS) send();
  };

  /** Times the moves whose answers are in; the others wait for theirs. */
  const settle = () => {
    waiting = waiting.filter((move) => {
      const record = answers.get(move.asked);
      if (!record) return true;
      hold(openFromMove(move, record), move.screen, serverStart(record.serverTiming));
      return false;
    });
  };

  const onArrived = (event: Event) => {
    const { from, startedAt, asked, history } = (event as CustomEvent<NavArrival>).detail;
    const { pathname, href } = window.location;
    const finishedAt = performance.now();
    const tappedAt = finishedAt - (systemClock().getTime() - startedAt);
    // Another view of the same screen, or nothing was ever asked for this one.
    if (new URL(from, href).pathname === pathname) return;
    if (asked === "" || new URL(asked).pathname !== pathname) return;
    if ((hiddenAt !== null && hiddenAt >= tappedAt) || !signedIn()) return;
    waiting.push({ history, tappedAt, finishedAt, asked, screen: screenPattern(pathname) });
    settle();
  };

  const onLoaded = () => {
    const [load] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    if (!load || !signedIn()) return;
    const screen = screenPattern(new URL(load.name).pathname);
    hold(openFromPageLoad(load, hiddenAt !== null), screen, serverStart(load.serverTiming));
  };

  const onHidden = () => {
    if (document.visibilityState !== "hidden") return;
    hiddenAt = performance.now();
    // An answer still on its way now would be timed with the app away.
    waiting = [];
    send();
  };

  const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as PerformanceResourceTiming[]) {
      if (!entry.name.includes("_rsc=")) continue;
      answers.delete(entry.name);
      answers.set(entry.name, entry);
    }
    settle();
    for (const name of answers.keys()) {
      if (answers.size <= REMEMBERED_ANSWERS) break;
      answers.delete(name);
    }
  });
  observer.observe({ type: "resource", buffered: true });

  document.addEventListener("visibilitychange", onHidden);
  window.addEventListener("pagehide", send);
  window.addEventListener(NAV_ARRIVED_EVENT, onArrived);
  // An early error can bring the SDK in before the page has finished loading.
  if (document.readyState === "complete") onLoaded();
  else window.addEventListener("load", onLoaded, { once: true });

  return () => {
    observer.disconnect();
    document.removeEventListener("visibilitychange", onHidden);
    window.removeEventListener("pagehide", send);
    window.removeEventListener(NAV_ARRIVED_EVENT, onArrived);
    window.removeEventListener("load", onLoaded);
  };
}
