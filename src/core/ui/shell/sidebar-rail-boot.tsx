"use client";

import { useEffect } from "react";

import { reportLazyFailure } from "@/core/ui/lazy/lazy-failed";

import { SIDEBAR_ID } from "./sidebar-state";
import { startSidebarToggle } from "./sidebar-toggle";

/**
 * The laptop sidebar's client side, started at hydration (owner 20 Dec 2026): the toggle, its
 * shortcut and the move (`sidebar-toggle.ts`) ship with the page, so the first click answers at
 * once; the tooltips (`sidebar-rail.ts`) load on the first hover or focus inside the sidebar. Both
 * widths themselves are server-drawn CSS (`sidebar.tsx`).
 */
export function SidebarRailBoot(): null {
  useEffect(() => {
    const sidebar = document.getElementById(SIDEBAR_ID);
    if (!sidebar) return;
    startSidebarToggle(sidebar);
    const loadTips = () => {
      stop();
      import("./sidebar-rail").then(
        (module) => module.startSidebarTips(sidebar),
        reportLazyFailure,
      );
    };
    const stop = () => {
      sidebar.removeEventListener("pointerover", loadTips);
      sidebar.removeEventListener("focusin", loadTips);
    };
    sidebar.addEventListener("pointerover", loadTips);
    sidebar.addEventListener("focusin", loadTips);
    return stop;
  }, []);
  return null;
}
