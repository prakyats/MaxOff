"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { HELD_BACK, personsBack } from "@/core/ui/motion/held-back";
import { FIRST_ON_BACK } from "@/core/ui/navigation/attributes";
import { ownHistoryWrite, shownAddress } from "@/core/ui/navigation/history-writes";
import { replaceViewAddress } from "@/core/ui/navigation/view-address";

import { createHeldTap } from "./held-tap";

/**
 * Back closes the overlay, not the page (task 1.5, ARCHITECTURE §14.1).
 *
 * On a phone the back gesture is how you dismiss things. Without this, swiping back with the
 * More sheet open navigates the page underneath and the sheet is still there — the clearest
 * "this is a website, not an app" tell left in the shell. Applied on desktop too: the browser
 * back button then does the same thing, which costs nothing and surprises nobody.
 *
 * ## How it works with the Next App Router
 *
 * An open overlay is backed by a history entry carrying a marker, pushed with **no URL** — the
 * address bar never changes, so no route work happens and `usePathname` is untouched. Next
 * patches `window.history.pushState` and copies `__NA` and `__PRIVATE_NEXTJS_INTERNALS_TREE`
 * onto whatever state we pass. That matters: Next's own `popstate` handler calls
 * `window.location.reload()` for any entry without `__NA`, so a hand-rolled push that dropped it
 * would turn every back press into a full page reload. Passing no `url` also skips Next's
 * `ACTION_RESTORE` dispatch. Both behaviours are pinned in `overlay-history.test.ts`.
 *
 * ## Why one controller instead of one effect per overlay
 *
 * The obvious shape — each overlay pushes on open and calls `history.back()` on close — breaks
 * on **handoff**, which the app really does: tapping Deactivate in a detail sheet closes the
 * sheet and opens a confirm dialog in the same commit. `history.back()` is asynchronous, so the
 * closing sheet's back arrived *after* the opening dialog had pushed its entry and swallowed it,
 * and the dialog vanished on open.
 *
 * So nothing pushes or pops directly. Overlays register themselves, and a microtask reconciles
 * the number of history entries against the number of open overlays. A handoff is 1 → 0 → 1
 * within one commit, which settles at 1: no history change at all. Opening a second overlay over
 * the first is 1 → 2, so back closes only the top one. A close that is not a back press (1 → 0)
 * is never popped by `reconcile` itself (see there for the race), so it leaves its entry behind,
 * *spent*, unless the close is one this module knows started no navigation: then the entry is
 * backed out (below, "A layer's own way out backs its entry out"). A spent entry is reused by the
 * next overlay, and `onPopState` skips any that are left.
 *
 * ## The marker must survive Next rewriting `history.state` (found in 2.6)
 *
 * Next's `HistoryUpdater` calls `history.replaceState` with a **fresh** state object after any
 * navigation, refresh or completed server action, and in Next 16 every replace navigation sets
 * `preserveCustomHistoryState: false` (`segment-cache/navigation.js`), so our marker vanished
 * from the entry we had pushed whenever a server action finished while an overlay was open. On
 * My Day the 2.2 day-pass action (a server action answering a second after landing, since
 * replaced by the Start-day prompt) landed exactly when
 * someone tapped Log out: the confirmation's entry lost its marker, `closeOverlaysThen` believed
 * nothing was on top and navigated at once, and the redirect replaced the overlay's entry with
 * /login, leaving My Day underneath (`back-gesture.spec.ts` "logout", 8 of 23 runs). So
 * `replaceState` is wrapped once (`guardMarker`): an entry that carries the marker keeps it
 * through a replace on the same page, because that never changes *which* entry it is; a replace that
 * puts another page there drops it (v7.0). `pushState` is not touched: a new entry is a new page and
 * starts unmarked, as before.
 *
 * ## The one rough edge
 *
 * `history.state` survives a reload but React state does not. Refresh with an overlay open and
 * the browser restores our marked entry while the overlay comes back closed. The marker is
 * stripped on mount so our bookkeeping stays honest, but the *entry* cannot be removed without
 * navigating, so the first back press after such a refresh is absorbed doing nothing visible.
 * That costs one extra press in a case nobody hits on purpose; the alternative is calling
 * `history.back()` during hydration, which can throw the user off the page entirely.
 *
 * ## A layer's own way out backs its entry out (Escape 2026-10-08; buttons, the v3.5 walk)
 *
 * Escape on a laptop is the back gesture's twin (ARCHITECTURE §14.3), and a layer closed by its
 * own button must leave history as back does too (§14.2 a; the owner's v3.5 walk, 26 Nov 2026,
 * steps 8 and 22: "Close" and "Cancel" left the next back doing nothing): no spent entry, and the
 * next back leaves the page. These closes start no navigation, so the race in `reconcile` cannot
 * happen, and their entries *are* backed out. Two kinds, both deterministic (no timer, no guess):
 *
 * - **Dismissals, inside their own event.** Escape (`noteDismiss` from a dialog's or a sheet's
 *   `onEscapeKeyDown`), a click on the layer's way out (`[data-dismiss]`: Cancel, Keep it, Close,
 *   the ✕; never inside a link, `onDismissClick`), a tap on the backdrop (`onPointerDownOutside`)
 *   and a swipe down (`swipe-dismiss.ts`). The close runs inside that same event (Radix closes on
 *   it, React flushes a discrete update before the event ends, and `window.event` is still that
 *   event then), so the layer that unregisters during it is a dismissal (`closingOnDismiss`).
 * - **Commits, after their action.** `useAction` notes the layer on top when a run starts
 *   (`commitLayer`) and, once the action has succeeded, that the run committed there
 *   (`noteCommitted`). If that layer then closes (a confirmation's "Remove Diwali", a form's
 *   Save, which close once the action answered), it is a commit close. The note is forgotten on
 *   the next pointer or key input, on a popstate and on `closeOverlaysThen` / `whenOnPageEntry`
 *   (the app's way to navigate from inside a layer, §14.2 c, which backs out by itself). An action
 *   that redirects throws, so it never notes a commit.
 *
 * Either way the spent entries above the layers still open are then backed out, one traversal at
 * a time (`backOutDismissed`): never two in flight (a second back while one is under way is
 * absorbed by the browser), nothing pushed until its popstate has landed, and that popstate
 * closes nothing (`backOutInFlight`). Not while a traversal of ours is under way (`landing`:
 * `closeOverlaysThen` is already backing out) and not while a navigation is under way
 * (`data-nav-pending`: a link was tapped): then the entry stays spent, as before. A close that
 * kept something else open in its place (a handoff, a dirty form's "Discard?") leaves nothing to
 * back out. An address the screen wrote while the layer was on top (an item sheet dropping its
 * `?item=` on close) is carried down to the entry the back-out lands on (`carriedAddress`).
 *
 * On a busy phone it lands after the next tap (v7.0). A layer opened by that tap takes its entry
 * once it has landed, and is never the one it closes (`StepBack`); a link is held and tapped again
 * (`held-tap.ts`); a form's own `closeOverlaysThen` comes after it.
 *
 * A layer that closed while its run was still going (a menu's "Mark done", a list whose pick saves)
 * is taken along once the run is over (`takeAlong`, v7.0). A form asked to close by back while it
 * saves stays, and takes an entry again (`keepRefused`, `reclaimed`).
 *
 * Next hears none of it (v7.0): a back that only takes a layer's entry leaves the page as it is, so
 * its restore is spared (`onlyALayer`, `keepFromNext`).
 *
 * What keeps a spent entry: a close that is none of these (a menu item that only copies, a pick in a
 * form's list, a consumer that closes on its own later), and every close while a navigation is under
 * way. The next layer reuses it; a back press that closes the layer over it takes it along
 * (`onPopState`). Navigation from inside a layer goes through `closeOverlaysThen`, `whenOnPageEntry`
 * or `OverlayLink`, which back out first; a commit must never `router.push` by itself.
 */

const MARKER = "maxoffOverlay";
/** Tags the wrapped `replaceState`, so the guard is installed once per document. */
const GUARDED = Symbol.for("maxoff.overlay.guard");

interface OpenOverlay {
  id: number;
  close: () => void;
  /** Still open: a form asked to close by back while it saves refuses, and is then in no list. */
  mounted: boolean;
  /** It closed by itself and left its entry spent. */
  left: boolean;
  /** When the run under way on it began (`performance.now()`); null with none. */
  savingSince: number | null;
}

/** Open overlays, oldest first. The last one owns the next back press. */
const open: OpenOverlay[] = [];
/** History entries we are responsible for. Reconciled towards `open.length`. */
let pushedCount = 0;
/** Where each entry we pushed stands above its page (1 is the first), by the id in its marker. */
const depths = new Map<unknown, number>();
let reconcileQueued = false;
let listening = false;
/** A step back this module asked for (`stepBack`), from then until the next popstate. */
interface StepBack {
  /** When it was asked for (`performance.now()`). */
  at: number;
  /**
   * `closeOverlaysThen`'s own: what comes once it has landed is its caller's. Otherwise the app's,
   * off the entry of a layer that has closed.
   */
  callers: boolean;
  /**
   * The layer the caller's step is for, the only one its popstate closes. On a busy phone it lands
   * late: the layer may have closed by itself meanwhile (Start day's prompt, gone with the page's
   * re-read) and the person opened another, which a popstate taken for "close the top one" closed
   * under their finger (v7.0).
   */
  layer: OpenOverlay | null;
}
let step: StepBack | null = null;
/** The layer the person's last back asked to close while it was saving (`keepRefused`). */
let askedWhileSaving: OpenOverlay | null = null;
let nextId = 0;
/** When the dismissal was noted (`performance.now()`), for a close just after it. */
let dismissAt = 0;
/** The event a layer is being dismissed in (`noteDismiss`); compared with `window.event`. */
let dismissEvent: Event | null = null;
/** The pointer, click or key event being dispatched now (`onInput`), for `noteDismiss()`. */
let inputEvent: Event | null = null;
/** A layer closed by its way out or its commit: the spent entries above the open ones go. */
let backOutOwed = false;
/** The step back under way is `backOutDismissed`'s: once it has landed the next one may follow. */
let backOutInFlight = false;
/** The address on top when a back-out began, carried down to where it ends (`carriedAddress`). */
let backOutAddress: string | null = null;
/**
 * The layer a run has just committed on, by its id (`noteCommitted`), until input comes: it, and any it
 * was opened over, closes for that commit (a question over a sheet closes both, one after the other).
 */
let committedOn: number | null = null;

/** A way out of a layer: Cancel, Keep it, Close, the ✕ (a link is never one). */
const DISMISS_SELECTOR = "[data-dismiss]";

function historyState(): Record<string, unknown> {
  return (window.history.state ?? {}) as Record<string, unknown>;
}

/**
 * How many entries of ours the browser stands on now, from the entry itself. Counted from the open
 * layers, one left spent was forgotten (a pick from a phone's select sheet leaves one): the question
 * a back then opened pushed another over it, and once answered the forgotten one took the next back.
 */
function entriesHere(): number {
  return depths.get(historyState()[MARKER]) ?? 0;
}

function address(): string {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

/**
 * `progress.ts`'s `NAV_PENDING_ATTRIBUTE`, written out: importing that module would put all of
 * it in every route's first load (`overlay-history.test.ts` pins the two together).
 */
export const NAV_PENDING = "data-nav-pending";

/** A link was tapped or the router is fetching another screen (`progress.ts`). */
function navigating(): boolean {
  return document.documentElement.hasAttribute(NAV_PENDING);
}

/** The app's own step back off a spent entry. Never two in flight. */
function stepBack(): void {
  step = { at: performance.now(), callers: false, layer: null };
  window.history.back();
}

/**
 * `closeOverlaysThen`'s: past the top layer's entry and any left spent over it (a pick from a list on
 * a phone), in one move, so its caller starts from the entry beneath.
 */
function stepBackForCaller(): void {
  step = { at: performance.now(), callers: true, layer: open[open.length - 1] ?? null };
  window.history.go(-Math.max(1, pushedCount - Math.max(0, open.length - 1)));
}

/** A step back this old never lands (its page was put away and brought back): nothing waits for it. */
const STEP_LOST_MS = 5_000;

/** The step back of ours still on its way: nothing starts a second one or adds an entry until it lands. */
function landing(): StepBack | null {
  return step !== null && performance.now() - step.at < STEP_LOST_MS ? step : null;
}

function schedule(): void {
  if (reconcileQueued) return;
  reconcileQueued = true;
  queueMicrotask(reconcile);
}

/**
 * Brings the number of pushed entries in line with the number of open overlays. Runs after the
 * commit has settled, so a close and an open in the same commit cancel out instead of racing.
 */
function reconcile(): void {
  reconcileQueued = false;
  keepRefused();
  // A step back of ours is landing: nothing moves until its popstate reconciles again.
  if (landing()) return;

  // `pushedCount` means "entries above the page we are on". A navigation buries ours: leaving a
  // page from inside an overlay (tapping People in the More sheet) puts a fresh entry on top of
  // our spent one, and without this the count stayed high and the *next* overlay pushed nothing
  // — so on /people the detail sheet had no entry and back navigated instead of closing it.
  // The current entry carrying no marker is the proof that whatever we pushed is behind us.
  if (historyState()[MARKER] === undefined) pushedCount = 0;
  // Only ever pushes. Popping here would race a navigation started from inside the overlay: a
  // link in the More sheet closes the sheet and begins a transition in the same tick, and a
  // popstate arriving mid-transition makes Next abandon it — the tap did nothing and the user
  // stayed put (measured, not theorised). An overlay closed some other way therefore leaves its
  // entry behind as *spent*, and `onPopState` skips past it, unless its close was a dismissal
  // or a commit (`backOutDismissed`, see the header).
  //
  // A spent entry is reused: reopening an overlay finds `pushedCount` already high enough and
  // pushes nothing, so repeated open/close cannot pile up entries.
  if (pushedCount < open.length) {
    // Something opened in the closed one's place: its entry is reused, nothing to back out.
    backOutOwed = false;
    carryAddressDown();
    pushedCount += 1;
    const entry = { ...historyState(), [MARKER]: ++nextId };
    depths.set(nextId, pushedCount);
    ownHistoryWrite(() => window.history.pushState(entry, ""));
    schedule();
    return;
  }
  backOutDismissed();
}

/**
 * The one exception to "never pop": the spent entries left by a layer closed by its own way out
 * or its commit (see the header). One traversal at a time, each over an entry of ours with an
 * overlay-less count beneath it, until the count matches the layers still open.
 */
function backOutDismissed(): void {
  if (!backOutOwed) return;
  if (
    shouldBackOut({
      pushedCount,
      openCount: open.length,
      onOwnEntry: historyState()[MARKER] !== undefined,
      backPending: landing() !== null,
      navigating: navigating(),
    })
  ) {
    backOutAddress ??= address();
    backOutInFlight = true;
    stepBack();
    return;
  }
  // Done, or nothing of ours to back out (a handoff kept the count, a traversal or a navigation
  // is under way).
  backOutOwed = false;
  carryAddressDown();
}

/**
 * Whether a spent entry is backed out now, once a dismissal or a commit owes it: there is a spent
 * entry of ours on top (more entries than open overlays, and the current one is marked), no
 * traversal is in flight and no navigation is under way. Pure, so the rule is unit-tested.
 */
export function shouldBackOut(state: {
  pushedCount: number;
  openCount: number;
  onOwnEntry: boolean;
  backPending: boolean;
  navigating: boolean;
}): boolean {
  return (
    state.pushedCount > state.openCount &&
    state.onOwnEntry &&
    !state.backPending &&
    !state.navigating
  );
}

/**
 * The address to write on the entry a back-out landed on: the one the screen showed on top
 * (`left`, written while the layer was open or as it closed, e.g. an item sheet dropping
 * `?item=`), when it differs from where it landed on the same screen; else none. Pure.
 */
export function carriedAddress(left: string | null, landed: string): string | null {
  if (left === null || left === landed) return null;
  const path = (value: string) => value.split(/[?#]/, 1)[0];
  return path(left) === path(landed) ? left : null;
}

function carryAddressDown(): void {
  const left = backOutAddress;
  backOutAddress = null;
  const carried = carriedAddress(left, address());
  if (carried !== null) replaceViewAddress(carried);
}

/**
 * The layer that closes during the event being dispatched now (`event`, or else the pointer,
 * click or key event under way) is being dismissed: its entry is backed out, as the back gesture
 * would have (§14.2 a, §14.3). Called by `Dialog`, `AlertDialog` and `Sheet` on Escape and on a
 * tap outside (after the caller's own handler let it through), by the swipe-down, and by the
 * click listener for a way out (`[data-dismiss]`).
 */
export function noteDismiss(event?: Event): void {
  dismissEvent = event ?? inputEvent;
  dismissAt = typeof performance === "undefined" ? 0 : performance.now();
}

/**
 * A close that lands right after its dismissal (v4.5 re-check walk, step 9) still belongs to it: a
 * click a script sends (`element.click()`, an automation tool) is dispatched while the caller's
 * code still runs, so React's update runs as a microtask once the dispatch has ended and
 * `window.event` is gone. Only when no other event is in flight, nothing was input since, and
 * within this long; never a timer.
 */
const DISMISS_LATE_MS = 50;

/** The overlay closing now is closing on a noted dismissal (inside that event, or just after it). */
function closingOnDismiss(): boolean {
  if (dismissEvent === null || typeof window === "undefined") return false;
  if ((window as Window & { event?: Event }).event === dismissEvent) return true;
  return (
    (window as Window & { event?: Event }).event === undefined &&
    inputEvent === dismissEvent &&
    typeof performance !== "undefined" &&
    performance.now() - dismissAt < DISMISS_LATE_MS
  );
}

/** A click on a layer's way out (`[data-dismiss]`), never inside a link: a dismissal. */
function onDismissClick(event: MouseEvent): void {
  const target = event.target instanceof Element ? event.target : null;
  const control = target?.closest(DISMISS_SELECTOR);
  if (!control || control.closest("a[href]")) return;
  noteDismiss(event);
}

/** Pointer and key input, heard first (window, capture): the event under way; a commit is over. */
function onInput(event: Event): void {
  inputEvent = event;
  if (event.type !== "click") committedOn = null;
}

/** The layer on top now, with a run starting on it (`useAction`, `answered`); null with none open. */
export function commitLayer(): OpenOverlay | null {
  const layer = open[open.length - 1] ?? null;
  if (layer) layer.savingSince = performance.now();
  return layer;
}

/**
 * A `useAction` run that started on `layer` has succeeded: if that layer now closes (the commit
 * closes it once the action answered), its entry is backed out. Forgotten on the next pointer or
 * key input, on a popstate and when a navigation from inside a layer begins.
 */
export function noteCommitted(layer: OpenOverlay | null): void {
  reclaimed(layer);
  committedOn = layer?.id ?? null;
  takeAlong(layer);
}

/** The run ended without an answer: its form stays, with its entry. */
export function noteFailed(layer: OpenOverlay | null): void {
  reclaimed(layer);
  takeAlong(layer);
}

/**
 * The layer closed while its run was still going (a menu's "Mark done", a list whose pick saves): the
 * entry it left goes now that the run is over. Not sooner: a run may end by opening a page, and
 * `closeOverlaysThen` takes the entry then.
 */
function takeAlong(layer: OpenOverlay | null): void {
  if (layer) layer.savingSince = null;
  if (!layer?.left) return;
  layer.left = false;
  backOutOwed = true;
  schedule();
}

/** For this long a save keeps its form's place against back: until it is called slow (`ACTION_SLOW_MS`). */
export const SAVE_HOLDS_BACK_MS = 8_000;

/**
 * A form does not close while it saves, but the back that asked it to has taken its entry, and a second,
 * impatient one left the page with what was typed (v7.0). It takes an entry again at once, React having
 * closed whatever does close. A save that has become slow no longer does, so that one that never ends
 * holds nobody: a second back leaves then.
 */
function keepRefused(): void {
  const layer = askedWhileSaving;
  askedWhileSaving = null;
  const since = layer?.savingSince ?? null;
  if (since !== null && performance.now() - since < SAVE_HOLDS_BACK_MS) reclaimed(layer);
}

/**
 * The form is still there and its entry is gone: it takes one again. At the latest once the save is over
 * (it failed, or was refused), or the next back left the page and asked nothing (v7.0). True when it had
 * lost it.
 */
function reclaimed(layer: OpenOverlay | null): boolean {
  if (layer === null || !layer.mounted || open.includes(layer)) return false;
  const above = open.findIndex((entry) => entry.id > layer.id);
  open.splice(above === -1 ? open.length : above, 0, layer);
  schedule();
  return true;
}

/**
 * Works from where the browser landed rather than from a running count, so it is self-correcting
 * after anything unexpected — a reload, a navigation, a back press we did not cause.
 */
function onPopState(event: PopStateEvent): void {
  // A back this module started, or null for the person's own.
  const asked = landing();
  if (asked === null) personsBack.at = event.timeStamp;
  if (onlyALayer(asked)) keepFromNext(event);
  const backedOut = asked !== null && backOutInFlight;
  step = null;
  backOutInFlight = false;
  if (backedOut) {
    // Our own back-out of a dismissed layer's entry landed: it closes nothing (that layer is
    // closed). `reconcile` goes on to the next spent entry, if one is owed.
    pushedCount = entriesHere();
    schedule();
    return;
  }
  committedOn = null;
  // A back press of the person's own: whatever was owed is theirs now.
  backOutOwed = false;
  backOutAddress = null;
  if (open.length > 0) {
    // Backing out of a live overlay: close the topmost one and leave the rest alone. A step of our own
    // closes the layer it was asked for, and none opened since.
    const at = asked ? open.findIndex((entry) => entry === asked.layer) : open.length - 1;
    const [closing] = at === -1 ? [] : open.splice(at, 1);
    // Where it landed, before the close, which may ask for a step of its own (the calendar's filters
    // write their address as they go).
    pushedCount = entriesHere();
    // It landed on an entry left spent under that layer: it goes too, once the close has settled
    // (`reconcile`), unless something opens in the layer's place.
    if (!asked && pushedCount > open.length) backOutOwed = true;
    closing?.close();
    if (!asked && closing && closing.savingSince !== null) askedWhileSaving = closing;
    // One opened while our own step was on its way takes its entry now; so does one still saving.
    schedule();
    return;
  }

  if (historyState()[MARKER] !== undefined) {
    // A spent entry from an overlay that was dismissed some other way. Nothing to show here, so
    // keep going rather than making the press look ignored. Never after `closeOverlaysThen`'s own
    // step: its caller goes on from here, and one more beside it took the page it opened away again.
    pushedCount = entriesHere();
    if (!asked?.callers) stepBack();
    return;
  }

  // A real page entry: whatever we were tracking is gone.
  pushedCount = 0;
}

/**
 * The entry left was a layer's, and the page beneath is the one on screen: nothing for Next to restore.
 * Not when the person's own back meets a move under way (a link was tapped): that back cancels it,
 * which is Next's to do.
 */
function onlyALayer(asked: StepBack | null): boolean {
  if (shownAddress() !== `${window.location.pathname}${window.location.search}`) return false;
  return asked !== null || (open.length > 0 && !navigating());
}

/**
 * Next's listener leaves a popstate without a state alone. Its restore of the page already on screen
 * waited for any re-read of the screen still on its way, and with it every tap and every back: on a weak
 * signal the app stood still for seconds after a sheet had closed (v7.0). It also dropped a move
 * under way, and had an action's answer read twice.
 */
function keepFromNext(event: PopStateEvent): void {
  Object.defineProperty(event, "state", { configurable: true, value: null });
}

/**
 * The state a `replaceState` should write: `next`, plus the marker when the entry being
 * replaced carries one and `next` does not. Pure, so the rule is unit-tested on its own.
 */
export function keepMarker(current: unknown, next: unknown): unknown {
  if (!isRecord(current) || current[MARKER] === undefined) return next;
  if (next !== null && next !== undefined && !isRecord(next)) return next;
  if (isRecord(next) && next[MARKER] !== undefined) return next;
  return { ...(next ?? {}), [MARKER]: current[MARKER] };
}

/**
 * Whether a `replaceState` to `url` puts another page in the entry's place (an installed tab, a view of
 * a record): the entry is that page's own then, never a layer's. Pure.
 */
export function leavesPage(url: string | URL | null | undefined, here: string): boolean {
  return url != null && new URL(url, here).pathname !== new URL(here).pathname;
}

function withoutMarker(state: unknown): unknown {
  if (!isRecord(state) || state[MARKER] === undefined) return state;
  const cleaned = { ...state };
  delete cleaned[MARKER];
  return cleaned;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Whether the guard is bypassed: the one caller that means to drop the marker sets this. */
let stripping = false;

/**
 * Wraps whatever `history.replaceState` is at that moment (Next's own patch, once the router
 * has mounted) so the marker survives Next's rewrites. Idempotent per document.
 */
function guardMarker(): void {
  const history = window.history as History & {
    replaceState: History["replaceState"] & { [GUARDED]?: true };
  };
  if (history.replaceState[GUARDED]) return;
  const inner = history.replaceState;
  const guarded: History["replaceState"] & { [GUARDED]?: true } = function replaceState(
    this: History,
    data: unknown,
    unused: string,
    url?: string | URL | null,
  ) {
    if (stripping || !leavesPage(url, window.location.href)) {
      return inner.call(this, stripping ? data : keepMarker(this.state, data), unused, url);
    }
    // Kept, the marker made the new page's own entry count as a layer's: back from a form there went two
    // pages, and what was typed was gone (v7.0). A layer still open takes an entry over it.
    inner.call(this, withoutMarker(data), unused, url);
    pushedCount = 0;
    schedule();
  };
  guarded[GUARDED] = true;
  history.replaceState = guarded;
}

function startListening(): void {
  if (typeof window === "undefined") return;
  guardMarker();
  if (listening) return;
  listening = true;
  // Before Next hears it (`keepFromNext`), and before the page's own listeners: through the head script,
  // which listens first; by itself on a page without that script.
  if (FIRST_ON_BACK in window) Object.assign(window, { [FIRST_ON_BACK]: onPopState });
  else window.addEventListener("popstate", onPopState);
  // Capture on window: heard before any handler in the app (React's own listeners included).
  for (const type of ["pointerdown", "pointerup", "click", "keydown"]) {
    window.addEventListener(type, onInput, true);
  }
  window.addEventListener("click", onDismissClick, true);
  window.addEventListener("click", onLinkTap, true);
}

/** Runs `fn` once no step back of ours is on its way; its listener runs after `onPopState`. */
const onceLanded = createAfterBackOut({
  settled: () => landing() === null,
  onPopState: onEveryPopState,
});

/**
 * Only for the app's own step, off a closed layer's entry. `closeOverlaysThen`'s is the answer to a tap
 * already (a link in a sheet): a second tap on that link is never a second move.
 */
const holdLinkTap = createHeldTap({
  landing: () => landing()?.callers === false,
  landed: onceLanded,
});

function onLinkTap(event: MouseEvent): void {
  // The second half of a double tap is nobody's tap (`soft-motion.ts`).
  if (!document.documentElement.hasAttribute(HELD_BACK)) holdLinkTap(event);
}

function onEveryPopState(callback: () => void): () => void {
  const listener = () => callback();
  window.addEventListener("popstate", listener);
  return () => window.removeEventListener("popstate", listener);
}

/** The browser side of `closeOverlaysThen`, injectable so the logic is unit-tested. */
export interface CloseThenEnv {
  /**
   * True only when the controller knows the current history entry is one it pushed: an entry
   * of its own, marked, with a real page beneath it. Then `history.back()` is a same-document
   * traversal to that page and its popstate is guaranteed.
   */
  ownsTopEntry: () => boolean;
  back: () => void;
  /** Calls `callback` on the next popstate; returns the unsubscribe. */
  onNextPopState: (callback: () => void) => () => void;
}

/**
 * Runs `fn` once the overlay entry on top of the page is gone (ARCHITECTURE §14.2 c, e).
 *
 * A link inside an overlay that navigates to a **tab root** (the More sheet), and a server
 * action that redirects from inside a confirmation (Log out), must not leave the overlay's entry
 * under the new page, or back would stop there. So it goes back past the entry first (and any left
 * over it, `stepBackForCaller`) and runs
 * `fn` only once that popstate has arrived — never both at once, which is the race `reconcile`
 * describes. It backs out **only when it owns the top entry**, which makes the popstate certain,
 * so there is no timer: a fallback that could fire while the traversal was still in flight was
 * the 2.6 logout bug's second half (the redirect then replaced the overlay's entry). When it
 * owns nothing, `fn` runs at once. A second call while one is under way (a fast double tap) is
 * ignored and returns false; `fn` runs at most once.
 */
export function createCloseOverlaysThen(env: CloseThenEnv): (fn: () => void) => boolean {
  let pending = false;
  return (fn) => {
    if (pending) return false;
    if (!env.ownsTopEntry()) {
      fn();
      return true;
    }
    pending = true;
    const unsubscribe = env.onNextPopState(() => {
      pending = false;
      unsubscribe();
      fn();
    });
    env.back();
    return true;
  };
}

/**
 * The app's instance. Its popstate listener is added after the controller's own (`onPopState`
 * starts listening when the first overlay opens), so by the time `fn` runs the overlay has
 * been closed and the bookkeeping reset.
 */
const closeThen = createCloseOverlaysThen({
  ownsTopEntry: () =>
    typeof window !== "undefined" && pushedCount > 0 && historyState()[MARKER] !== undefined,
  back: stepBackForCaller,
  onNextPopState: (callback) => {
    const listener = () => callback();
    window.addEventListener("popstate", listener, { once: true });
    return () => window.removeEventListener("popstate", listener);
  },
});

/**
 * The app's instance of `createCloseOverlaysThen`. A navigation from inside a layer begins here,
 * so a commit noted on that layer is over: it backs out by itself (no second traversal).
 */
export function closeOverlaysThen(fn: () => void): boolean {
  committedOn = null;
  if (landing()?.callers === false) {
    // A closed layer's own step back first (a select's sheet, then at once the form's Cancel).
    onceLanded(() => void closeThen(fn));
    return true;
  }
  return closeThen(fn);
}

/**
 * Whether any overlay (a dialog, a sheet, a menu, a select's list) is open: a page's keyboard
 * shortcuts stay quiet while one is (the laptop calendar's).
 */
export function hasOpenOverlay(): boolean {
  return open.length > 0;
}

/** The browser side of `whenOnPageEntry`, injectable so the logic is unit-tested. */
export interface PageEntryEnv {
  /** True when the current history entry is the page's own: it carries no overlay marker. */
  onPageEntry: () => boolean;
  /** True while a `history.back()` started here has not yet landed. */
  backPending: () => boolean;
  back: () => void;
  /** Calls `callback` on every popstate until the returned unsubscribe is called. */
  onPopState: (callback: () => void) => () => void;
  /** The current address's path (`location.pathname`). */
  pathname: () => string;
}

/**
 * Runs `fn` once history has landed on the **page's own entry** (no overlay marker), for a
 * caller that rewrites the page's address after its overlays closed (the calendar's filters
 * and "Open day", ARCHITECTURE §14.2 d).
 *
 * `closeOverlaysThen` backs out the top entry only. An overlay that opened another one over it
 * (a select's sheet inside the filters sheet) leaves spent entries below, and `onPopState`
 * steps over them one popstate at a time. A `router.replace` that ran before the last step
 * landed was undone by it: Next restored the page entry's old address (the filters were lost).
 * So this waits, popstate by popstate, until the current entry is unmarked; it steps back itself
 * only when no traversal is in flight (never two at once, never on a timer). `fn` runs once.
 * Use it with every overlay closed: a marked entry here is spent, never a live layer.
 *
 * The overlays' entries share the page's path, so a popstate on another path means the person
 * went elsewhere meanwhile: it stops listening there and `fn` never runs (it must not rewrite the
 * page's address from another screen).
 */
export function createWhenOnPageEntry(env: PageEntryEnv): (fn: () => void) => void {
  return (fn) => {
    if (env.onPageEntry()) {
      fn();
      return;
    }
    const path = env.pathname();
    const step = () => {
      if (!env.backPending()) env.back();
    };
    const unsubscribe = env.onPopState(() => {
      if (env.pathname() !== path) {
        unsubscribe();
        return;
      }
      if (!env.onPageEntry()) {
        step();
        return;
      }
      unsubscribe();
      fn();
    });
    step();
  };
}

/**
 * The app's instance; its listener runs after the controller's own `onPopState`. It forgets a
 * noted commit, as `closeOverlaysThen` does.
 */
export function whenOnPageEntry(fn: () => void): void {
  committedOn = null;
  pageEntryThen(fn);
}

const pageEntryThen = createWhenOnPageEntry({
  onPageEntry: () => typeof window === "undefined" || historyState()[MARKER] === undefined,
  backPending: () => landing() !== null,
  back: stepBack,
  onPopState: onEveryPopState,
  pathname: () => (typeof window === "undefined" ? "" : window.location.pathname),
});

/** The browser side of `afterBackOut`, injectable so the logic is unit-tested. */
export interface BackOutEnv {
  /** True when no dismissed layer's back-out is owed or still landing. */
  settled: () => boolean;
  /** Calls `callback` on every popstate until the returned unsubscribe is called. */
  onPopState: (callback: () => void) => () => void;
}

/**
 * Runs `fn` once a dismissed layer's back-out has landed, for a caller that rewrites the address
 * while a layer stays open under it (the calendar's filters apply each choice at once, owner's
 * audit 19 Dec 2026): a select's sheet inside the filters backs its entry out as it closes, and a
 * `router.replace` that ran before that back landed left the select counted as open, so the next
 * Escape closed nothing (7 of 8 tries). With nothing owed, `fn` runs at once; `fn` runs once.
 * It runs inside the popstate's dispatch: a caller that navigates defers itself out of it.
 */
export function createAfterBackOut(env: BackOutEnv): (fn: () => void) => void {
  return (fn) => {
    if (env.settled()) {
      fn();
      return;
    }
    const unsubscribe = env.onPopState(() => {
      if (!env.settled()) return;
      unsubscribe();
      fn();
    });
  };
}

/** The app's instance; its listener runs after the controller's own `onPopState`. */
export const afterBackOut = createAfterBackOut({
  settled: () => !backOutOwed && landing() === null,
  onPopState: onEveryPopState,
});

/**
 * Makes one overlay dismissible with the back gesture. `onClose` must close it; it is read
 * through a ref, so an inline arrow function will not re-run the effect.
 */
export function useOverlayHistory(isOpen: boolean, onClose: () => void): { isTop: () => boolean } {
  const onCloseRef = useRef(onClose);
  const entryRef = useRef<OpenOverlay | null>(null);
  // Assigned in an effect, not during render: the controller only ever calls it from popstate.
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  // A marker left behind by a reload would otherwise make the first back press look like ours.
  useEffect(() => {
    if (open.length === 0 && pushedCount === 0 && historyState()[MARKER] !== undefined) {
      const cleaned = { ...historyState() };
      delete cleaned[MARKER];
      // The one replace that means to drop the marker: the guard must let it through.
      stripping = true;
      try {
        ownHistoryWrite(() => window.history.replaceState(cleaned, ""));
      } finally {
        stripping = false;
      }
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    startListening();

    const entry: OpenOverlay = {
      id: ++nextId,
      close: () => onCloseRef.current(),
      mounted: true,
      left: false,
      savingSince: null,
    };
    open.push(entry);
    entryRef.current = entry;
    schedule();

    return () => {
      entry.mounted = false;
      // `onPopState` may already have removed it; removing by identity keeps that idempotent.
      const at = open.indexOf(entry);
      if (at !== -1) {
        open.splice(at, 1);
        // Closed by its way out or its commit: its entry is backed out once the commit settles
        // (`reconcile`), unless something opened in its place.
        if (closingOnDismiss() || (committedOn !== null && entry.id <= committedOn)) {
          backOutOwed = true;
        } else {
          entry.left = true;
        }
      }
      if (entryRef.current === entry) entryRef.current = null;
      schedule();
    };
  }, [isOpen]);

  // Whether this overlay is the top layer now (it owns the next back press and the next Escape).
  return {
    isTop: useCallback(() => {
      const entry = entryRef.current;
      return entry !== null && open[open.length - 1] === entry;
    }, []),
  };
}

/**
 * Radix roots accept controlled `open`, uncontrolled `defaultOpen`, or neither. This normalises
 * all three into one `[open, setOpen]` so the primitives can hand a real boolean to
 * `useOverlayHistory` without forcing every call site to become controlled.
 */
export function useOverlayOpenState({
  open: controlledOpen,
  defaultOpen,
  onOpenChange,
  asking = false,
}: {
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  onOpenChange?: ((next: boolean) => void) | undefined;
  /**
   * A question about closing this layer stands over it ("Discard this claim?"): it stays open, and
   * hands its history entry to the question, which back answers. It takes it again after.
   */
  asking?: boolean | undefined;
}): [boolean, (next: boolean) => void] {
  const [uncontrolled, setUncontrolled] = useState(defaultOpen ?? false);
  const isControlled = controlledOpen !== undefined;
  const value = isControlled ? controlledOpen : uncontrolled;

  const setValue = useCallback(
    (next: boolean) => {
      if (!isControlled) setUncontrolled(next);
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );

  useOverlayHistory(
    value && !asking,
    useCallback(() => setValue(false), [setValue]),
  );

  return [value, setValue];
}
