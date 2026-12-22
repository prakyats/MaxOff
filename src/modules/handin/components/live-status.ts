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

/** Chosen again after it was left out: the row that comes is a new one, not finished yet. */
export function unmarkFinished(taskId: string, fileKey: string): void {
  if (!finished.delete(`${taskId}|${fileKey}`)) return;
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

/**
 * The files this browser is holding back because Google takes no more for now (WORKFLOWS §5C): a
 * Files row the server reads as "Uploading" says "Waiting". Keyed `taskId|sameFileKey`.
 */
const held = new Set<string>();

export function markHeld(taskId: string, fileKey: string, on: boolean): void {
  const key = `${taskId}|${fileKey}`;
  if (held.has(key) === on) return;
  if (on) held.add(key);
  else held.delete(key);
  for (const listener of listeners) listener();
}

export function useHeld(taskId: string, fileKey: string): boolean {
  const key = `${taskId}|${fileKey}`;
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => held.has(key),
    () => false,
  );
}

/**
 * The files left out on this device while their row still reads "Uploading" (the Owner's
 * re-check, 19 Dec 2026: the row said "Uploading" for about 2 s after "Stop and leave out", until
 * the page re-read it). The row says "Left out" from the tap; a refused Leave out takes it back.
 * Keyed by the file's id.
 */
const leftOut = new Set<string>();

export function markLeftOut(fileId: string, out: boolean): void {
  if (leftOut.has(fileId) === out) return;
  if (out) leftOut.add(fileId);
  else leftOut.delete(fileId);
  for (const listener of listeners) listener();
}

export function useLeftOut(fileId: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => leftOut.has(fileId),
    () => false,
  );
}
