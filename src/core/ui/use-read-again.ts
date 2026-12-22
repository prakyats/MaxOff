"use client";

import { type RefObject, useEffect, useState } from "react";

/**
 * Reads something again every `every` ms while it moves, with its element on screen and the page visible (the
 * written exception to ARCHITECTURE §10a: a task's upload link, and its pasted Drive links). Null: nothing moves,
 * so nothing runs. The next wait starts when the last answer is in, so a slow line is never asked twice.
 */
export function useReadAgain(
  root: RefObject<HTMLElement | null>,
  every: number | null,
  reread: () => Promise<unknown>,
) {
  const moving = every !== null;
  const [onScreen, setOnScreen] = useState(true);
  useEffect(() => {
    const element = root.current;
    if (!moving || !element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) setOnScreen(entry.isIntersecting);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [root, moving]);

  useEffect(() => {
    if (every === null || !onScreen) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    const next = () => {
      timer = setTimeout(async () => {
        if (stopped) return;
        if (document.visibilityState === "visible") await reread();
        if (!stopped) next();
      }, every);
    };
    next();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [every, onScreen, reread]);
}
