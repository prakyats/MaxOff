"use client";

import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";

import { DropdownMenuItem } from "@/core/ui/primitives/dropdown-menu";

import type { Reorder } from "./use-reorder";

/*
 * Apart from `reorder.tsx` (Dec 2026): the drag list draws on a page's first load, while a row's
 * ⋯ menu (and so the Radix menu behind these items) may load after it (ARCHITECTURE §19).
 */

/** "Move up" and "Move down" for a row's ⋯ menu; each is disabled at its end of the list. */
export function ReorderMenuItems({ reorder, index }: { reorder: Reorder; index: number }) {
  return (
    <>
      <DropdownMenuItem disabled={index === 0} onSelect={() => reorder.move(index, index - 1)}>
        <ArrowUpIcon aria-hidden />
        Move up
      </DropdownMenuItem>
      <DropdownMenuItem
        disabled={index >= reorder.count - 1}
        onSelect={() => reorder.move(index, index + 1)}
      >
        <ArrowDownIcon aria-hidden />
        Move down
      </DropdownMenuItem>
    </>
  );
}
