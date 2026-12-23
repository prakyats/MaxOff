import { ChevronDownIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Skeleton } from "@/core/ui/primitives/skeleton";

/** The line's own height: the calm rows' 56 px on a phone, 48 px on a laptop. */
const FOLD_LINE = "flex min-h-14 items-center gap-3 px-4 py-2 md:min-h-12";

/**
 * A card that is one line, its name and how many it holds; a tap opens the rest in place, under a hairline. A
 * native `<details>`: a view control (§14.2 d), so it adds no history, and works before the page's code is
 * there. What it holds draws no frame of its own.
 */
export function FoldCard({
  name,
  count,
  slot,
  children,
}: {
  name: string;
  count: number;
  slot: string;
  children: ReactNode;
}) {
  return (
    <details
      data-slot={slot}
      className="border-border bg-card shadow-raised group/fold overflow-hidden rounded-lg border"
    >
      <summary
        className={`pressable-row hover:bg-muted/50 focus-visible:ring-ring cursor-pointer list-none outline-none focus-visible:ring-2 focus-visible:ring-inset [&::-webkit-details-marker]:hidden ${FOLD_LINE}`}
      >
        <span className="min-w-0 flex-1 text-sm font-medium break-words">{name}</span>
        <span className="text-muted-foreground text-sm">{count}</span>
        <ChevronDownIcon
          aria-hidden
          className="text-muted-foreground size-4 shrink-0 transition-transform group-open/fold:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <div className="border-border border-t">{children}</div>
    </details>
  );
}

/** The closed card while its page loads: the same line. */
export function FoldCardSkeleton() {
  return (
    <div
      aria-hidden
      data-slot="loading-fold"
      className={`border-border bg-card shadow-raised rounded-lg border ${FOLD_LINE}`}
    >
      <span className="flex h-5 min-w-0 flex-1 items-center">
        <Skeleton className="h-3.5 w-28" />
      </span>
      <Skeleton className="size-4 shrink-0" />
    </div>
  );
}
