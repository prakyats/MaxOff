"use client";

import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

/**
 * Whether this page is in front of the reader: never while it is a background tab, a minimised window
 * or an app left behind. A live update still re-reads such a page, so what it draws has not been seen.
 */
export function useInFront(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => document.visibilityState === "visible",
    () => true,
  );
}
