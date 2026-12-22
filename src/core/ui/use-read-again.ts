"use client";

import { type RefObject, useEffect, useRef, useState } from "react";

/**
 * Reads something again every `every` ms while it moves, with its element on screen and the page visible (the
 * written exception to ARCHITECTURE §10a: a task's upload link, and its pasted Drive links). Null: nothing moves,
 * so nothing runs. The next wait starts when the last answer is in, so a slow line is never asked twice. Back on
 * screen it is read at once when its time has come meanwhile. A `root` that holds nothing: wherever the page is.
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

  const lastRead = useRef(0);
  useEffect(() => {
    lastRead.current = performance.now(); // A new pace begins now.
  }, [every]);

  useEffect(() => {
    if (every === null || !onScreen) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    const next = (wait: number) => {
      timer = setTimeout(async () => {
        if (stopped) return;
        if (document.visibilityState === "visible") await reread();
        lastRead.current = performance.now();
        if (!stopped) next(every);
      }, wait);
    };
    next(Math.max(0, every - (performance.now() - lastRead.current)));
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [every, onScreen, reread]);
}
