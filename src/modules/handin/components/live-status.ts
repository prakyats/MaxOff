"use client";

import { useSyncExternalStore } from "react";

/**
 * The files this browser has just finished sending, so a Files row the server still reads as
 * "Uploading" says "In Drive" at once, as the counter does (owner's walk, 18 Dec 2026: a row
 * stayed "Uploading" after "2 of 2 in Drive"). Kept apart from the add area so the card reads it
 * without loading the upload engine. Keyed `taskId|sameFileKey`.
 */
const finished = new Set<string>();
const listeners = new Set<() => void>();

export function markFinished(taskId: string, fileKey: string): void {
  const key = `${taskId}|${fileKey}`;
  if (finished.has(key)) return;
  finished.add(key);
  for (const listener of listeners) listener();
}

export function useFinished(taskId: string, fileKey: string): boolean {
  const key = `${taskId}|${fileKey}`;
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => finished.has(key),
    () => false,
  );
}
