import {
  isSidebarShortcut,
  otherSidebarState,
  sidebarCookie,
  type SidebarState,
} from "./sidebar-state";

/** The longest the shrink waits for the labels' fade (120 ms) to end, should it never report. */
const FADE_LIMIT_MS = 400;
/** The width's move (`duration-[220ms]` in `sidebar.tsx`), with a frame to spare. */
const MOVE_MS = 240;
/** Said on the sidebar when it starts to change width: the tooltips close (`sidebar-rail.ts`). */
export const SIDEBAR_FLIP_EVENT = "maxoff:sidebar-flip";

/** Each sidebar's flip: starting twice on one sidebar returns the first (no double listeners). */
const started = new WeakMap<HTMLElement, () => void>();

/**
 * The laptop sidebar's toggle (owner 20 Dec 2026), plain DOM, started by `SidebarRailBoot` at
 * hydration and shipped with the page: the first click or Ctrl+\ (⌘\) answers at once. (Loaded on
 * first use, it waited for its own download: 5 s on a cold preview, the walk of 20 Dec 2026.)
 *
 * **The move, so nothing wraps or squeezes:** collapsing, the labels, the word and the toggle's
 * icon fade out at full width (`data-quiet`); the width shrinks once that fade has ended (its own
 * `transitionend`: a busy page runs timers late). Expanding, the width grows with them still
 * transparent, then they fade in. Icons never move (`sidebar.tsx`). A second press mid-move
 * reverses it. Reduced motion: instant. The cookie is written at once, so the next page the
 * server draws is already the right width. No router call: no history, no fetch (§14.2).
 *
 * **A stale refresh never undoes a toggle:** the sidebar is server-drawn, and a layout payload made
 * before the cookie changed could set the old `data-state` back; the guard puts it back at once.
 */
export function startSidebarToggle(sidebar: HTMLElement): () => void {
  const existing = started.get(sidebar);
  if (existing) return existing;
  const toggle = sidebar.querySelector<HTMLElement>('[data-slot="sidebar-toggle"]');
  let drawn: SidebarState = sidebar.dataset["state"] === "rail" ? "rail" : "full";
  let intended = drawn;
  let timers: number[] = [];
  let afterFade: (() => void) | null = null;

  const draw = (state: SidebarState) => {
    drawn = state;
    sidebar.dataset["state"] = state;
    toggle?.setAttribute("aria-expanded", String(state === "full"));
    // The push band and anything docked beside the sidebar read the width from here.
    document.documentElement.dataset["sidebar"] = state;
  };
  const guard = new MutationObserver(() => {
    const expanded = String(drawn === "full");
    if (sidebar.dataset["state"] !== drawn || toggle?.getAttribute("aria-expanded") !== expanded)
      draw(drawn);
  });
  guard.observe(sidebar, { attributes: true, attributeFilter: ["data-state"] });
  if (toggle) guard.observe(toggle, { attributes: true, attributeFilter: ["aria-expanded"] });

  const settle = () => {
    for (const timer of timers) window.clearTimeout(timer);
    timers = [];
    afterFade = null;
  };
  const quietFor = (ms: number) => {
    timers.push(window.setTimeout(() => delete sidebar.dataset["quiet"], ms));
  };
  const flip = () => {
    settle();
    sidebar.dispatchEvent(new Event(SIDEBAR_FLIP_EVENT));
    const next = otherSidebarState(intended);
    intended = next;
    document.cookie = sidebarCookie(next, window.location.protocol === "https:");
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      delete sidebar.dataset["quiet"];
      draw(next);
      return;
    }
    sidebar.dataset["quiet"] = "";
    if (next === "full") {
      draw("full");
      quietFor(MOVE_MS);
      return;
    }
    const shrink = () => {
      settle();
      draw("rail");
      quietFor(MOVE_MS);
    };
    afterFade = shrink;
    timers.push(window.setTimeout(shrink, FADE_LIMIT_MS));
  };
  sidebar.addEventListener("transitionend", (event) => {
    const target = event.target;
    if (
      afterFade &&
      event.propertyName === "opacity" &&
      target instanceof Element &&
      target.parentElement?.hasAttribute("data-nav")
    ) {
      afterFade();
    }
  });
  sidebar.addEventListener("click", (event) => {
    if (toggle && event.target instanceof Node && toggle.contains(event.target)) flip();
  });
  document.addEventListener("keydown", (event) => {
    // Only where the sidebar is drawn (a laptop): a phone's bar has no rail.
    if (sidebar.offsetParent !== null && isSidebarShortcut(event)) {
      event.preventDefault();
      flip();
    }
  });
  started.set(sidebar, flip);
  return flip;
}
