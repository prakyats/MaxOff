/**
 * Puts a screen back where it was left and keeps it there until it is whole (ARCHITECTURE §14.2 g):
 * a tab's place (`shell/tab-scroll.ts`) and a back's (`back-places.ts`).
 *
 * One `scrollTo` is not enough. The screen may still be its loading outline, too short to scroll
 * that far, and Next scrolls a new page to the top on the commit that shows it. So the place is put
 * back every frame, as far as the screen allows, until no outline is left and it has settled. On a
 * weak signal that is seconds after the arrival (v7.0: it was given up after one second, and the
 * list then came in at the top). Any touch, wheel or key hands the scroll back to the person at
 * once.
 */

/** The shortest hold: Next's own scroll to the top can come after a screen that was whole at once. */
export const HOLD_MIN_MS = 1_000;
/** How long it goes on once the screen is whole: the last of the stream and Next's commits. */
export const HOLD_SETTLE_MS = 500;
/** The longest: past the "Still loading" line's full load (25 s), nothing more is coming. */
export const HOLD_MAX_MS = 30_000;
/** How often the screen is searched for an outline (a long list has thousands of elements). */
const LOOK_EVERY_MS = 100;
/** Part of the screen is still an outline: every one is made of these (`Skeleton`). */
const OUTLINE = 'main [data-slot="skeleton"]';

/** The furthest a page of `scrollHeight` can scroll in a window `viewportHeight` tall. */
export function reachable(y: number, scrollHeight: number, viewportHeight: number): number {
  return Math.min(y, Math.max(0, scrollHeight - viewportHeight));
}

export type Hold = {
  y: number;
  startedAt: number;
  /** Since when no outline has been left; null while there is one. */
  wholeAt: number | null;
};

/** What a hold does with one frame. */
export function holdStep(
  hold: Hold,
  page: {
    now: number;
    scrollY: number;
    scrollHeight: number;
    viewportHeight: number;
    outlined: boolean;
  },
): { scrollTo: number | null; wholeAt: number | null; done: boolean } {
  const target = reachable(hold.y, page.scrollHeight, page.viewportHeight);
  const wholeAt = page.outlined ? null : (hold.wholeAt ?? page.now);
  const held = page.now - hold.startedAt;
  const settled = wholeAt !== null && page.now - wholeAt >= HOLD_SETTLE_MS;
  return {
    scrollTo: Math.abs(page.scrollY - target) > 1 ? target : null,
    wholeAt,
    done: held >= HOLD_MAX_MS || (held >= HOLD_MIN_MS && settled),
  };
}

const HAND_BACK_EVENTS = ["touchstart", "wheel", "keydown", "pointerdown"] as const;

/** Ends the hold under way: a tab's place and a back's can be due for one arrival, a little apart. */
let release: (() => void) | null = null;

/**
 * Keeps the window scrolled to `y` (`holdStep`), or until the person takes over; then `onDone`.
 * With `drawn`, from the first frame it says the screen is there: at a back the one being left can
 * still be on the glass. Returns a stop that tells nobody, for a cleanup (StrictMode runs the
 * effect again).
 */
export function holdScroll(
  y: number,
  onDone: () => void = () => {},
  drawn?: () => boolean,
): () => void {
  release?.();
  const hold: Hold = { y, startedAt: performance.now(), wholeAt: null };
  let frame = 0;
  let lookedAt = -Infinity;
  let outlined = false;
  const stop = () => {
    cancelAnimationFrame(frame);
    for (const type of HAND_BACK_EVENTS) window.removeEventListener(type, finish);
    if (release === finish) release = null;
  };
  const finish = () => {
    stop();
    onDone();
  };
  const step = () => {
    const now = performance.now();
    if (now - lookedAt >= LOOK_EVERY_MS) {
      lookedAt = now;
      outlined = document.querySelector(OUTLINE) !== null;
    }
    const next = holdStep(hold, {
      now,
      scrollY: window.scrollY,
      scrollHeight: document.documentElement.scrollHeight,
      viewportHeight: window.innerHeight,
      outlined,
    });
    hold.wholeAt = next.wholeAt;
    if (next.scrollTo !== null) window.scrollTo(0, next.scrollTo);
    if (next.done) finish();
    else frame = requestAnimationFrame(step);
  };
  const begin = () => {
    if (drawn?.() !== false) step();
    else if (performance.now() - hold.startedAt >= HOLD_MAX_MS) finish();
    else frame = requestAnimationFrame(begin);
  };
  release = finish;
  for (const type of HAND_BACK_EVENTS) window.addEventListener(type, finish, { passive: true });
  if (drawn) frame = requestAnimationFrame(begin);
  else step();
  return stop;
}
