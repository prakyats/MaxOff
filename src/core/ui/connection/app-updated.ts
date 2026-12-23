"use client";

import { useSyncExternalStore } from "react";

import { SIGNED_OUT_STATUS } from "@/core/auth/signed-out";

/**
 * What the notice at the top says (`AppUpdatedNotice`), set by whoever learns it:
 * - `updated`: this tab has seen that the server runs a newer build (version skew,
 *   `core/ui/action/stale-deploy.ts`), by a failed action, a failed chunk load or the deployment
 *   check on return. It only ever turns on: a reload is what clears it.
 * - `signed-out`: a tap was answered "signed out" (`noteActionAnswer`). A tap that works again,
 *   after signing in from another tab, clears it.
 */
export type AppNotice = "updated" | "signed-out";

let notice: AppNotice | null = null;
const listeners = new Set<() => void>();

function set(next: AppNotice | null): void {
  if (notice === next || notice === "updated") return;
  notice = next;
  for (const listener of listeners) listener();
}

export function announceAppUpdated(): void {
  set("updated");
}

/**
 * Every server action's answer, whoever sent it (`nav-progress.tsx` sees them all). The proxy tells
 * a signed-out tap so with its own status (`core/auth/session.ts`), and the notice says it; an answer
 * the app itself gave means whoever is here is signed in. An error says neither.
 */
export function noteActionAnswer(status: number): void {
  if (status === SIGNED_OUT_STATUS) set("signed-out");
  else if (status < 400) set(null);
}

/** A screen's own answer says the same, unless it was sent on (to the sign-in page, say). */
export function noteScreenAnswer({ ok, redirected }: { ok: boolean; redirected: boolean }): void {
  if (ok && !redirected) set(null);
}

/**
 * Whether the notice says "signed out". The app then re-reads nothing by itself (`refresh-on-return.ts`,
 * `live-updates.tsx`): the answer would be the sign-in page, in the place of what is still typed here.
 */
export function signedOutShown(): boolean {
  return notice === "signed-out";
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

/** What the notice says now. */
export function appNotice(): AppNotice | null {
  return notice;
}

export function useAppNotice(): AppNotice | null {
  return useSyncExternalStore(subscribe, appNotice, () => null);
}
