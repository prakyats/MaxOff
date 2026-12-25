import type { MouseEvent, PointerEvent } from "react";

import { DESKTOP_QUERY } from "@/core/ui/viewport/use-desktop";

/** Below `md` a menu is a sheet from the bottom edge (globals.css, "Menus as bottom sheets"). */
export const menuIsSheet = () => !window.matchMedia(DESKTOP_QUERY).matches;

/** A greyed-out button still hears a finger come and go; only its click is held back. */
export const isOff = (button: HTMLElement) => button.matches(":disabled");

/** Runs `ahead` as a mouse or the keyboard reaches a button, a moment before it is pressed. */
export function reachedFor(ahead: (() => void) | undefined): {
  onPointerEnter: (event: PointerEvent<HTMLElement>) => void;
  onFocus: () => void;
} {
  return {
    onPointerEnter: (event) => {
      if (event.pointerType === "mouse") ahead?.();
    },
    onFocus: () => ahead?.(),
  };
}

/** A click comes right after its lift, or (a long press, on some phones) never. */
const NO_CLICK_MS = 400;

let waiting: number | undefined;

/**
 * Opens a phone's menu **as the finger lifts**, not as it goes down, which is when Radix opens it. The
 * sheet comes up from the bottom edge, so for a button low on the screen it stood under the finger and the
 * same tap chose the line it landed on (24 Dec 2026: ⋯ added a revision round; "Tick a stage" ticked).
 * The click opens it: it comes last, and only for a press that stayed on the button, never for a scroll.
 * A long press that ends without a click opens it a moment after the lift, if the finger is still there.
 * A button that is off, or that goes off in that moment, opens nothing.
 */
export function openOnLift(open: () => void): {
  onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  onClick: (event: MouseEvent<HTMLElement>) => void;
} {
  return {
    onPointerUp: (event) => {
      window.clearTimeout(waiting);
      if (event.pointerType === "mouse" || !menuIsSheet()) return;
      const button = event.currentTarget;
      const under = document.elementFromPoint(event.clientX, event.clientY);
      if (!button.contains(under)) return;
      waiting = window.setTimeout(() => {
        if (!isOff(button)) open();
      }, NO_CLICK_MS);
    },
    onClick: () => {
      window.clearTimeout(waiting);
      open();
    },
  };
}
