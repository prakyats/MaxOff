"use client";

import { useSyncExternalStore } from "react";

/** Where the Soft look shows: the same rule as `soft.css` and the `soft:` variant. */
export const SOFT_QUERY = "(width > 48rem) and (hover: hover) and (pointer: fine)";

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(SOFT_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * Whether this screen shows the Soft look (a laptop), for the few parts that are built another way in
 * it and not only coloured. False on the server and until hydration: read it only in what opens later.
 */
export function useSoftLook(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => document.documentElement.dataset.look === "soft" && window.matchMedia(SOFT_QUERY).matches,
    () => false,
  );
}
