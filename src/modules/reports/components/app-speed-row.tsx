"use client";

import { type ReactNode, useState } from "react";

import { cn } from "@/core/lib/utils";
import { ReviewSheet } from "@/core/ui/composites/review-sheet";
import { markLive } from "@/core/ui/navigation/attributes";

/**
 * One screen of the App speed list: a row that opens its panel. The server draws both; this holds the
 * panel's open state only. Back closes the panel (ARCHITECTURE §14.2 a), and a tap before the row is
 * live is kept (`data-hold-tap`).
 */
export function AppSpeedRow({
  id,
  name,
  className,
  row,
  children,
}: {
  id: string;
  name: string;
  className: string;
  row: ReactNode;
  /** The panel. */
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        ref={markLive}
        onClick={() => setOpen(true)}
        data-slot="speed-screen"
        data-hold-tap={`app-speed:${id}`}
        aria-haspopup="dialog"
        className={cn(
          className,
          "pressable-row focus-visible:ring-ring w-full text-left outline-none focus-visible:ring-2 focus-visible:ring-inset",
        )}
      >
        {row}
      </button>
      <ReviewSheet open={open} onOpenChange={setOpen} title={name}>
        {children}
      </ReviewSheet>
    </>
  );
}
