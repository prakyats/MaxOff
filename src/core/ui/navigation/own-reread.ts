"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";

import { signedOutShown } from "@/core/ui/connection/app-updated";
import { frameCanBeRead } from "@/core/ui/connection/frame";
import { anySendWaiting } from "@/core/ui/delayed-sends";
import { anyEditDirty } from "@/core/ui/edit/edit-guard";
import { openFormHoldsWords } from "@/core/ui/edit/typed-words";
import { rereadPage, tellIfUpdated } from "@/core/upload/sending";
import { systemClock } from "@/core/time/clock";

import { pageFreshness } from "./history-freshness";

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
type Owed = {
  refresh: () => void;
  page: string;
  overForms: boolean;
  everywhere: boolean;
  afterFailure: boolean;
  since: number;
};

type Options = {
  /** Also under an open form with typed words, and while the page is hidden: what others change. */
  overForms?: boolean;
  /** It is for the frame around the pages (the bell, the badges), which a move doesn't draw again: a move holds it for a moment, and it is made on the page the person lands on. */
  everywhere?: boolean;
  /** It follows something that failed, maybe with the whole database: the frame is asked for first (`frameCanBeRead`), and a bad answer is no answer. */
  afterFailure?: boolean;
};

let owed: Owed | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
/** Questions on their way since the last return, and when the last one left. */
let asks = 0;
let askedAt = 0;
let round = 0;
let wait = 0;
let looked = false;
/** Failures told so far (`afterFailure`): a question asked before the latest one says nothing about it. */
let failures = 0;

/** How soon it looks again while something holds it back: no request, only a look. A move just ending holds it for a moment only, so the first look comes sooner. */
export const HELD_BACK_MS = 2_000;
const FIRST_LOOK_MS = 250;
/** After no answer: 5 s, then twice as long each time, at most a minute. */
export const NO_ANSWER_MS = 5_000;
const NO_ANSWER_MAX_MS = 60_000;
/** A question that hangs (a phone that fell asleep on it) doesn't hold up the read: one more goes out beside it. */
export const ASK_AGAIN_MS = 2_000;
const SAME_MOMENT_MS = 100;

export function rereadByItself(refresh: () => void, options: Options = {}): void {
  if (!owed) {
    window.addEventListener("online", soon);
    window.addEventListener("focus", soon);
    document.addEventListener("visibilitychange", soon);
  }
  owed = {
    refresh,
    page: location.pathname,
    overForms: (options.overForms || owed?.overForms) ?? false,
    everywhere: (options.everywhere || owed?.everywhere) ?? false,
    afterFailure: (options.afterFailure || owed?.afterFailure) ?? false,
    since: systemClock().getTime(),
  };
  if (options.afterFailure) failures += 1;
  wait = 0;
  looked = false;
  void pay();
}

/** The same, for a component: a stable function that reads its screen again. */
export function useOwnReread({ overForms = false, everywhere = false }: Options = {}): () => void {
  const router = useRouter();
  return useCallback(
    () => rereadByItself(() => router.refresh(), { overForms, everywhere }),
    [router, overForms, everywhere],
  );
}

function soon(): void {
  if (document.visibilityState !== "visible") return;
  wait = 0;
  // Those that still hang left on a signal that was gone. (A return says it twice: visible, and focus.)
  if (performance.now() - askedAt > SAME_MOMENT_MS) {
    round += 1;
    asks = 0;
  }
  void pay();
}

const readSince = ({ since }: Owed) =>
  pageFreshness(since).drawnAt(location.pathname + location.search) > since;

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
  if (!owed) return;
  if (location.pathname !== owed.page) {
    // The next page has been read anyway; the frame around it has not.
    if (!owed.everywhere) return settle();
    owed.page = location.pathname;
  }
  // Read since, by whatever else: nothing is owed for the page itself.
  if (!owed.everywhere && readSince(owed)) return settle();
  // Coming back, or `online`, calls it then. What others change comes in behind another window too, so it
  // stands under "New" on the return.
  if (!navigator.onLine || (document.visibilityState !== "visible" && !owed.overForms)) return;
  if (heldBack(owed)) return lookAgain();
  const since = performance.now() - askedAt;
  if (asks > 0 && since < ASK_AGAIN_MS) return again(ASK_AGAIN_MS - since);
  // Two hang: whichever ends goes on from there, with the growing wait.
  if (asks >= 2) return;
  asks += 1;
  askedAt = performance.now();
  // Whichever question is answered first makes the read; then nothing is owed, and the others end here.
  again(ASK_AGAIN_MS);
  const { page } = owed;
  const mine = round;
  let held = false;
  const known = failures;
  let unframed = false;
  const read = () => {
    if (!owed) return;
    // One that follows a failure joined this question on its way: the frame hasn't been asked for since.
    unframed = failures !== known;
    if (unframed) return;
    // Looked at once more: the answer took its time.
    held = heldBack(owed);
    if (held) return;
    // Paid here, not after the wait below: another answer may be in with this one.
    const { refresh } = owed;
    settle();
    refresh();
  };
  const answer =
    owed.afterFailure && !(await frameCanBeRead()) ? "no-answer" : await rereadPage(read);
  if (mine === round) asks -= 1;
  // Paid by another; or one from before the last return gave up, which says nothing about now.
  if (!owed || (mine !== round && answer === "no-answer")) return;
  if (unframed) return pay();
  if (held) return lookAgain();
  // Another page meanwhile, with a re-read of its own.
  if (owed.page !== page) return pay();
  if (answer === "moved" && owed.everywhere) return lookAgain();
  if (answer === "no-answer") {
    if (asks > 0) return;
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
  clearTimeout(timer);
  window.removeEventListener("online", soon);
  window.removeEventListener("focus", soon);
  document.removeEventListener("visibilitychange", soon);
}
