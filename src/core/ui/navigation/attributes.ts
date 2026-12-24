/**
 * The attributes the pre-hydration script reads (`pre-hydration.ts`). In their own file so the
 * components that set them do not carry the script's text into the browser bundle.
 */

/**
 * Set on an enhanced link in the commit that hydrates it (`markLive`, a callback ref): from then
 * on the app's own handler answers its taps and the script leaves it alone. Per link, not per
 * document: the root layout hydrates before the streamed shell and page, so a document-wide mark
 * would hand over too early (found by CI in 2.8). `BackLink`, `ViewLink`, the bar's tabs and,
 * since 2026-10-07, the title bar's bell (`HeaderBell`) mark themselves.
 */
export const LIVE_ATTRIBUTE = "data-live";

/** A callback ref for an enhanced link: marks it live once React owns it. */
export function markLive(element: HTMLElement | null): void {
  element?.setAttribute(LIVE_ATTRIBUTE, "");
}
export const VIEW_LINK_ATTRIBUTE = "data-view-link";
/**
 * On a button whose tap must not be lost before hydration (v2.0 X3 (d)): its value names it
 * (`calendar-handle`, `day:2026-11-09`), so the head script holds a tap on it until React marks
 * it `data-live` (`markLive`), then replays the click. The calendar's handle and day boxes: the
 * calendar's chunk lands after the shell has hydrated, and a tap in that gap was lost.
 */
export const HOLD_TAP_ATTRIBUTE = "data-hold-tap";
/** The title bar's bell (`HeaderBell`), the fourth link the script holds (2026-10-07). */
export const HEADER_BELL_SLOT = "header-bell";
export const TAB_ATTRIBUTE = "data-tab";
export const TAB_HOME_ATTRIBUTE = "data-tab-home";
export const TAB_TOP_ATTRIBUTE = "data-tab-top";
/**
 * On a back control (`BackLink`): the other screens it returns to besides its parent, space
 * separated (`backSteps`'s `from`), so the head script answers a tap as the app does.
 */
export const BACK_FROM_ATTRIBUTE = "data-back-from";

/**
 * On `window`: what hears every back or forward before Next does (`overlay-history`). The head script
 * listens first, before any bundle has run, and passes the event on; Next's own listener comes at
 * hydration, and listeners on `window` run in the order they were added.
 */
export const FIRST_ON_BACK = "__maxoffFirstOnBack";

/**
 * Dispatched on `window` as a move ends on its screen. For the phone speed measure
 * (`core/observability/screen-speed-sdk.ts`), which loads after the page: with no listener it
 * costs nothing, and nothing in the app waits on it.
 */
export const NAV_ARRIVED_EVENT = "maxoff:nav-arrived";
export type NavArrival = {
  /** The address (path and search) the move left. */
  from: string;
  /**
   * When the tap was made, ms since the epoch. The **first** one, when the same link was tapped
   * again or Retry was: the person has been waiting since then.
   */
  tappedAt: number;
  /**
   * The router's last request for a screen, in full, or "" before any: the name of the browser's
   * own record of it, which says when the server answered. A screen asked for again from the same
   * place often has the same address, so a record found by it can be an earlier visit's.
   */
  asked: string;
  /** When that request went out, ms since the epoch. Before the tap: this move asked for nothing. */
  askedAt: number;
  /** A back or forward, not a tap or the app's own move. */
  history: boolean;
};
