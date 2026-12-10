"use client";

import { useSyncExternalStore } from "react";

/**
 * Today's task rows prefetch after the bar's (fix-bar-prefetch-first, 3 Dec 2026). The router
 * builds a prefetch's request tree when it sends it, and marks "refetch" on the first segment
 * still empty: a task row's `/tasks/<id>` sent first holds the `tasks` segment, and the bar's
 * `/tasks` then goes with `(list)` marked instead (form A, not B). The service worker keys a kept
 * skeleton by that tree (`public/sw.js` `shellKey`), so a cold reopen whose order differed missed
 * it. A row that waits for a tab (`useTabPrefetchLeft`) prefetches once that tab's loading-boundary
 * prefetch has left (`nav-progress.tsx` sees it go), so the bar's form is always B.
 *
 * The gate never stays shut: an href nobody expects is open, and every gate opens on the first
 * touch or key, on a navigation, offline, with data saver on, or when the tab's route tree fails.
 * Once open, a gate stays open for the document.
 */

const expected = new Set<string>();
const left = new Set<string>();
/** What opened every gate, if anything has (null while each waits on its own tab). */
let allOpenedBy: string | null = null;
let watching = false;
const listeners = new Set<() => void>();

function changed(): void {
  for (const listener of listeners) listener();
}

function isOpen(href: string): boolean {
  return allOpenedBy !== null || !expected.has(href) || left.has(href);
}

/** Every gate opens for good; the first `reason` is kept (`tabPrefetchGatesOpenedBy`). */
export function openAllTabPrefetchGates(reason: string): void {
  if (allOpenedBy !== null) return;
  allOpenedBy = reason;
  changed();
}

/** What opened every gate (null: nothing yet), for the tests. */
export function tabPrefetchGatesOpenedBy(): string | null {
  return allOpenedBy;
}

function watch(): void {
  if (watching || typeof window === "undefined") return;
  watching = true;
  if (navigator.onLine === false) openAllTabPrefetchGates("offline");
  const options = { capture: true, once: true } as const;
  window.addEventListener("pointerdown", () => openAllTabPrefetchGates("pointerdown"), options);
  window.addEventListener("keydown", () => openAllTabPrefetchGates("keydown"), options);
  window.addEventListener("offline", () => openAllTabPrefetchGates("offline"), options);
  window.addEventListener("pagehide", () => openAllTabPrefetchGates("navigation"), options);
}

/** The shell is about to prefetch `href` (`usePrefetchTabs`): rows waiting for it hold back. */
export function expectTabPrefetch(href: string): void {
  watch();
  if (expected.has(href)) return;
  expected.add(href);
  if (!isOpen(href)) changed();
}

/** A loading-boundary prefetch of `pathname` left (or its route tree failed): its gate opens. */
export function noteLoadingPrefetch(pathname: string): void {
  if (left.has(pathname)) return;
  left.add(pathname);
  if (expected.has(pathname) && allOpenedBy === null) changed();
}

/**
 * A router prefetch leaving (`nav-progress.tsx`'s fetch wrapper), sent by `send`. Its request tree
 * was built before it was sent, so a loading-boundary prefetch (a state tree, no segment) seen
 * here has fixed its form: its gate opens at once. A route tree (`/_tree`) that fails sends no
 * loading prefetch after it, so its gate opens then.
 */
export function watchTabPrefetch(
  pathname: string,
  headers: Headers,
  send: () => Promise<Response>,
): Promise<Response> {
  const segment = headers.get("next-router-segment-prefetch");
  if (segment === null && headers.has("next-router-state-tree")) noteLoadingPrefetch(pathname);
  const answer = send();
  if (segment === "/_tree") {
    answer.then(
      (response) => {
        if (!response.ok) noteLoadingPrefetch(pathname);
      },
      () => noteLoadingPrefetch(pathname),
    );
  }
  return answer;
}

/** Hears every gate that opens (the hook's subscription). */
export function onTabPrefetchGates(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const noSubscribe = () => () => {};
const yes = () => true;

/**
 * Whether `href`'s gate is open, for a link's `prefetch`: false on the server and at hydration.
 * No `href` (a link that waits for nothing) is always open, and never re-renders for it.
 */
export function useTabPrefetchLeft(href: string | undefined): boolean {
  return useSyncExternalStore(
    href === undefined ? noSubscribe : onTabPrefetchGates,
    href === undefined ? yes : () => isOpen(href),
    href === undefined ? yes : () => false,
  );
}

/** The gate as it is now, for the unit tests. */
export function tabPrefetchOpen(href: string): boolean {
  return isOpen(href);
}
