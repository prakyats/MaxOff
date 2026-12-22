import { systemClock } from "@/core/time/clock";
import { NAV_ARRIVED_EVENT, type NavArrival } from "@/core/ui/navigation/attributes";

import {
  isAnswerTo,
  type Move,
  openFromMove,
  openFromPageLoad,
  type ScreenOpen,
  serverStart,
  type ServerStart,
  sinceTap,
  speedMetrics,
  timedScreen,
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
export const REMEMBERED_ANSWERS = 120;
/** Moves waiting for their answer's record: more than this and the oldest never came. */
const WAITING_MOVES = 10;
/**
 * A phone held upright: touch, at the phone's layout (under Tailwind's `md`). A laptop on the
 * office's Wi-Fi opens screens on other terms, and a day with more of them would read as faster.
 */
const PHONE_QUERY = "(pointer: coarse) and (max-width: 767.98px)";

type Opening = ScreenOpen & { screen: string; server: ServerStart };
/**
 * A move whose answer the browser has not recorded yet (it does once the answer is complete), with
 * the request it waits for: its full address, and when it was sent, on the browser's clock.
 */
type Waiting = Move & { screen: string; asked: string; askedAt: number };

/** Only the signed-in app on a phone: never the sign-in pages, nor the public upload page. */
function measured(): boolean {
  return (
    window.matchMedia(PHONE_QUERY).matches &&
    document.querySelector('[data-slot="app-shell"]') !== null
  );
}

/** Nothing here may reach the app: a browser that surprises the measure loses a time, not a tap. */
function quietly<Args extends unknown[]>(run: (...args: Args) => void): (...args: Args) => void {
  return (...args) => {
    try {
      run(...args);
    } catch {
      // That time is lost.
    }
  };
}

/** In no order: a list in the order the screens were opened is a trail to follow. */
function shuffled<T>(items: T[]): T[] {
  return items
    .map((item) => ({ item, at: Math.random() }))
    .sort((a, b) => a.at - b.at)
    .map(({ item }) => item);
}

/**
 * Starts the phone speed measure (`screen-speed.ts`), once per page load. It arrives with the
 * Sentry SDK, after the page is idle, so the first load carries none of it, and it only listens:
 * `NavProgress` says when a move ended (`NAV_ARRIVED_EVENT`), and the browser keeps its own
 * record of the page load and of the router's answers. Everything is timed on the browser's one
 * clock (`performance.now()`), never against the wall clock's: the two part while a phone sleeps.
 *
 * The times are held and sent **together when the app is put away** (or at `HELD_OPENS`), so
 * they never share a weak connection with a screen that is opening. Each opening goes out under a
 * **scope of its own** and in no order: the SDK's shared scope carries the page's trace id, which
 * an error report from the same page carries beside the member id, and one scope for them all
 * would tie the screens of one sitting together.
 *
 * Returns a stop, for the tests.
 */
export function startScreenSpeed<Scope>(sdk: SpeedSdk<Scope>, version: string): () => void {
  const held: Opening[] = [];
  let waiting: Waiting[] = [];
  /** The router's latest answers, oldest first. */
  const answers: PerformanceResourceTiming[] = [];
  /** When the app was last put away, or null if it never was. */
  let hiddenAt = document.visibilityState === "hidden" ? performance.now() : null;

  const send = quietly(() => {
    if (held.length === 0) return;
    for (const { screen, server, ...open } of shuffled(held.splice(0))) {
      const scope = new sdk.Scope();
      for (const { name, value, attributes } of speedMetrics(open, { screen, server, version })) {
        sdk.metrics.distribution(name, value, { unit: "millisecond", attributes, scope });
      }
    }
    // Offline, or Sentry blocked: nobody is told.
    sdk.flush(2_000).then(undefined, () => undefined);
  });

  const hold = (open: ScreenOpen | null, screen: string, server: ServerStart) => {
    if (open === null) return;
    held.push({ ...open, screen, server });
    if (held.length >= HELD_OPENS) send();
  };

  /** Times the moves whose answers are in; the others wait for theirs. */
  const settle = () => {
    waiting = waiting.filter((move) => {
      const record = answers.find(
        (answer) => answer.name === move.asked && isAnswerTo(answer, move.askedAt),
      );
      if (!record) return true;
      hold(openFromMove(move, record), move.screen, serverStart(record.serverTiming));
      return false;
    });
  };

  const onArrived = quietly((event: Event) => {
    const { from, asked, history, ...arrival } = (event as CustomEvent<NavArrival>).detail;
    const { pathname, href } = window.location;
    const finishedAt = performance.now();
    const onItsClock = (epoch: number) => finishedAt - (systemClock().getTime() - epoch);
    const [tappedAt, askedAt] = [onItsClock(arrival.tappedAt), onItsClock(arrival.askedAt)];
    const screen = timedScreen(pathname);
    // A back shows the phone's own copy; another view of the same screen; one that is not timed.
    if (history || screen === null || new URL(from, href).pathname === pathname) return;
    // Nothing was asked for it: it came from the phone's memory.
    if (!sinceTap(askedAt, tappedAt) || new URL(asked, href).pathname !== pathname) return;
    if ((hiddenAt !== null && hiddenAt >= tappedAt) || !measured()) return;
    const move = { tappedAt, finishedAt, screen, asked, askedAt };
    waiting = [...waiting.slice(1 - WAITING_MOVES), move];
    settle();
  });

  const onLoaded = quietly(() => {
    const [load] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    const screen = load ? timedScreen(new URL(load.name).pathname) : null;
    if (!load || screen === null || !measured()) return;
    hold(openFromPageLoad(load, hiddenAt !== null), screen, serverStart(load.serverTiming));
  });

  const onHidden = quietly(() => {
    if (document.visibilityState !== "hidden") return;
    hiddenAt = performance.now();
    // An answer still on its way now would be timed with the app away.
    waiting = [];
    send();
  });

  const onRecords = quietly((list: PerformanceObserverEntryList) => {
    for (const entry of list.getEntries() as PerformanceResourceTiming[]) {
      // A request that got no answer (given up for a second tap's, no network) is no record.
      if (entry.name.includes("_rsc=") && entry.responseStart > 0) answers.push(entry);
    }
    settle();
    answers.splice(0, answers.length - REMEMBERED_ANSWERS);
  });
  const observer = new PerformanceObserver((list) => onRecords(list));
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
