"use client";

import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/core/ui/primitives/dialog";

/**
 * A row of one day's End of day report that opens its details in a sheet (locked drawing "End of
 * day · a day"; owner 10 Dec 2026: "A sheet with…"): the shared Dialog, a bottom sheet on a phone
 * (the mobile standard, owner's phone walk) and a dialog on a laptop. A layer: back closes it and
 * nothing else (§14.2 a). The row's face and the sheet's body are drawn by the server.
 */
export function EodSheetRow({
  slot,
  title,
  face,
  className,
  children,
}: {
  slot: string;
  /** The sheet's title ("Lata", "Attendance", "Tasks"). */
  title: string;
  /** What the row shows: its words, figures and chevron. */
  face: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        {/* pending: none — it opens a sheet over the day (a layer), saves nothing. */}
        <button
          type="button"
          data-slot={slot}
          className={cn(
            "pressable-row focus-visible:ring-ring border-border bg-card shadow-raised w-full min-w-0 rounded-lg border text-left outline-none focus-visible:ring-2",
            className,
          )}
        >
          {face}
        </button>
      </DialogTrigger>
      <DialogContent
        data-slot={`${slot}-sheet`}
        className="md:max-w-md"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="flex min-w-0 flex-col gap-3">{children}</div>
      </DialogContent>
    </Dialog>
  );
}
