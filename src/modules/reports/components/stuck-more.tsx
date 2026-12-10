"use client";

import { type ReactNode, useRef, useState } from "react";

/**
 * Stuck now's "+ n more" on a phone (owner decision, 8 Dec 2026; a real button since the owner's
 * phone walk, 10 Dec): the 4 oldest rows show, the rest are drawn but hidden below `md` until the
 * button opens them in place. A view control: no history, nothing saved. On a laptop every row
 * shows and the button is not drawn. Focus moves to the first row it revealed.
 */
export function StuckMore({ more, children }: { more: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div ref={ref} className="group/more contents" data-open={open ? "true" : "false"}>
      {children}
      {more > 0 && !open ? (
        // pending: none — a view control: it shows rows already on the page.
        <button
          type="button"
          aria-expanded={open}
          data-slot="stuck-more"
          className="pressable text-foreground border-border focus-visible:ring-ring flex min-h-11 w-full items-center gap-1 border-t px-1 text-left text-sm font-medium outline-none focus-visible:ring-2 md:hidden"
          onClick={() => {
            setOpen(true);
            requestAnimationFrame(() =>
              ref.current?.querySelector<HTMLElement>("[data-more-row] a")?.focus(),
            );
          }}
        >
          + {more} more
          <span aria-hidden>›</span>
        </button>
      ) : null}
    </div>
  );
}
