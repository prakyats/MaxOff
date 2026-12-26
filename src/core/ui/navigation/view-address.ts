import { ownHistoryWrite } from "./history-writes";
import { NAV_PENDING_ATTRIBUTE } from "./progress";
import { routerFetchesInFlight, whenRouterFetchesIdle } from "./screen-fetches";

/**
 * The one way a view control writes its view to the address (ARCHITECTURE §14.2 d): a replace,
 * never a push, so one back leaves the screen whatever was chosen, and a refresh or a shared link
 * keeps the view.
 *
 * **Held while the router is fetching** (found 2026-10-02, main CI on v1.3.1): Next turns an
 * address replaced by hand (`history.replaceState`) into a router "restore". One that lands while
 * a refresh of the screen is in flight (Realtime, refresh on return, pull to refresh, an action's
 * answer) leaves the refresh answering for a screen that has moved on; Next takes that for a tree
 * mismatch and loads the address in full (`dispatchRetryDueToTreeMismatch` →
 * `completeHardNavigation`, next 16.3.5–16.3.8). So the view changes on the tap, always (the
 * caller's own state), and only the address waits: it is written as soon as no router fetch is in
 * flight, on that fetch's own completion, success or failure, never after a timer. Two switches
 * during one refresh write only the last.
 *
 * **It belongs to the address it was chosen on.** The waiting address is written only while no move
 * is under way: a move's reads are over before the router stands on its address, and an address
 * written between the two took the person back to the screen they had just left (26 Dec 2026: a
 * day tapped, then a task, while the calendar was read again). A move that adds an entry takes the
 * waiting address with it, onto the entry it leaves (`takeViewAddress`), so back finds the view as
 * it was. Any other move that changes the address drops it, one on the same screen too (the
 * calendar's Month, a project's next cycle): written over that, it undid the later choice at the
 * next refresh.
 */

/** The waiting address, and the one it was chosen on. */
let pending: { at: string; href: string } | null = null;

/** The address as it stands, path and query (a hash is only a place on the screen). */
function standing(): string {
  return window.location.pathname + window.location.search;
}

function write(): void {
  const next = pending;
  pending = null;
  if (next?.at !== standing()) return;
  // The one hand-written address in the app (lint forbids it everywhere else).
  ownHistoryWrite(() =>
    // eslint-disable-next-line no-restricted-syntax -- the shared, held view-address write
    window.history.replaceState(null, "", next.href),
  );
}

/** Whether a navigation is under way: marked on the tap, and until it has ended or stood down. */
function moving(): boolean {
  return document.documentElement.hasAttribute(NAV_PENDING_ATTRIBUTE);
}

let watching = false;

/**
 * Runs `listener` once the move under way is over. The mark itself is watched, not `NavProgress`:
 * the head script takes it away as well (`letLinkGo`, `pre-hydration.ts`).
 */
function whenMoveOver(listener: () => void): void {
  if (watching) return;
  watching = true;
  const watch = new MutationObserver(() => {
    if (moving()) return;
    watch.disconnect();
    watching = false;
    listener();
  });
  watch.observe(document.documentElement, { attributeFilter: [NAV_PENDING_ATTRIBUTE] });
}

/** Writes once the router neither reads nor moves. */
function writeWhenStill(): void {
  if (moving()) whenMoveOver(() => whenRouterFetchesIdle(writeWhenStill));
  else write();
}

/** Replaces the address with `href` (same pathname, the view in its query) once it is safe. */
export function replaceViewAddress(href: string): void {
  const waiting = pending !== null;
  pending = { at: standing(), href };
  if (waiting) return;
  if (routerFetchesInFlight()) whenRouterFetchesIdle(writeWhenStill);
  else write();
}

/**
 * The waiting address of the screen being left, for its own entry: `NavProgress` writes it there
 * just before the router adds the next one. None when nothing waits.
 */
export function takeViewAddress(): string | null {
  const next = pending;
  pending = null;
  return next?.at === standing() ? next.href : null;
}

/** Forgets a waiting address: the same screen's view now goes through the router. */
export function dropViewAddress(): void {
  pending = null;
}

/** Whether a view's address is waiting to be written (for the e2e checks and tests). */
export function viewAddressWaiting(): boolean {
  return pending !== null;
}

/** Tests only: nothing waiting. */
export function resetViewAddress(): void {
  pending = null;
  watching = false;
}
