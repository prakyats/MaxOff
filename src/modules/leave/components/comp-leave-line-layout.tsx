import { ChevronRightIcon } from "lucide-react";

import { LineBar, PLAIN_ROW } from "@/core/ui/composites/plain-list";
import { APPROVAL_LIST } from "@/core/ui/composites/row-metrics";

/**
 * The comp leave line (`CompLeaveLine`) and its loading outline: one row in a card, above the member's
 * extra work. A file of its own with no "use client", so the loading screen draws it without the panel.
 */
export const COMP_LINE = `${APPROVAL_LIST} mb-6`;
export const COMP_LINE_ROW = PLAIN_ROW;
export const COMP_LINE_CELLS = "flex min-w-0 flex-1 flex-wrap items-center gap-x-3 md:gap-x-6";

export function CompLeaveLineSkeleton() {
  return (
    <ul aria-hidden data-slot="loading-comp-leave-card" className={COMP_LINE}>
      <li className={COMP_LINE_ROW}>
        <span className={COMP_LINE_CELLS}>
          <LineBar width="w-20" />
          <LineBar width="w-36" />
        </span>
        <ChevronRightIcon className="text-faint size-4 shrink-0" />
      </li>
    </ul>
  );
}
