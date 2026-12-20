"use client";

import { useEffect } from "react";

import { AfterPage } from "@/core/ui/lazy/after-page";

import { otherSidebarState, SIDEBAR_ID, sidebarCookie } from "./sidebar-state";

const loadSidebarRail = () => import("./sidebar-rail").then((module) => module.SidebarRail);

/**
 * The sidebar toggle's click, from hydration: it flips the sidebar's `data-state` and its own
 * `aria-expanded` on the page and writes the device's cookie, so the next page the server draws is
 * already the right width. No router call: the address and the history are untouched (a view
 * control, §14.2) and nothing is fetched. Everything else about both widths is server-drawn CSS
 * (`sidebar.tsx`); the rail's tooltips (`sidebar-rail.tsx`) load **after the page**
 * (ARCHITECTURE §19), so this is all a screen's first-load JavaScript carries.
 */
export function SidebarRailLazy() {
  useEffect(() => {
    const sidebar = document.getElementById(SIDEBAR_ID);
    if (!sidebar) return;
    const onClick = (event: MouseEvent) => {
      const toggle =
        event.target instanceof Element
          ? event.target.closest('[data-slot="sidebar-toggle"]')
          : null;
      if (!toggle) return;
      const next = otherSidebarState(sidebar.dataset["state"]);
      sidebar.dataset["state"] = next;
      toggle.setAttribute("aria-expanded", String(next === "full"));
      document.cookie = sidebarCookie(next, window.location.protocol === "https:");
    };
    sidebar.addEventListener("click", onClick);
    return () => sidebar.removeEventListener("click", onClick);
  }, []);
  return <AfterPage load={loadSidebarRail} props={{}} />;
}
