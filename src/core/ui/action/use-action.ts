"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";

import { isSignedOutError } from "@/core/auth/signed-out";
import { announceAppUpdated } from "@/core/ui/connection/app-updated";
import { commitLayer, noteCommitted, noteFailed } from "@/core/ui/overlay/overlay-history";

import { ACTION_SLOW_MS, isNetworkError, isNextsOwn, mayBeSaved } from "./network-error";
import { isStaleDeployError } from "./stale-deploy";

export type ActionState = {
  /** The action is on its way: the button shows its spinner and working label, disabled. */
  pending: boolean;
  /** Pending for longer than `ACTION_SLOW_MS`: "Still working… slow connection". */
  slow: boolean;
  /** The request never got an answer: "Couldn't reach MaxOff", with Retry. */
  failed: boolean;
  /** The same action again, with the same arguments; its answer re-reads the screen. */
  retry: () => void;
  /**
   * It creates something: after a lost reply it may already exist, so the status line says so
   * and offers no Retry (a second create would make a duplicate), unless it is `keyed`.
   */
  creates: boolean;
  /**
   * The create sends a request key (`useRequestKey`, v7.0 unit 2): a Retry with the same key is
   * answered with what the first one made, never a second one, so Retry is offered again.
   */
  keyed: boolean;
  /**
   * A send got no answer, and none has been answered well since: what was sent may be saved. The form's
   * question on closing says so (`MAY_BE_SAVED`), instead of "not sent". Needs `fn` to **return the
   * action's `Result`**: a refusal after it, or a field to fix, doesn't undo what the first may have done.
   */
  unanswered: boolean;
};

export type ActionOptions = {
  /**
   * What the action is for right now: a dialog's open state, the item a sheet shows. When it
   * changes, a failure or slowness from before is forgotten, so Retry can never re-send an earlier
   * item's request while another is on screen (found in the v1.0.0 review: reject claim A fails,
   * the dialog opens for B, Retry would have rejected B with A's reason). A failure that answers
   * after the key has changed is dropped too. A plain value: compared with `Object.is`.
   */
  resetKey?: string | number | boolean | null;
  /** See `ActionState.creates`. */
  creates?: boolean;
  /** See `ActionState.keyed`. */
  keyed?: boolean;
  /**
   * For a dialog around the form (`useDraftGuard`'s `busy`): true from the tap itself until the answer is in.
   * A state would reach it a moment late, and said inside the action only with the answer: a Back in between
   * asked "Discard …? has not been sent" of what was on its way.
   */
  onSending?: (sending: boolean) => void;
};

/**
 * Runs a server action the way every commit button in MaxOff does (ARCHITECTURE §14.1, owner
 * 2026-09-28), so the button, its status line and the rules live in one place:
 *
 * - **one request per tap**: a second call while one is running does nothing, even before React
 *   has re-rendered the button as disabled (a quick double tap sends one request);
 * - **pending at once**: set with the tap, so the button shows its spinner and working label in
 *   the same frame, and cleared as soon as the action has answered;
 * - **slow**: after 8 s the status line says the connection is slow (never a blocking overlay);
 * - **failed**: a network failure is caught instead of reaching the error boundary, so the form,
 *   and everything typed into it, stays as it was; Retry sends the same action again, and its
 *   answer re-reads the screen. A **state change** that did land is refused the second time and
 *   says so; a **create** (`creates`) is not, so it offers no Retry, only "it may have been
 *   saved: check before trying again", unless it sends a request key (`keyed`), whose Retry is
 *   answered with what the first made. The request is never aborted on a timer: a server action
 *   cannot be recalled, so the person decides. `resetKey` forgets a failure when the target
 *   changes, and drops one that answers after it changed. Retry re-sends the arguments of the
 *   first attempt, so a form reads its current inputs inside `fn` and runs with none;
 * - **a commit closes like back**: a layer (a confirmation, a form) that `fn` closes once the
 *   action has answered backs its history entry out, so the next back leaves the screen
 *   (`overlay-history` `noteCommitted`, §14.2 a). `fn` never navigates by itself: from inside a
 *   layer that is `closeOverlaysThen` (which backs out first), and a redirect throws.
 * - **a tab older than the deployment**: an action the server no longer has (version skew) is
 *   not an error screen: the form keeps its values and "MaxOff was updated · Reload" appears
 *   (`stale-deploy.ts`, `AppUpdatedNotice`). It is never re-sent.
 * - **a session that has ended**: the form keeps its values too, and "You're signed out · Sign in"
 *   appears (`core/auth/signed-out.ts`, `noteActionAnswer`).
 *
 * `fn` does what the handler did before: calls the action and handles its `Result` (a refusal
 * is a `Result`, not a throw). Anything else it throws still goes to the error boundary. A form that asks
 * before it closes returns that `Result` (`unanswered`).
 */
export function useAction<Args extends unknown[]>(
  fn: (...args: Args) => Promise<unknown>,
  { resetKey, creates = false, keyed = false, onSending }: ActionOptions = {},
): ActionState & { run: (...args: Args) => void } {
  // Pending means "the request is on its way": set with the tap, cleared the moment the action
  // settles. Not the transition's own pending, which lasts until the router has re-rendered
  // after the action's revalidation: a dialog that had already closed then refused to open
  // again, a dead tap (found by the e2e suite, 2026-09-28).
  const [pending, setPending] = useState(false);
  const [, startTransition] = useTransition();
  // Each run has an id; the slow timer it starts marks only that run, so a finished or newer run
  // is never called slow.
  const [runId, setRunId] = useState(0);
  const [slowRunId, setSlowRunId] = useState(-1);
  const [failed, setFailed] = useState(false);
  const [unanswered, setUnanswered] = useState(false);
  // A new target forgets the old failure (adjusted during render, React's pattern for state that
  // follows a prop, so no frame ever shows the old Retry).
  const [seenKey, setSeenKey] = useState(resetKey);
  if (!Object.is(seenKey, resetKey)) {
    setSeenKey(resetKey);
    setFailed(false);
    setUnanswered(false);
    setSlowRunId(-1);
  }
  // The target now, for a failure that answers late (a ref, read after an await).
  const currentKey = useRef(resetKey);
  useEffect(() => {
    currentKey.current = resetKey;
  });
  const running = useRef(false);
  const nextRunId = useRef(0);
  const last = useRef<Args | null>(null);
  // The latest handler, so `run` stays stable while `fn` closes over fresh state.
  const latest = useRef(fn);
  const told = useRef(onSending);
  useEffect(() => {
    latest.current = fn;
    told.current = onSending;
  });

  const run = useCallback((...args: Args) => {
    if (running.current) return;
    running.current = true;
    told.current?.(true);
    last.current = args;
    const id = ++nextRunId.current;
    setRunId(id);
    setPending(true);
    setFailed(false);
    window.setTimeout(() => setSlowRunId(id), ACTION_SLOW_MS);
    const runKey = currentKey.current;
    // The layer the tap was on (a confirmation, a form): if it closes once the action has
    // answered, that close is its commit and backs its history entry out (§14.2 a).
    const layer = commitLayer();
    startTransition(async () => {
      try {
        const result = await latest.current(...args);
        noteCommitted(layer);
        if (Object.is(currentKey.current, runKey)) {
          setUnanswered((before) => mayBeSaved(result, before));
        }
      } catch (error) {
        if (isNextsOwn(error)) throw error;
        noteFailed(layer);
        // A tab older than the deployment (the action is not on the server, or a chunk is gone):
        // nothing ran, so the form stays as typed and "MaxOff was updated · Reload" says why.
        // Never re-sent: the old client would only ask the new server for it again.
        if (isStaleDeployError(error)) {
          last.current = null;
          announceAppUpdated();
          return;
        }
        if (isSignedOutError(error)) {
          last.current = null;
          return;
        }
        if (!isNetworkError(error)) throw error;
        // Another item is on screen by now: its Retry must not re-send this one's request.
        if (!Object.is(currentKey.current, runKey)) {
          last.current = null;
          return;
        }
        setFailed(true);
        setUnanswered(true);
      } finally {
        running.current = false;
        told.current?.(false);
        setPending(false);
      }
    });
  }, []);

  // The same action again. Not a refresh first: a refresh racing the resend could land after the
  // resend's own revalidation and put the old data back on screen (found by the e2e suite).
  const retry = useCallback(() => {
    const args = last.current;
    if (args) run(...args);
  }, [run]);

  return {
    run,
    pending,
    slow: pending && slowRunId === runId,
    failed,
    retry,
    creates,
    keyed,
    unanswered,
  };
}
