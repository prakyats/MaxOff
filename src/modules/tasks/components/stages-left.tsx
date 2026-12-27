"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";

/** How many stages the task's own checklist shows as open, while it is on the screen. */
const shown = new Map<string, number>();
const listeners = new Set<() => void>();

function say(taskId: string, left: number | null): void {
  if (left === null) shown.delete(taskId);
  else shown.set(taskId, left);
  for (const listener of listeners) listener();
}

function listen(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The checklist says what it shows, a tick still on its way included. */
export function useSayStagesLeft(taskId: string, left: number): void {
  useLayoutEffect(() => say(taskId, left), [taskId, left]);
  useLayoutEffect(() => () => say(taskId, null), [taskId]);
}

/**
 * In the Mark done window: how many stages aren't ticked, never which (owner, 26 Dec 2026). It stops
 * nobody. The number is the checklist's own as it stands, so a stage ticked a moment before the
 * window opens counts as ticked; `left` is what the page was sent with. Nothing when none is open.
 */
export function StagesNotTicked({ taskId, left }: { taskId: string; left: number }) {
  const open = useSyncExternalStore(
    listen,
    () => shown.get(taskId) ?? left,
    () => left,
  );
  if (open === 0) return null;
  return (
    <p className="text-attention text-sm" data-slot="stages-not-ticked">
      {open === 1 ? "1 stage not ticked" : `${open} stages not ticked`}
    </p>
  );
}
