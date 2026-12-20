"use client";

import { useSyncExternalStore } from "react";

import { isStaleDeployError } from "@/core/ui/action/stale-deploy";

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

/**
 * For a caught failure that would otherwise go quiet (a lazy part's import whose fallback stays
 * on screen): when it is a stale-deploy error (a chunk the new deployment no longer serves), the
 * notice turns on instead of the part silently never arriving (fix-startup-crash, 20 Dec 2026).
 * Any other failure stays quiet, as before. Never reloads by itself (owner, 8 Dec 2026).
 */
export function announceIfStale(error: unknown): void {
  if (isStaleDeployError(error)) announceAppUpdated();
}

/** Whether this tab has seen a newer build (the hook's snapshot). */
export function appUpdatedNow(): boolean {
  return updated;
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

export function useAppUpdated(): boolean {
  return useSyncExternalStore(subscribe, appUpdatedNow, () => false);
}
