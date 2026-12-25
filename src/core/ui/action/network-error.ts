import { isSignedOutError, SIGNED_OUT_MESSAGE } from "@/core/auth/signed-out";
import { ERROR_MESSAGES } from "@/core/errors/codes";

import { APP_UPDATED_MESSAGE, isNetworkError, isStaleDeployError } from "./stale-deploy";

export { isNetworkError } from "./stale-deploy";

/**
 * What Next throws to steer the page itself: an action that redirects (sign in, sign out), a page not
 * found. The page is left, so nothing has failed: a layer that gave its history entry up on the way takes
 * none again (`noteFailed`), or the page under it stayed one back beneath the sign-in page (v7.0).
 */
export function isNextsOwn(error: unknown): boolean {
  const digest = (error as { digest?: unknown } | null)?.digest;
  return typeof digest === "string" && digest.startsWith("NEXT_");
}

export const NETWORK_ERROR_MESSAGE = "Couldn't reach MaxOff. Check your connection and try again.";
export const NETWORK_ERROR_CREATE_MESSAGE =
  "Couldn't reach MaxOff, so it may or may not have been saved. Check before trying again.";
/**
 * Whether what was sent may be saved without anybody knowing, after a run that answered `result` and with
 * what was known `before` it. An `INTERNAL` refusal is no refusal: the database was given up on after 10 s
 * (`core/db/timeout.ts`), or the line to it dropped, and it may have finished. Every other one is
 * definite, but about itself only: the send before it stays unanswered until one is answered well. So is one that
 * never ran (`notRun`: MaxOff was updated, or the sign-in had ended).
 */
export function mayBeSaved(result: unknown, before: boolean): boolean {
  if (typeof result !== "object" || result === null || !("ok" in result)) return before;
  if (result.ok === true) return false;
  const { code, notRun } = (result as { error?: { code?: unknown; notRun?: true } }).error ?? {};
  return before || (code === "INTERNAL" && !notRun);
}

export const SLOW_MESSAGE = "Still working… slow connection";

/** What a thrown action says, on a screen that catches it itself (`lost`: no answer came). */
export function thrownMessage(error: unknown, lost: string = NETWORK_ERROR_MESSAGE): string {
  if (isSignedOutError(error)) return SIGNED_OUT_MESSAGE;
  if (isStaleDeployError(error)) return APP_UPDATED_MESSAGE;
  return isNetworkError(error) ? lost : ERROR_MESSAGES.INTERNAL;
}

/** After this long a pending action says the connection is slow (owner 2026-09-28). */
export const ACTION_SLOW_MS = 8_000;
