"use client";

import { useEffect, useRef } from "react";

/** The gap between the rail's edge and a tooltip. */
const TIP_GAP_PX = 8;

/**
 * **The rail's tooltips**, loaded after the page (`SidebarRailLazy`): each icon's label beside it, on hover (a mouse) and on keyboard focus
 * (`:focus-visible`, never a tap's focus), gone on Escape, on scroll and when the pointer or focus
 * leaves. One element for the whole rail, fixed to the viewport so the scrolling nav never clips
 * it; `aria-hidden`, because the label is already the icon's accessible name. No Radix tooltip:
 * the shell carries no provider (6.0, the first-load diet).
 */
export function SidebarRail() {
  const tipRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const tip = tipRef.current;
    const sidebar = tip?.closest<HTMLElement>('[data-slot="sidebar"]');
    if (!tip || !sidebar) return;

    let shownFor: HTMLElement | null = null;
    const hide = () => {
      shownFor = null;
      tip.hidden = true;
    };
    const show = (target: HTMLElement) => {
      const text = target.dataset["tip"];
      if (sidebar.dataset["state"] !== "rail" || !text) return;
      const box = target.getBoundingClientRect();
      tip.textContent = text;
      tip.style.top = `${box.top + box.height / 2}px`;
      tip.style.left = `${sidebar.getBoundingClientRect().right + TIP_GAP_PX}px`;
      tip.hidden = false;
      shownFor = target;
    };
    const tipTarget = (node: EventTarget | null) =>
      node instanceof Element ? node.closest<HTMLElement>("[data-tip]") : null;

    // The toggle (handled from hydration by `SidebarRailLazy`) closes whatever tip is showing.
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('[data-slot="sidebar-toggle"]'))
        hide();
    };
    const onPointerOver = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const target = tipTarget(event.target);
      if (target && target !== shownFor) show(target);
    };
    const onPointerOut = (event: PointerEvent) => {
      if (!shownFor) return;
      const next = event.relatedTarget;
      if (!(next instanceof Node) || !shownFor.contains(next)) hide();
    };
    const onFocusIn = (event: FocusEvent) => {
      const target = tipTarget(event.target);
      if (target && target.matches(":focus-visible")) show(target);
      else hide();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && shownFor) hide();
    };

    sidebar.addEventListener("click", onClick);
    sidebar.addEventListener("pointerover", onPointerOver);
    sidebar.addEventListener("pointerout", onPointerOut);
    sidebar.addEventListener("focusin", onFocusIn);
    sidebar.addEventListener("focusout", hide);
    // Capture: the nav scrolls inside the sidebar, and a scroll does not bubble.
    sidebar.addEventListener("scroll", hide, true);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", hide);
    return () => {
      sidebar.removeEventListener("click", onClick);
      sidebar.removeEventListener("pointerover", onPointerOver);
      sidebar.removeEventListener("pointerout", onPointerOut);
      sidebar.removeEventListener("focusin", onFocusIn);
      sidebar.removeEventListener("focusout", hide);
      sidebar.removeEventListener("scroll", hide, true);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", hide);
    };
  }, []);

  return (
    <div
      ref={tipRef}
      hidden
      aria-hidden
      data-slot="sidebar-tip"
      className="bg-foreground text-background shadow-floating pointer-events-none fixed z-50 w-max max-w-xs -translate-y-1/2 rounded-md px-3 py-1.5 text-xs"
    />
  );
}
