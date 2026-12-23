"use client";

import { useEffect } from "react";

/**
 * Marks the page while the last thing that touched it was a finger (`data-finger` on `<html>`), for what shows
 * under a mouse on a laptop that also has a touchscreen (`ListRowActions`, owner 24 Dec 2026). A browser counts
 * a finger's tap as pointing too, and shows what `hover` shows **before** it decides what the tap pressed: a tap
 * at the end of a quiet row would press a bin nobody saw. The mark is set as the finger lands, so it doesn't.
 *
 * A finger on icons a mouse left in view presses the icon it sees: that touch sets no mark.
 */
const MARK = "finger";
const KEEPS_ICONS = '[data-slot="row-icons"]';

function onPointer(event: PointerEvent) {
  const root = document.documentElement;
  if (event.pointerType !== "touch") {
    delete root.dataset[MARK];
  } else if (event.type === "pointerdown") {
    // Icons out of view take no touch, so a touch on them is on icons that are seen.
    if (!(event.target instanceof Element && event.target.closest(KEEPS_ICONS))) {
      root.dataset[MARK] = "";
    }
  }
}

let users = 0;

/** Keeps the mark for as long as anything that needs it is on the page. */
export function useFingerMark() {
  useEffect(() => {
    if (users++ === 0) {
      window.addEventListener("pointerdown", onPointer, { capture: true, passive: true });
      window.addEventListener("pointermove", onPointer, { capture: true, passive: true });
    }
    return () => {
      if (--users > 0) return;
      window.removeEventListener("pointerdown", onPointer, { capture: true });
      window.removeEventListener("pointermove", onPointer, { capture: true });
      delete document.documentElement.dataset[MARK];
    };
  }, []);
}
