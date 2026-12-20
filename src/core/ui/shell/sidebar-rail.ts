import {
  isSidebarShortcut,
  otherSidebarState,
  sidebarCookie,
  sidebarShortcutLabel,
  type SidebarState,
} from "./sidebar-state";

/** The gap between the sidebar's edge and a tooltip. */
const TIP_GAP_PX = 8;
/** The longest the shrink waits for the labels' fade (120 ms) to end, should it never report. */
const FADE_LIMIT_MS = 400;
/** The width's move (`duration-[220ms]` in `sidebar.tsx`), with a frame to spare. */
const MOVE_MS = 240;
const TIP_CLASS =
  "bg-foreground text-background shadow-floating pointer-events-none fixed z-50 w-max max-w-xs -translate-y-1/2 rounded-md px-3 py-1.5 text-xs";

/**
 * The laptop sidebar's behaviour (owner 20 Dec 2026), plain DOM, loaded by `SidebarRailBoot` on
 * the first hover, focus, toggle click or shortcut in the page: no screen's first-load JavaScript
 * carries it, and nothing is evaluated at idle, where it would land on the first taps.
 *
 * **The move, so nothing wraps or squeezes:** collapsing, the labels, the word and the toggle's
 * icon fade out at full width (`data-quiet`); the width shrinks once that fade has ended (its own
 * `transitionend`: a busy page runs timers late). Expanding, the width grows with them still
 * transparent, then they fade in. Icons never move (`sidebar.tsx`). A second press mid-move
 * reverses it. Reduced motion: instant. The cookie is written at once, so the next page the
 * server draws is already the right width. No router call: no history, no fetch (§14.2).
 *
 * **A stale refresh never undoes a toggle:** the sidebar is server-drawn, and a layout payload made
 * before the cookie changed could set the old `data-state` back; the guard puts the drawn state
 * back at once.
 *
 * **Tooltips:** the toggle's, with its shortcut, in both widths; each icon's label in the rail. On
 * hover (a mouse) and keyboard focus (`:focus-visible`, never a tap's); gone on Escape, scroll,
 * resize and leaving. One element on <body>, fixed, so the scrolling nav never clips it;
 * `aria-hidden`, the label is already the control's name. No Radix (the shell has no provider).
 */
export function startSidebar(sidebar: HTMLElement): { flip: () => void } {
  const toggle = sidebar.querySelector<HTMLElement>('[data-slot="sidebar-toggle"]');
  let drawn = sidebar.dataset["state"] === "rail" ? "rail" : ("full" as SidebarState);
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
    hide();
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

  // Tooltips.
  const tip = document.createElement("div");
  tip.hidden = true;
  tip.setAttribute("aria-hidden", "true");
  tip.dataset["slot"] = "sidebar-tip";
  tip.className = TIP_CLASS;
  document.body.append(tip);
  let shownFor: HTMLElement | null = null;
  const shortcut = sidebarShortcutLabel(navigator.platform);
  function hide() {
    shownFor = null;
    tip.hidden = true;
  }
  const show = (target: HTMLElement) => {
    const rail = drawn === "rail";
    const text =
      target === toggle
        ? `${rail ? "Expand" : "Collapse"} sidebar (${shortcut})`
        : rail
          ? target.dataset["tip"]
          : undefined;
    if (!text) return;
    const box = target.getBoundingClientRect();
    tip.textContent = text;
    tip.style.top = `${box.top + box.height / 2}px`;
    tip.style.left = `${sidebar.getBoundingClientRect().right + TIP_GAP_PX}px`;
    tip.hidden = false;
    shownFor = target;
  };
  const tipTarget = (node: EventTarget | null) =>
    node instanceof Element
      ? node.closest<HTMLElement>('[data-tip], [data-slot="sidebar-toggle"]')
      : null;

  sidebar.addEventListener("pointerover", (event) => {
    if (event.pointerType !== "mouse") return;
    const target = tipTarget(event.target);
    if (target && target !== shownFor) show(target);
  });
  sidebar.addEventListener("pointerout", (event) => {
    const next = event.relatedTarget;
    if (shownFor && (!(next instanceof Node) || !shownFor.contains(next))) hide();
  });
  sidebar.addEventListener("focusin", (event) => {
    const target = tipTarget(event.target);
    if (target?.matches(":focus-visible")) show(target);
    else hide();
  });
  sidebar.addEventListener("focusout", hide);
  // Capture: the nav scrolls inside the sidebar, and a scroll does not bubble.
  sidebar.addEventListener("scroll", hide, true);
  window.addEventListener("resize", hide);
  sidebar.addEventListener("click", (event) => {
    if (toggle && event.target instanceof Node && toggle.contains(event.target)) flip();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hide();
    // Only where the sidebar is drawn (a laptop): a phone's bar has no rail.
    else if (sidebar.offsetParent !== null && isSidebarShortcut(event)) {
      event.preventDefault();
      flip();
    }
  });

  // Loaded by a hover or a focus: answer it, the pointer or focus is still there.
  const hovered = sidebar.querySelectorAll<HTMLElement>(
    '[data-tip]:hover, [data-slot="sidebar-toggle"]:hover',
  );
  const waiting = hovered[hovered.length - 1] ?? tipTarget(document.activeElement);
  if (waiting?.matches(":hover, :focus-visible")) show(waiting);

  return { flip };
}
