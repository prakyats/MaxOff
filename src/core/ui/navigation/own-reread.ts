"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";

import { signedOutShown } from "@/core/ui/connection/app-updated";
import { anySendWaiting } from "@/core/ui/delayed-sends";
import { anyEditDirty } from "@/core/ui/edit/edit-guard";
import { openFormHoldsWords } from "@/core/ui/edit/typed-words";
import { rereadPage, tellIfUpdated } from "@/core/upload/sending";

/**
 * **The one way MaxOff reads the open screen again by itself** (the owner's walk, 24 Dec 2026): on a return, a
 * live update, a timer, a file's end. Next answers a re-read that fails by loading the whole page, so on a dead
 * signal "You're offline" stood in the place of a filled-in New task. So:
 * - **MaxOff is asked first** (`rereadPage`), and without an answer the page stays as it is;
 * - **never over somebody's work:** an approval inside its Undo, an edit, an open form with typed words, "You're
 *   signed out" or a move on its way holds it back (a live update comes in under an open form, as before);
 * - **it is made up for** as soon as the signal is back, or the form is closed: not if the person has gone to
 *   another page, or if that page has been read since.
 *
 * `maxoff/own-reread` (lint) refuses a bare `router.refresh()` in an effect, a timer or a listener. One that
 * follows a person's own saved change stays `router.refresh()`: MaxOff has just answered.
 */
type Owed = { refresh: () => void; page: string; overForms: boolean };

let owed: Owed | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let asking = false;
let wait = 0;
let looked = false;

/** How soon it looks again while something holds it back: no request, only a look. A move just ending holds it for a moment only, so the first look comes sooner. */
export const HELD_BACK_MS = 2_000;
const FIRST_LOOK_MS = 250;
/** After no answer: 5 s, then twice as long each time, at most a minute. */
export const NO_ANSWER_MS = 5_000;
const NO_ANSWER_MAX_MS = 60_000;

export function rereadByItself(refresh: () => void, { overForms = false } = {}): void {
  if (!owed) {
    window.addEventListener("online", soon);
    window.addEventListener("focus", soon);
    document.addEventListener("visibilitychange", soon);
  }
  owed = { refresh, page: location.pathname, overForms: overForms || (owed?.overForms ?? false) };
  wait = 0;
  looked = false;
  void pay();
}

/** The same, for a component: a stable function that reads its screen again. */
export function useOwnReread(options?: { overForms?: boolean }): () => void {
  const router = useRouter();
  const overForms = options?.overForms ?? false;
  return useCallback(
    () => rereadByItself(() => router.refresh(), { overForms }),
    [router, overForms],
  );
}

function soon(): void {
  if (document.visibilityState !== "visible") return;
  wait = 0;
  void pay();
}

function heldBack({ overForms }: Owed): boolean {
  return (
    anySendWaiting() ||
    anyEditDirty() ||
    signedOutShown() ||
    document.documentElement.hasAttribute("data-nav-pending") ||
    (!overForms && openFormHoldsWords())
  );
}

async function pay(): Promise<void> {
  clearTimeout(timer);
  if (!owed || asking) return;
  // The next page has been read anyway.
  if (location.pathname !== owed.page) return settle();
  // Coming back, or `online`, calls it then.
  if (document.visibilityState !== "visible" || !navigator.onLine) return;
  if (heldBack(owed)) return lookAgain();
  asking = true;
  const now = owed;
  let held = false;
  const answer = await rereadPage(() => {
    // Looked at once more: the answer took its time.
    held = heldBack(owed ?? now);
    if (!held) (owed ?? now).refresh();
  });
  asking = false;
  if (held) return lookAgain();
  // Another page meanwhile, with a re-read of its own.
  if (owed && owed.page !== now.page) return pay();
  if (answer === "no-answer") {
    wait = Math.min(wait === 0 ? NO_ANSWER_MS : wait * 2, NO_ANSWER_MAX_MS);
    return again(wait);
  }
  settle();
}

function lookAgain(): void {
  if (!looked) void tellIfUpdated();
  again(looked ? HELD_BACK_MS : FIRST_LOOK_MS);
  looked = true;
}

function again(ms: number): void {
  clearTimeout(timer);
  timer = setTimeout(() => void pay(), ms);
}

function settle(): void {
  owed = null;
  window.removeEventListener("online", soon);
  window.removeEventListener("focus", soon);
  document.removeEventListener("visibilitychange", soon);
}
