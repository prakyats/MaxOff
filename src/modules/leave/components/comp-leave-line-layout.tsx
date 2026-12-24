import { cn } from "@/core/lib/utils";
import { ChevronRightIcon } from "lucide-react";

import { LineBar, PLAIN_ROW } from "@/core/ui/composites/plain-list";
import { APPROVAL_LIST } from "@/core/ui/composites/row-metrics";
import { Skeleton } from "@/core/ui/primitives/skeleton";

/**
 * The comp leave line (`CompLeaveLine`) and its loading outline: one row in a card, above the member's
 * extra work. A file of its own with no "use client", so the loading screen draws it without the panel.
 */
export const COMP_LINE = `${APPROVAL_LIST} mb-6`;
export const COMP_LINE_ROW = PLAIN_ROW;
export const COMP_LINE_CELLS = "flex min-w-0 flex-1 flex-wrap items-center gap-x-3 md:gap-x-6";

export function CompLeaveLineSkeleton({
  grants = false,
}: {
  /** The Owner's: Grant stands where the member's › is. */
  grants?: boolean;
}) {
  return (
    <ul aria-hidden data-slot="loading-comp-leave-card" className={COMP_LINE}>
      {grants ? (
        // Grant stands beside the row, not in its padding (`CompLeaveOwnerLine`).
        <li className="flex items-center pr-4">
          <span className={cn(COMP_LINE_ROW, "flex-1")}>
            <CompLineBars />
          </span>
          <Skeleton className="h-11 w-16 shrink-0 rounded-lg md:h-9" />
        </li>
      ) : (
        <li className={COMP_LINE_ROW}>
          <CompLineBars />
          <ChevronRightIcon className="text-faint size-4 shrink-0" />
        </li>
      )}
    </ul>
  );
}

function CompLineBars() {
  return (
    <span className={COMP_LINE_CELLS}>
      <LineBar width="w-20" />
      <LineBar width="w-36" />
    </span>
  );
}
