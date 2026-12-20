import { SIDEBAR_FLIP_EVENT } from "./sidebar-toggle";
import { sidebarShortcutLabel } from "./sidebar-state";

/** The gap between the sidebar's edge and a tooltip. */
const TIP_GAP_PX = 8;
const TIP_CLASS =
  "bg-foreground text-background shadow-floating pointer-events-none fixed z-50 w-max max-w-xs -translate-y-1/2 rounded-md px-3 py-1.5 text-xs";

/**
 * The laptop sidebar's tooltips (owner 20 Dec 2026), plain DOM, loaded by `SidebarRailBoot` on
 * the first hover or focus in the sidebar (no screen's first-load JavaScript carries them): the
 * toggle's, with its shortcut, in both widths; each icon's label in the rail. On hover (a mouse)
 * and keyboard focus (`:focus-visible`, never a tap's); gone on Escape, scroll, resize, leaving and
 * whenever the sidebar changes width. One element on <body>, fixed, so the scrolling nav never
 * clips it; `aria-hidden`, the label is already the control's name. No Radix (no provider).
 */
export function startSidebarTips(sidebar: HTMLElement): void {
  if (sidebar.dataset["tips"] !== undefined) return;
  sidebar.dataset["tips"] = "";
  const toggle = sidebar.querySelector<HTMLElement>('[data-slot="sidebar-toggle"]');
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
    const rail = sidebar.dataset["state"] === "rail";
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
  sidebar.addEventListener(SIDEBAR_FLIP_EVENT, hide);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hide();
  });

  // Loaded by a hover or a focus: answer it, the pointer or focus is still there.
  const hovered = sidebar.querySelectorAll<HTMLElement>(
    '[data-tip]:hover, [data-slot="sidebar-toggle"]:hover',
  );
  const waiting = hovered[hovered.length - 1] ?? tipTarget(document.activeElement);
  if (waiting?.matches(":hover, :focus-visible")) show(waiting);
}
