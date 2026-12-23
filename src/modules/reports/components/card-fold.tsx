import { ChevronDownIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { Skeleton } from "@/core/ui/primitives/skeleton";

/**
 * A card as one line with its answer (the calm Reports, owner 23 Dec 2026): a tap opens the whole card
 * in place, under its line. A disclosure, not a layer: no history (ARCHITECTURE §14.2), and it works
 * before the page is live. The fact stands at the row's end, or under the name where it does not fit.
 */
const ROW = "flex min-h-14 items-center gap-3 px-4 py-2 text-sm sm:px-5 md:min-h-12";
const WORDS = "flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4";

/** The card that holds the lines. */
export const FOLDS_CLASS =
  "border-border bg-card shadow-raised divide-border min-w-0 divide-y overflow-hidden rounded-xl border";

export function CardFold({
  slot,
  name,
  fact,
  children,
}: {
  slot: string;
  name: string;
  fact: string;
  children: ReactNode;
}) {
  // A fact's figure ("…, 22.3 d") is never cut: a long name before it is, and the open card has it whole.
  const comma = fact.lastIndexOf(", ");
  return (
    <details className="group/fold" data-slot={slot}>
      <summary
        className={cn(
          ROW,
          "pressable-row focus-visible:ring-ring cursor-pointer list-none outline-none focus-visible:ring-2 focus-visible:ring-inset [&::-webkit-details-marker]:hidden",
        )}
      >
        <span className={WORDS}>
          <span role="heading" aria-level={2} className="font-medium">
            {name}
          </span>
          {comma < 0 ? (
            <span className="text-muted-foreground min-w-0 break-words">{fact}</span>
          ) : (
            <span className="text-muted-foreground flex max-w-full min-w-0">
              <span className="truncate">{fact.slice(0, comma)}</span>
              <span className="shrink-0">{fact.slice(comma)}</span>
            </span>
          )}
        </span>
        <ChevronDownIcon
          className="text-muted-foreground size-4 shrink-0 transition-transform group-open/fold:rotate-180"
          aria-hidden
        />
      </summary>
      {children}
    </details>
  );
}

/** A line while it reads. */
export function CardFoldSkeleton() {
  return (
    <div aria-hidden>
      <div className={ROW}>
        <span className={WORDS}>
          <span className="flex h-5 items-center">
            <Skeleton className="h-3.5 w-32" />
          </span>
          <span className="flex h-5 items-center">
            <Skeleton className="h-3.5 w-24" />
          </span>
        </span>
        <ChevronDownIcon className="text-muted-foreground size-4 shrink-0" />
      </div>
    </div>
  );
}
