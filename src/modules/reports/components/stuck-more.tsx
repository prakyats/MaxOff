"use client";

import { type ReactNode, useRef, useState } from "react";

import { cn } from "@/core/lib/utils";

import { STUCK_LAPTOP_ROWS, STUCK_PHONE_ROWS } from "../domain/stuck";

const BUTTON =
  "text-foreground border-border focus-visible:ring-ring min-h-11 w-full items-center gap-1 border-t px-1 text-left text-sm font-medium outline-none focus-visible:ring-2";

/**
 * Stuck now's "+ n more" (owner decision, 8 Dec 2026; a real button since the owner's phone walk,
 * 10 Dec): the oldest rows show (4 on a phone; v3.15 W1: 8 on a laptop), the rest are drawn but
 * hidden until the button opens them in place; then "Show fewer ‹" (v3.15 W2, both widths) folds
 * them back. A view control: no history, nothing saved. Opening moves focus to the first row it
 * revealed; folding moves it back to the button.
 */
export function StuckMore({ total, children }: { total: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const phoneMore = Math.max(0, total - STUCK_PHONE_ROWS);
  const laptopMore = Math.max(0, total - STUCK_LAPTOP_ROWS);
  const focus = (selector: string) =>
    requestAnimationFrame(() =>
      Array.from(ref.current?.querySelectorAll<HTMLElement>(selector) ?? [])
        .find((element) => element.checkVisibility())
        ?.focus(),
    );
  return (
    <div ref={ref} className="group/more contents" data-open={open ? "true" : "false"}>
      {children}
      {/* pending: none — view controls: they show or fold rows already on the page. */}
      {!open && phoneMore > 0 ? (
        <button
          type="button"
          aria-expanded={false}
          data-slot="stuck-more"
          className={cn("pressable", BUTTON, "flex md:hidden")}
          onClick={() => {
            setOpen(true);
            focus("[data-more-row] a");
          }}
        >
          + {phoneMore} more
          <span aria-hidden>›</span>
        </button>
      ) : null}
      {!open && laptopMore > 0 ? (
        <button
          type="button"
          aria-expanded={false}
          data-slot="stuck-more"
          className={cn("pressable", BUTTON, "hidden md:flex")}
          onClick={() => {
            setOpen(true);
            focus("[data-more-row-laptop] a");
          }}
        >
          + {laptopMore} more
          <span aria-hidden>›</span>
        </button>
      ) : null}
      {open ? (
        <button
          type="button"
          aria-expanded
          data-slot="stuck-fewer"
          className={cn("pressable", BUTTON, "flex", laptopMore === 0 && "md:hidden")}
          onClick={() => {
            setOpen(false);
            focus("[data-slot=stuck-more]");
          }}
        >
          Show fewer
          <span aria-hidden>‹</span>
        </button>
      ) : null}
    </div>
  );
}
