"use client";

import { type ReactNode, useState } from "react";

import { cn } from "@/core/lib/utils";
import { ReviewSheet } from "@/core/ui/composites/review-sheet";

import { REVENUE_HB } from "./revenue-layout";

/**
 * One By client row (v3.12; the locked Reports design, page 11; owner 8 Dec): the bar row (name
 * with one small note, achieved of potential, the bar with a mark at potential), which opens the
 * client's lines in a sheet (Remaining, then one line per project; each line opens its project
 * and backs the sheet out first). The row and the lines are drawn by the server; this holds the
 * sheet's open state only. Back closes the sheet (ARCHITECTURE §14.2 a).
 */
export function RevenueClientRow({
  name,
  row,
  description,
  children,
}: {
  name: string;
  /** The row's cells, in `REVENUE_HB`'s order: name, figure, bar. */
  row: ReactNode;
  /** Under the sheet's title: "₹1,00,000 of ₹1,50,000 · Remaining ₹50,000". */
  description: string;
  /** The client's lines. */
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-slot="revenue-client"
        aria-haspopup="dialog"
        className={cn(
          REVENUE_HB,
          "pressable-row focus-visible:ring-ring w-full text-left outline-none focus-visible:ring-2 focus-visible:ring-inset",
        )}
      >
        {row}
      </button>
      <ReviewSheet open={open} onOpenChange={setOpen} title={name} description={description}>
        {/* A line and a row under the pointer reach the panel's edge; the words stand under its title. */}
        <ul
          className="divide-border -mx-(--sheet-p) divide-y *:*:px-(--sheet-p)"
          data-slot="revenue-client-lines"
        >
          {children}
        </ul>
      </ReviewSheet>
    </>
  );
}
