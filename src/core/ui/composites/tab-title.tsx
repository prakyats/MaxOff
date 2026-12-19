"use client";

import { useLayoutEffect } from "react";

/**
 * The tab's title for a page that names it from its data (a task's title), and a neutral one
 * while it loads (the Owner's check, 19 Dec 2026). The page's title comes with its data
 * (`generateMetadata`), and while the route loaded the router showed a title kept from a page
 * seen earlier ("All tasks", another task). `TabTitle` on the page sets the right one as it lands;
 * `LoadingTabTitle` in that route's `loading.tsx` sets a neutral one ("Task") meanwhile, never over
 * a page whose own title is already on the tab (a loading screen's effect can run after the page
 * it was waiting for). Both set it before the screen paints, in the commit that changes the
 * address, so no frame shows the old title on the new address. No read: the page passes a title
 * it already has.
 */
const SUFFIX = " · MaxOff";

/** The address whose page has put its own title on the tab, or null. */
let settledFor: string | null = null;

export function TabTitle({ title }: { title: string }) {
  useLayoutEffect(() => {
    const path = window.location.pathname;
    document.title = `${title}${SUFFIX}`;
    settledFor = path;
    return () => {
      if (settledFor === path) settledFor = null;
    };
  }, [title]);
  return null;
}

export function LoadingTabTitle({ title }: { title: string }) {
  useLayoutEffect(() => {
    if (settledFor === window.location.pathname) return;
    document.title = `${title}${SUFFIX}`;
  }, [title]);
  return null;
}
