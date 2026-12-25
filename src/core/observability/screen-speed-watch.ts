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
  timedScreen,
} from "./screen-speed";

/** The router's answers remembered: a screen's own is among the last few, its prefetches too. */
export const REMEMBERED_ANSWERS = 120;
/** Moves waiting for their answer's record: more than this and the oldest never came. */
const WAITING_MOVES = 10;
/**
 * A phone held upright: touch, at the phone's layout (under Tailwind's `md`). A laptop on the
 * office's Wi-Fi opens screens on other terms, and a day with more of them would read as faster.
 */
const PHONE_QUERY = "(pointer: coarse) and (max-width: 767.98px)";
/** A laptop, whatever the width of its window: a mouse or a trackpad. A tablet is neither, and not timed. */
const LAPTOP_QUERY = "(hover: hover) and (pointer: fine)";

/** The two kinds of device that are timed, always apart. */
export type SpeedDevice = "phone" | "laptop";

/** One screen a phone or a laptop opened: which, how, on what kind of server, and how long it took. */
export type Opening = ScreenOpen & { screen: string; server: ServerStart; device: SpeedDevice };
/**
 * A move whose answer the browser has not recorded yet (it does once the answer is complete), with
 * the request it waits for: its full address, and when it was sent, on the browser's clock.
 */
type Waiting = Move & { screen: string; asked: string; askedAt: number };

/**
 * What becomes of the openings: Sentry's two metrics (`screen-speed-sdk.ts`) or MaxOff's own count
 * (`app-speed.ts`). Each listens for itself, so neither depends on the other.
 */
export interface OpeningsTaker {
  /** An opening, as it is timed. */
  take(opening: Opening): void;
  /** The app is being put away: now is when to send, never while a screen may be opening. */
  putAway(): void;
}

/** What is timed: the signed-in app, never the sign-in pages, nor the public upload page. */
function timedDevice(): SpeedDevice | null {
  if (document.querySelector('[data-slot="app-shell"]') === null) return null;
  if (window.matchMedia(PHONE_QUERY).matches) return "phone";
  return window.matchMedia(LAPTOP_QUERY).matches ? "laptop" : null;
}

/** Nothing here may reach the app: a browser that surprises the measure loses a time, not a tap. */
export function quietly<Args extends unknown[]>(
  run: (...args: Args) => void,
): (...args: Args) => void {
  return (...args) => {
    try {
      run(...args);
    } catch {
      // That time is lost.
    }
  };
}

/**
 * Listens for the screens a phone or a laptop opens (`screen-speed.ts` says what is timed). It arrives after
 * the page, so the first load carries none of it, and it only listens: `NavProgress` says when a
 * move ended (`NAV_ARRIVED_EVENT`), and the browser keeps its own record of the page load and of
 * the router's answers. Everything is timed on the browser's one clock (`performance.now()`),
 * never against the wall clock's: the two part while a phone sleeps.
 *
 * Returns a stop.
 */
export function watchOpenings(taker: OpeningsTaker): () => void {
  let waiting: Waiting[] = [];
  /** The router's latest answers, oldest first. */
  const answers: PerformanceResourceTiming[] = [];
  /** When the app was last put away, or null if it never was. */
  let hiddenAt = document.visibilityState === "hidden" ? performance.now() : null;

  const take = quietly((opening: Opening) => taker.take(opening));
  const putAway = quietly(() => taker.putAway());

  const hold = (open: ScreenOpen | null, screen: string, server: ServerStart) => {
    const device = timedDevice();
    if (open !== null && device !== null) take({ ...open, screen, server, device });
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
    if ((hiddenAt !== null && hiddenAt >= tappedAt) || timedDevice() === null) return;
    const move = { tappedAt, finishedAt, screen, asked, askedAt };
    waiting = [...waiting.slice(1 - WAITING_MOVES), move];
    settle();
  });

  const onLoaded = quietly(() => {
    const [load] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    const screen = load ? timedScreen(new URL(load.name).pathname) : null;
    if (!load || screen === null) return;
    hold(openFromPageLoad(load, hiddenAt !== null), screen, serverStart(load.serverTiming));
  });

  const onHidden = quietly(() => {
    if (document.visibilityState !== "hidden") return;
    hiddenAt = performance.now();
    // An answer still on its way now would be timed with the app away.
    waiting = [];
    putAway();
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
  window.addEventListener("pagehide", putAway);
  window.addEventListener(NAV_ARRIVED_EVENT, onArrived);
  // An early error can bring the SDK in before the page has finished loading.
  if (document.readyState === "complete") onLoaded();
  else window.addEventListener("load", onLoaded, { once: true });

  return () => {
    observer.disconnect();
    document.removeEventListener("visibilitychange", onHidden);
    window.removeEventListener("pagehide", putAway);
    window.removeEventListener(NAV_ARRIVED_EVENT, onArrived);
    window.removeEventListener("load", onLoaded);
  };
}
