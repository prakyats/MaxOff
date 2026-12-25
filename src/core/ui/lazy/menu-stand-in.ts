import type { MouseEvent, PointerEvent } from "react";

import { markLive } from "@/core/ui/navigation/attributes";

import { isOff, menuIsSheet, openOnLift } from "./press-on-lift";

/**
 * The press handlers of a lazily loaded menu's stand-in button (6.0: `ThemeToggle`; the account menu until v3.4),
 * taken from Radix's own trigger so a tap lands the same whichever of the two buttons it hits:
 *
 * - **pointerdown opens** (the primary button, no Ctrl), as Radix does: a press that goes down
 *   on the stand-in and comes up on the real trigger (the code arrived in between) still opens
 *   the menu (CI run 37575602126);
 * - **on a phone a finger opens it as it lifts** (`openOnLift`), as the real trigger does there; if the code
 *   arrives in between, the click lands on the real trigger, which opens;
 * - **its default is prevented**, as Radix does when it opens, so the press does not move focus
 *   away from the menu it is opening;
 * - **a click opens too**, for the keyboard (Enter and Space click a button);
 * - **greyed out, it opens nothing** (a finger's press reaches a disabled button).
 */
export function menuStandInPress(open: () => void): {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  onClick: (event: MouseEvent<HTMLElement>) => void;
} {
  return {
    onPointerDown: (event) => {
      if (event.button !== 0 || event.ctrlKey || isOff(event.currentTarget)) return;
      event.preventDefault();
      if (event.pointerType === "mouse" || !menuIsSheet()) open();
    },
    ...openOnLift(open),
  };
}

/**
 * All a stand-in button needs: how a press lands, what a screen reader hears, and the mark that keeps a tap made
 * before the page works (`data-hold-tap`, ARCHITECTURE §14.2 l; the real trigger has its own). `name` is the
 * button's own on its screen, and the real trigger's too (`<DropdownMenuTrigger data-hold-tap>`): the code may come
 * between the tap and the look for its button (`tests/hold-tap.test.ts`).
 */
export function menuStandIn(name: string, open: () => void) {
  return {
    type: "button" as const,
    "aria-haspopup": "menu" as const,
    "aria-expanded": false,
    "data-state": "closed",
    "data-hold-tap": name,
    ref: markLive,
    ...menuStandInPress(open),
  };
}
