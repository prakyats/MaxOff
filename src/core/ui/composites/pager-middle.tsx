import type { ReactNode } from "react";

/**
 * A month pager's middle when the month has a line of its own (owner 22 Dec 2026: a closed month's
 * "Closed 2 Dec · saved figures"). On a phone the line stands under the month's name inside the
 * pager's 44 px row, so the page does not grow for it, and `PAGER_LINE_CLASS` makes the whole middle
 * its tap; from `md` up it stands beside the name. At large text it wraps, never cut.
 */
export function PagerMiddle({ name, line }: { name: ReactNode; line: ReactNode }) {
  return (
    <div className="relative flex min-w-0 flex-col items-center justify-center self-stretch md:flex-row md:gap-x-2">
      {name}
      {line}
    </div>
  );
}

/** The line itself: a link in the words' own style (Revenue's "Closed 2 Dec · v1"). */
export const PAGER_LINE_CLASS =
  "text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex min-w-0 items-center rounded-md px-1 text-center text-xs font-medium underline underline-offset-4 outline-none after:absolute after:inset-0 focus-visible:ring-2 md:min-h-(--button-h) md:after:content-none";
