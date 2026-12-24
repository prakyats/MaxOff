"use client";

// Not used here: this component is in the root layout, so Next's link code comes once, with it. The root's
// not-found screen and the signed-in shell each use a link, and without this line each brought a copy of its
// own to every page (16 KB in all with the error screen's, 24 Dec 2026).
import "next/link";

import { Loader2Icon } from "lucide-react";
import { invalidateBfCache } from "next/dist/client/components/segment-cache/bfcache";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { systemClock } from "@/core/time/clock";
import {
  noteActionAnswer,
  noteScreenAnswer,
  signedOutShown,
} from "@/core/ui/connection/app-updated";
import { anySendWaiting } from "@/core/ui/delayed-sends";
import { anyEditDirty } from "@/core/ui/edit/edit-guard";
import { Button } from "@/core/ui/primitives/button";

import {
  actionEmptiesCaches,
  actionLeavesScreen,
  departure,
  isNavigationFetch,
  isRouterActionFetch,
  NAV_DONE_ATTRIBUTE,
  NAV_PENDING_ATTRIBUTE,
  NAV_READY_ATTRIBUTE,
  NAV_TARGET_ATTRIBUTE,
  NAV_TRACK_START,
  type NavDeparture,
  navigationDone,
  navStage,
  type NavStage,
  type NavTrack,
  stillArriving,
  trackBegin,
  trackCommit,
  trackFetch,
  trackSettle,
} from "./progress";
import {
  BACK_FROM_ATTRIBUTE,
  NAV_ARRIVED_EVENT,
  type NavArrival,
  TAB_ATTRIBUTE,
  TAB_HOME_ATTRIBUTE,
  TAB_TOP_ATTRIBUTE,
  VIEW_LINK_ATTRIBUTE,
} from "./attributes";
import { BackPlaces } from "./back-places";
import { noteHistoryMove, pageFreshness } from "./history-freshness";
import { noteShownAddress, writingOwnHistory } from "./history-writes";
import { holdScroll } from "./hold-scroll";
import { entryPaths } from "./entries";
import { backSteps, tabMove } from "./moves";
import { addressOf, asksForAll, createReread, REREAD_HEADERS, rereadAddress } from "./reread";
import { refreshThrough, routerRefresh } from "./router-refresh";
import {
  endOnCompletion,
  noteRouterCommitted,
  noteRouterFetchStarted,
  noteScreenFetchSettled,
} from "./screen-fetches";
import { openAllTabPrefetchGates, watchTabPrefetch } from "./tab-prefetch-gate";

/** How long a tap may go without the router starting anything before the bar stands down. */
const IDLE_CANCEL_MS = 600;
/** How long the finished bar stays full before it fades (`globals.css`). */
const DONE_MS = 300;
/** A `beforeunload` that did not unload (a `tel:` link, a download) is forgotten after this. */
const UNLOAD_GRACE_MS = 2_000;
/**
 * A screen still on its way in `main`: a route's skeleton (`loading-state`), or one the app drew
 * itself on the tap (`tap-skeleton`, a task row's: it moves the address before the router has
 * drawn anything, so the move alone is not arrival).
 */
const SKELETON = 'main :is([data-slot="loading-state"], [data-slot="tap-skeleton"])';
/** Any part of the screen still drawn as an outline: every one is made of these (`Skeleton`). */
const OUTLINE = 'main [data-slot="skeleton"]';
/** The route's wrapper: another element once the router has drawn another screen in it. */
const ROUTE = '#main > [data-slot="route"]';
/** Anything that owns the screen while open: the status line waits until it has closed. */
const OVERLAY = '[role="dialog"], [role="alertdialog"]';

/**
 * How a navigation began, or that it has landed on its address with its screen still arriving: it
 * decides what Retry repeats (§14.2 i).
 */
type Kind = "tap" | "router" | "history" | "landed";

/** Whether the app runs installed: a tab move then replaces (§14.2 c). */
function standalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as { standalone?: boolean }).standalone === true
  );
}

type NavigationLike = {
  currentEntry?: { index: number } | null;
  entries?: () => { url: string | null }[];
};

/**
 * The move a tapped link made, for loading its destination in full (§14.2 b–d, the rules in
 * `moves.ts` that the links and the head script share): a view control replaces; the back
 * control goes back as `backSteps` says (over a spent overlay entry) and otherwise replaces with
 * the parent;
 * an installed tab pushes, replaces or goes back as `tabMove` says; anything else pushes.
 */
function fullLoadMove(link: HTMLElement | null, to: string): "push" | "replace" | { back: number } {
  const navigation = (window as { navigation?: NavigationLike }).navigation;
  const index = navigation?.currentEntry?.index;
  if (link?.hasAttribute(VIEW_LINK_ATTRIBUTE)) return "replace";
  if (link?.getAttribute("data-slot") === "page-back") {
    const steps = backSteps(
      entryPaths(),
      new URL(to, location.href).pathname,
      (link.getAttribute(BACK_FROM_ATTRIBUTE) ?? "").split(" ").filter(Boolean),
    );
    return steps > 0 ? { back: steps } : "replace";
  }
  if (link?.hasAttribute(TAB_ATTRIBUTE)) {
    const bar = link.closest(`[${TAB_HOME_ATTRIBUTE}]`);
    const home = bar?.getAttribute(TAB_HOME_ATTRIBUTE) ?? "";
    const below = index !== undefined && index > 0 ? navigation?.entries?.()[index - 1] : null;
    const move = tabMove({
      href: new URL(to, location.href).pathname,
      pathname: location.pathname,
      home,
      topLevel: (bar?.getAttribute(TAB_TOP_ATTRIBUTE) ?? "").split(" "),
      standalone: standalone(),
      pushedFromHome: Boolean(below?.url && new URL(below.url).pathname === home),
    });
    if (move === "back") return { back: 1 };
    if (move === "replace") return move;
  }
  return "push";
}

/** The page's address without its hash: a hash-only change is not a navigation. */
function here(): string {
  return location.pathname + location.search;
}

/**
 * The bar itself: a plain element, in the root layout's server HTML, so the CSS on
 * `html[data-nav-pending]` draws it on a tap before anything has hydrated (§14.2 i).
 */
export function NavProgressBar() {
  return <div data-slot="nav-progress-bar" aria-hidden />;
}

/**
 * What drives the bar (ARCHITECTURE §14.2 i, owner 2026-09-28 and 2026-09-29), mounted once in the
 * root layout, **outside any `<Suspense>`** and before the app's shell in the tree: it hydrates
 * with the shell, so it is listening (`data-nav-ready`) before a tab or link can take a tap. Inside
 * a boundary it hydrated after the shell (React hydrates a boundary the server already filled at
 * its lowest priority), and a tap on an already hydrated tab in that window sent a router fetch
 * nobody counted: the bar stood down after `IDLE_CANCEL_MS` with the fetch still on its way, so
 * neither "Still loading" nor Retry ever came (CI run 37904970460, `tap-feedback.spec:313`). It
 * reads no address through Next's hooks (`useSearchParams` would need the boundary): the address
 * shown is the last one written or restored in history, which the wrappers below see.
 *
 * - **starts** it for navigations no tap started: any router fetch for another screen
 *   (`router.push`/`replace`, a redirect), by watching `fetch`, and back or forward to **another
 *   address** (`popstate`). Closing a sheet or dialog is a history move back to the same address,
 *   so it never starts the bar;
 * - **finishes** it once the address has changed and no skeleton (`SKELETON`) is left in `main`,
 *   or at most `NAV_SETTLE_MS` after the destination's fetch has answered (a section that loads
 *   on its own may keep a skeleton); a fetch that ends without an address change
 *   finishes it too when it was a refresh, or once the router has committed after it or it
 *   failed (`navigationDone`: the router acted on the answer and stayed, so the bar always ends);
 * - **stands down** quietly when a tap turns out not to navigate (the unsaved-changes guard held
 *   it): nothing started within `IDLE_CANCEL_MS`. A page that is really unloading is left alone,
 *   and a `beforeunload` that did not unload is forgotten after `UNLOAD_GRACE_MS`;
 * - after 8 s shows one quiet line, "Still loading" with **Retry**: the tapped link clicked again
 *   (the same move, no extra history entry), or, for a back or forward, the screen it reached
 *   asked for again; after 25 s Retry loads the destination in full with the same move
 *   (`fullLoadMove`). Never while a dialog or sheet is open, never a layer, never a history entry;
 * - **the line comes after the bar has gone too**, at the same 8 s, while the new screen still
 *   waits for its answer (`follow`, v7.0): the router has most outlines ready and moves to them at
 *   once, which ends the bar, and on a weak signal the outline then just stayed. Only the line:
 *   `data-nav-pending` means the router is moving, and what waits for that to end is not kept.
 */
export function NavProgress() {
  const router = useRouter();
  const [stage, setStage] = useState<NavStage | null>(null);
  const destination = useRef<string | null>(null);
  const kind = useRef<Kind>("tap");

  useEffect(() => {
    const html = document.documentElement;
    // The address the app is showing: the last one written to history (the router's commits and
    // the app's own view addresses both go through the wrappers below) or restored by a back or
    // forward. At a `popstate` it is still the address before the move, so a move to the same
    // address (an overlay closing) is told apart.
    let shown = here();
    const showing = (address: string) => {
      shown = address;
      noteShownAddress(address);
    };
    showing(shown);
    let startedAt = 0;
    let from = "";
    let movedAt = 0;
    let settledAt = 0;
    // The router's counted fetches and commits for the navigation under way (`NavTrack`): when
    // they end it is `navigationDone`'s rule.
    let track: NavTrack = NAV_TRACK_START;
    // The router's latest fetch for a screen, until its answer is in to its last byte (`stillArriving`).
    let asked: { at: number } | null = null;
    // The screen the navigation left, as it was drawn then (`ROUTE`).
    let left: Element | null = null;
    // For `NavArrival`: the move as the person made it, and the router's last request for a screen
    // (a tap's own goes out before its move begins).
    let leaving: NavDeparture | null = null;
    let lastAsked = "";
    let lastAskedAt = 0;
    let unloading = false;
    let unloadTimer = 0;
    let doneTimer = 0;
    let frame = 0;
    let ticker = 0;

    const pending = () => html.hasAttribute(NAV_PENDING_ATTRIBUTE);
    const now = () => systemClock().getTime();
    // How old each screen is, for a back or forward (`history-freshness.ts`), and where each was
    // left, for the back to it (`back-places.ts`).
    const freshness = pageFreshness(now());
    const places = new BackPlaces();
    let letGoOfPlace = () => {};
    let commits = 0;

    // The screen read again, its answer first (`reread.ts`): in the place of the router's `refresh`.
    const realFetch = window.fetch;
    let actions = 0;
    let afterActions: (() => void)[] = [];
    const reread = createReread({
      address: here,
      now,
      move: () =>
        pending() && here() === from
          ? { since: startedAt, there: false }
          : asked && { since: asked.at, there: true },
      ask: (address, signal) =>
        realFetch(rereadAddress(address), { headers: REREAD_HEADERS, signal }),
      refresh: routerRefresh,
      afterActions: (run) => {
        if (actions === 0) run();
        else afterActions.push(run);
      },
      forgetScreens: () => {
        invalidateBfCache();
        freshness.emptied(now());
      },
      ended: noteScreenFetchSettled,
      waits: () => anySendWaiting() || anyEditDirty() || signedOutShown(),
      onShow: () => document.visibilityState === "visible",
      later: (ms, run) => {
        const timer = window.setTimeout(run, ms);
        return () => window.clearTimeout(timer);
      },
    });

    const clear = () => {
      window.cancelAnimationFrame(frame);
      window.clearInterval(ticker);
      for (const link of document.querySelectorAll(`[${NAV_TARGET_ATTRIBUTE}]`)) {
        link.removeAttribute(NAV_TARGET_ATTRIBUTE);
      }
      html.removeAttribute(NAV_PENDING_ATTRIBUTE);
      destination.current = null;
      leaving = null;
      setStage(null);
      reread.next();
    };

    const finish = () => {
      if (!pending()) return;
      const move = leaving;
      clear();
      html.setAttribute(NAV_DONE_ATTRIBUTE, "");
      window.clearTimeout(doneTimer);
      doneTimer = window.setTimeout(() => html.removeAttribute(NAV_DONE_ATTRIBUTE), DONE_MS);
      if (!move) return;
      const detail: NavArrival = { ...move, asked: lastAsked, askedAt: lastAskedAt };
      window.dispatchEvent(new CustomEvent(NAV_ARRIVED_EVENT, { detail }));
    };

    // The slow line's turn, by the time since the tap.
    const sayHowLong = () => {
      const next = navStage(now() - startedAt);
      const covered = document.querySelector(OVERLAY) !== null;
      setStage(next === "working" || covered ? null : next);
    };

    // The router is done moving and the screen's answer is still coming in: only the line is left
    // to say so, until the screen is whole.
    const follow = () => {
      if (asked === null) return;
      kind.current = "landed";
      ticker = window.setInterval(() => {
        const arriving = stillArriving({
          answering: asked !== null,
          outlined: document.querySelector(OUTLINE) !== null,
          unchanged: document.querySelector(ROUTE) === left,
        });
        if (arriving) {
          sayHowLong();
          return;
        }
        window.clearInterval(ticker);
        setStage(null);
      }, 500);
    };

    // One loop per navigation: arrival, standing down, and the slow line.
    const watch = () => {
      window.cancelAnimationFrame(frame);
      window.clearInterval(ticker);
      const check = () => {
        if (!pending()) return;
        const t = now();
        const moved = here() !== from;
        if (moved && !movedAt) movedAt = t;
        const done = navigationDone({
          moved,
          skeleton: document.querySelector(SKELETON) !== null,
          track,
          unloading,
          sinceAnswered: settledAt ? t - settledAt : 0,
          sinceMoved: movedAt ? t - movedAt : 0,
        });
        if (done) {
          finish();
          follow();
          return;
        }
        const quiet = track.inFlight.length === 0 && !track.fetched;
        if (!moved && quiet && !unloading && t - startedAt > IDLE_CANCEL_MS) {
          clear();
          return;
        }
        frame = window.requestAnimationFrame(check);
      };
      frame = window.requestAnimationFrame(check);
      ticker = window.setInterval(sayHowLong, 500);
    };

    // A navigation begins (a tap marked the document already, or the router started one).
    const begin = (to: string | null, how: Kind, origin: string = here()) => {
      window.clearTimeout(doneTimer);
      html.removeAttribute(NAV_DONE_ATTRIBUTE);
      if (!pending()) html.setAttribute(NAV_PENDING_ATTRIBUTE, String(now()));
      startedAt = Number(html.getAttribute(NAV_PENDING_ATTRIBUTE)) || now();
      const history = how === "history";
      leaving = departure(leaving, {
        to: to === null ? null : new URL(to, location.href).href,
        from: origin,
        // A back during another move is a move of its own, though the bar carries on.
        tappedAt: history ? now() : startedAt,
        history,
      });
      // A back or forward has already changed the address: it is measured from where it left.
      from = origin;
      kind.current = how;
      // A tap's own router fetch went out before this (`headingElsewhere`): it still counts.
      track = trackBegin(track, origin);
      // One from before the tap, or still out at a back, is for a screen nobody waits for now.
      if (asked && (how === "history" || asked.at < startedAt)) asked = null;
      left = document.querySelector(ROUTE);
      movedAt = 0;
      settledAt = 0;
      if (to) destination.current = to;
      reread.moving();
      watch();
      // Rows waiting for a tab's prefetch never wait past a navigation (`tab-prefetch-gate.ts`).
      openAllTabPrefetchGates("navigation");
    };

    // A tap before hydration may already have started one: carry on from its start time.
    if (pending()) {
      const target = document.querySelector(`[${NAV_TARGET_ATTRIBUTE}]`);
      begin(target?.getAttribute(NAV_TARGET_ATTRIBUTE) ?? null, "tap");
    }

    // The page a back has just left behind while it was still on its way (`leftBehind`).
    let abandoned: string | null = null;

    // Taps: the head script marks the document in the capture phase; pick it up after the
    // app's own handlers have run (bubble phase on window, the last to hear the click).
    const onClick = () => {
      abandoned = null;
      if (!pending()) return;
      const target = document.querySelector(`[${NAV_TARGET_ATTRIBUTE}]`);
      begin(target?.getAttribute(NAV_TARGET_ATTRIBUTE) ?? null, "tap");
    };
    // Back or forward: only a move to another address is a navigation. Closing a sheet or a
    // dialog goes back to the entry beneath at the same address (§14.2 a).
    const onPopState = () => {
      const from = shown;
      showing(here());
      if (shown === from) return;
      if (kind.current !== "history") {
        const to = pending() ? destination.current : null;
        abandoned = to === null ? null : addressOf(new URL(to, location.href));
      }
      begin(shown, "history", from);
      noteHistoryMove(shown);
      letGoOfPlace();
      const place = places.take(shown);
      const drawnBefore = commits;
      // Not on the screen being left, which stays on the glass until the router draws the next.
      if (place) letGoOfPlace = holdScroll(place, undefined, () => commits > drawnBefore);
    };
    const onUnload = () => {
      unloading = true;
      window.clearTimeout(unloadTimer);
      unloadTimer = window.setTimeout(() => {
        unloading = false;
      }, UNLOAD_GRACE_MS);
    };

    // Router fetches: `router.push`/`replace`, redirects and refreshes reach the server here.
    const patched: typeof window.fetch = (input, init) => {
      const request = input instanceof Request ? input : null;
      const method = init?.method ?? request?.method ?? "GET";
      const headers = new Headers(init?.headers ?? request?.headers);
      // Today's task rows wait for the bar's loading prefetches to leave (`tab-prefetch-gate.ts`):
      // seen here, even when the service worker answers them from its cache.
      if (headers.get("next-router-prefetch") === "1") {
        const prefetched = new URL(request?.url ?? String(input), location.href).pathname;
        return watchTabPrefetch(prefetched, headers, () => realFetch(input, init));
      }
      // Every router fetch, an action's answer too, holds a view's address until it completes
      // (`view-address.ts`).
      if (isRouterActionFetch(method, headers)) {
        const answer = realFetch(input, init);
        const askedAt = now();
        // A revalidating answer re-draws this screen and empties the router's history cache.
        let changed = false;
        answer.then(
          (response) => {
            noteActionAnswer(response.status);
            if (!actionEmptiesCaches(response.headers)) return;
            changed = true;
            reread.changed();
            const at = now();
            freshness.emptied(at);
            freshness.fetched(here(), at);
          },
          () => {},
        );
        const ended = noteRouterFetchStarted();
        actions += 1;
        const over = (whole: boolean) => {
          actions -= 1;
          if (changed) reread.answered(askedAt, whole);
          if (actions > 0) return;
          const waiting = afterActions;
          afterActions = [];
          for (const run of waiting) run();
        };
        const leaves = (response: Response) => actionLeavesScreen(response.headers);
        endOnCompletion(answer, ended, "action", leaves, over);
        return answer;
      }
      if (!isNavigationFetch(method, headers)) return realFetch(input, init);
      const url = new URL(request?.url ?? String(input), location.href);
      const to = addressOf(url);
      // Every screen fetch reports when it has answered (pull-to-refresh waits on its own).
      const reported = (response: Promise<Response>) => {
        response.then(
          () => noteScreenFetchSettled(to),
          () => noteScreenFetchSettled(to, "failed"),
        );
        return response;
      };
      const all = asksForAll(headers);
      const given = all ? reread.take(to) : null;
      // The whole screen, asked for by the router itself: one at a time.
      if (all && !given) reread.aside();
      const mine = { at: now() };
      const send = () => {
        const answer = given ? Promise.resolve(given.answer) : realFetch(input, init);
        answer.then(noteScreenAnswer, () => {});
        const ended = noteRouterFetchStarted();
        endOnCompletion(answer, () => {
          ended();
          if (asked !== mine) return;
          asked = null;
          reread.next();
        });
        return answer;
      };
      // The screen's data is as of now, or as of when it was asked for; a refresh of the screen you are
      // on (refresh on return, pull-to-refresh) has also emptied the router's history cache.
      const refreshing = !pending() && to === here();
      const fetchedAt = given?.askedAt ?? now();
      if (given || refreshing) freshness.emptied(fetchedAt);
      freshness.fetched(to, fetchedAt);
      // A refresh is not a navigation: no bar for it unless a tap already started one.
      if (refreshing) {
        if (!given) asked = mine;
        return reported(send());
      }
      if (!pending()) begin(to, "router");
      else if (!destination.current) destination.current = to;
      track = trackFetch(track, to, from);
      const settle = (failed: boolean) => {
        track = trackSettle(track, to, failed);
        settledAt = now();
      };
      if (!given) {
        lastAsked = url.href;
        lastAskedAt = mine.at;
      }
      asked = mine;
      return reported(
        send().then(
          (response) => {
            settle(false);
            return response;
          },
          (error: unknown) => {
            settle(true);
            throw error;
          },
        ),
      );
    };
    window.fetch = patched;

    // The router's commits: Next writes its own entry (`__NA`) on each one; the app's own writes
    // say so (`history-writes.ts`). An action's answer is only done once committed
    // (`endOnCompletion`).
    const realPush = window.history.pushState;
    const realReplace = window.history.replaceState;
    const committing = (data: unknown) =>
      !writingOwnHistory() && typeof data === "object" && data !== null && "__NA" in data;
    const committed = () => {
      reread.drawn();
      commits += 1;
      abandoned = null;
      track = trackCommit(track);
      noteRouterCommitted();
    };
    // The browser already stands on another entry than the one the app knows: a back has landed
    // there, and its `popstate` (a task of its own) is still to come. What the router draws now is
    // the screen of the back before it, and its address, written here, would take this entry's
    // place: the second back did nothing, and its screen was gone from the history (v7.0,
    // `back-gesture.spec`). So it is left out: the `popstate` brings the right screen.
    let listening = true;
    const late = (data: unknown) => listening && committing(data) && here() !== shown;
    // A page is tapped and left again with Back before it was drawn. The router may have been
    // drawing it already: it finishes that first, and its address, pushed here, would be a step on
    // top of the one the back has just reached, so a later back seemed to do nothing (v7.0,
    // `back-gesture.spec`). The screen of the back is what it draws next. A tap ends this: the same
    // page may be opened again at once.
    const leftBehind = (data: unknown, url?: string | URL | null) =>
      abandoned !== null &&
      committing(data) &&
      Boolean(url) &&
      addressOf(new URL(url ?? "", location.href)) === abandoned;
    const pushState: History["pushState"] = function (this: History, data, unused, url) {
      if (late(data) || leftBehind(data, url)) {
        committed();
        return;
      }
      // Read before the push, and only for one that may leave the screen (a layer's entry names no
      // address): the router pushes just before it draws the next screen, shorter as a rule.
      const y = url ? window.scrollY : 0;
      const before = shown;
      realPush.call(this, data, unused, url);
      showing(here());
      if (shown !== before) {
        letGoOfPlace();
        places.pushed(before, y, shown);
      }
      if (committing(data)) committed();
    };
    const replaceState: History["replaceState"] = function (this: History, data, unused, url) {
      if (late(data)) {
        committed();
        return;
      }
      const before = shown;
      realReplace.call(this, data, unused, url);
      showing(here());
      if (shown !== before) letGoOfPlace();
      if (committing(data)) committed();
    };
    window.history.pushState = pushState;
    window.history.replaceState = replaceState;

    const routersOwnAgain = refreshThrough(reread.ask);

    window.addEventListener("online", reread.signalBack);
    document.addEventListener("visibilitychange", reread.signalBack);
    window.addEventListener("click", onClick);
    window.addEventListener("popstate", onPopState);
    window.addEventListener("beforeunload", onUnload);
    html.setAttribute(NAV_READY_ATTRIBUTE, "");
    return () => {
      listening = false;
      routersOwnAgain();
      reread.stop();
      window.removeEventListener("online", reread.signalBack);
      document.removeEventListener("visibilitychange", reread.signalBack);
      letGoOfPlace();
      html.removeAttribute(NAV_READY_ATTRIBUTE);
      if (window.fetch === patched) window.fetch = realFetch;
      if (window.history.pushState === pushState) window.history.pushState = realPush;
      if (window.history.replaceState === replaceState) window.history.replaceState = realReplace;
      window.removeEventListener("click", onClick);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("beforeunload", onUnload);
      window.cancelAnimationFrame(frame);
      window.clearInterval(ticker);
      window.clearTimeout(doneTimer);
      window.clearTimeout(unloadTimer);
    };
  }, []);

  const retry = () => {
    const to = destination.current;
    const link = document.querySelector<HTMLElement>(`[${NAV_TARGET_ATTRIBUTE}]`);
    // A back or forward (a `popstate`) already stands on its address, and so does a move that has
    // landed: repeating it would go one level further (or nowhere), so the screen there is asked
    // for again (at 25 s, loaded in full) instead.
    if (kind.current === "history" || kind.current === "landed") {
      if (stage === "stuck") window.location.reload();
      else router.refresh();
      return;
    }
    // Long past hope for the router: the destination, loaded in full, with the same move the
    // tap made (`fullLoadMove`, the app's own rules), so the back stack stays as it would be.
    if (stage === "stuck" && to) {
      const move = fullLoadMove(link, to);
      if (typeof move === "object") window.history.go(-move.back);
      else if (move === "replace") window.location.replace(to);
      else window.location.assign(to);
      return;
    }
    // The same move again: the tapped link knows whether it pushes, replaces or goes back.
    if (link?.isConnected) link.click();
    else if (to) router.push(to);
  };

  if (!stage) return null;
  return (
    <div
      data-slot="nav-progress-status"
      role="status"
      className="bg-background/95 text-muted-foreground ring-border fixed top-[calc(var(--app-safe-top)+0.375rem)] left-1/2 z-[60] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-1.5 rounded-full py-1 pr-1 pl-2.5 text-xs shadow-sm ring-1 backdrop-blur"
    >
      <Loader2Icon className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
      <span>Still loading</span>
      {/* Quiet: underlined text, not a boxed button (it isn't a commit); the shell's 44px minimum
          for buttons gives it its tap area on a phone, the negative margin keeps the line small.
          The shared `Button` on purpose: it keeps `Button` in the root layout's chunk, so pages
          reuse it instead of each bundling a copy (the first-load budget, `pnpm budget`). */}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        data-slot="nav-retry"
        onClick={retry}
        className="-my-3 underline underline-offset-2"
      >
        Retry
      </Button>
    </div>
  );
}
