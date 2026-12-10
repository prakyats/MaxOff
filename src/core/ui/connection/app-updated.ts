"use client";

import { useSyncExternalStore } from "react";

/**
 * "MaxOff was updated" (version skew, `core/ui/action/stale-deploy.ts`): set once this tab has
 * seen that the server runs a newer build, by a failed action, a failed chunk load or the
 * deployment check on return. It only ever turns on: a reload is what clears it.
 */
let updated = false;
const listeners = new Set<() => void>();

export function announceAppUpdated(): void {
  if (updated) return;
  updated = true;
  for (const listener of listeners) listener();
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

export function useAppUpdated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => updated,
    () => false,
  );
}
