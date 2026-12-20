"use client";

import { useEffect } from "react";

import { isSidebarShortcut, SIDEBAR_ID } from "./sidebar-state";

/**
 * All a screen's first-load JavaScript carries for the laptop sidebar's two widths: a few
 * listeners that load its behaviour (`sidebar-rail.ts`) on the first sign of use, a pointer or
 * focus inside the sidebar, a click on its toggle or the shortcut, and replay a click or shortcut
 * that came before it arrived. Both widths themselves are server-drawn CSS (`sidebar.tsx`).
 */
export function SidebarRailBoot(): null {
  useEffect(() => {
    const sidebar = document.getElementById(SIDEBAR_ID);
    if (!sidebar) return;
    let started: Promise<{ flip: () => void }> | null = null;
    // Once it has started, its own listeners answer; until then a press waits for it.
    let loaded = false;
    const start = () => {
      started ??= import("./sidebar-rail").then((module) => {
        loaded = true;
        return module.startSidebar(sidebar);
      });
      return started;
    };
    const onIntent = () => void start();
    const onClick = (event: MouseEvent) => {
      if (loaded) return;
      if (event.target instanceof Element && event.target.closest('[data-slot="sidebar-toggle"]'))
        void start().then((rail) => rail.flip());
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (loaded || sidebar.offsetParent === null || !isSidebarShortcut(event)) return;
      event.preventDefault();
      void start().then((rail) => rail.flip());
    };
    const stop = () => {
      sidebar.removeEventListener("pointerover", onIntent);
      sidebar.removeEventListener("focusin", onIntent);
      sidebar.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKeyDown);
    };
    sidebar.addEventListener("pointerover", onIntent);
    sidebar.addEventListener("focusin", onIntent);
    sidebar.addEventListener("click", onClick);
    document.addEventListener("keydown", onKeyDown);
    return stop;
  }, []);
  return null;
}
