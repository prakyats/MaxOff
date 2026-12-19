"use client";

import { useEffect, useLayoutEffect } from "react";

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

/** A task's address: `/tasks/<uuid>` and its views. */
const TASK_PATH = /^\/tasks\/[0-9a-f-]{36}(?:\/|$)/;

/**
 * What the tab must say on this address now, or null when the page's own title stands: "Task" on
 * a task's address until its page has put its title on the tab, "Opening" on the alert entry,
 * the last title when the tab has none at all.
 */
function wantedTitle(path: string, current: string, last: string): string | null {
  if (TASK_PATH.test(path) && settledFor !== path) return `Task${SUFFIX}`;
  if (path === "/open") return `Opening${SUFFIX}`;
  return current ? null : last;
}

/**
 * The tab never shows a blank or another page's title while a page changes (the Owner's walk, 19
 * Dec 2026). Between two pages Next takes the old page's `<title>` away before the new one's
 * arrives; for that moment (about 0.35 s on a task opened from an alert) the tab was blank, or
 * showed the title the first page load came with. This follows the address (the Navigation API's
 * entry change, back and forward) and the head: on a task's address it says "Task" until the
 * task page names it (`TabTitle`), on the alert entry "Opening", and a tab with no title gets the
 * last one. Mounted once, in the signed-in shell. No read.
 */
export function TabTitleKeeper() {
  useEffect(() => {
    let last = document.title || "MaxOff";
    const keep = () => {
      const current = document.title;
      const wanted = wantedTitle(window.location.pathname, current, last);
      if (wanted === null) {
        last = current;
        return;
      }
      if (current !== wanted) document.title = wanted;
    };
    const observer = new MutationObserver(keep);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    const navigation = (window as { navigation?: EventTarget }).navigation;
    navigation?.addEventListener("currententrychange", keep);
    window.addEventListener("popstate", keep);
    keep();
    return () => {
      observer.disconnect();
      navigation?.removeEventListener("currententrychange", keep);
      window.removeEventListener("popstate", keep);
    };
  }, []);
  return null;
}
