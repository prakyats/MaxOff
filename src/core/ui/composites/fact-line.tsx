import type { ReactNode } from "react";

import { ghostText } from "@/core/lib/ghost-text";
import { cn } from "@/core/lib/utils";

/**
 * A card's small figures as one quiet line (the calm Reports, owner 23 Dec 2026): each figure in the
 * text's own colour, its words muted, side by side while they fit. The caller adds the text size, and
 * `flex-col` where every fact takes a line of its own. Server-safe.
 */
const LINE = "text-muted-foreground flex flex-wrap gap-y-0.5";

export function FactLine({
  slot,
  className,
  children,
}: {
  slot: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <p className={cn(LINE, className)} data-slot={slot}>
      {children}
    </p>
  );
}

/** One fact: "16 late starts · 11 people", its figure first. */
export function Fact({
  figure,
  slot,
  strong = false,
  bad = false,
  children,
}: {
  figure: ReactNode;
  slot?: string;
  /** The figure a step heavier (Client work's own line, not inside a card). */
  strong?: boolean;
  /** Something is overdue: the figure in red. */
  bad?: boolean;
  children?: ReactNode;
}) {
  return (
    <span className="min-w-0" data-slot={slot}>
      <b
        className={cn(
          "tabular-nums",
          strong ? "font-semibold" : "font-medium",
          bad ? "text-danger" : "text-foreground",
        )}
      >
        {figure}
      </b>
      {children}
    </span>
  );
}

/** The line while it reads: words of about the same length, unseen, so it wraps where the line does. */
export function FactLineSkeleton({
  words,
  className,
}: {
  words: readonly string[];
  className?: string;
}) {
  return (
    <p aria-hidden className={cn(LINE, className)}>
      {words.map((text, index) => (
        // By place: a key goes along to the browser, and the words must not (`ByRole`).
        <span key={index} className="min-w-0">
          <span className="bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse">
            {ghostText(text)}
          </span>
        </span>
      ))}
    </p>
  );
}
