import { PageHeader } from "@/core/ui/composites/page-header";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { cn } from "@/core/lib/utils";
import { EVERYTHING_COPY, EVERYTHING_MODES, INCLUDES_BY_MODE } from "@/modules/exports";

import { EXPORTS_DESCRIPTION } from "./copy";

/**
 * Reports → Exports, traced: the header with its back, then the master card in its own geometry:
 * its title and words (fixed, so drawn), the Includes line (drawn unseen, so it wraps where the
 * card's does), the two-choice toggle, the full-width action and the last export's line, so nothing
 * moves when the one read arrives.
 */
export default function Loading() {
  return (
    <>
      <PageHeader
        back={{ href: "/reports", label: "Reports" }}
        title="Exports"
        description={EXPORTS_DESCRIPTION}
        help={EXPORTS_DESCRIPTION}
      />
      <div role="status" aria-busy="true" aria-label="Loading the exports">
        <section
          aria-hidden
          data-slot="loading-everything-card"
          className="border-border bg-card shadow-raised flex min-w-0 flex-col gap-3 rounded-xl border p-4 sm:px-5"
        >
          <div className="flex flex-col gap-0.5">
            <p className="text-base leading-tight font-semibold">{EVERYTHING_COPY.title}</p>
            <p className="text-muted-foreground text-sm">{EVERYTHING_COPY.body}</p>
          </div>
          {/* Both modes' Includes words in one cell, unseen, as the card draws them. */}
          <p className="grid text-xs">
            {EVERYTHING_MODES.map((choice, index) => (
              <span key={choice.value} className="col-start-1 row-start-1">
                <span
                  className={cn(
                    "rounded-md box-decoration-clone text-transparent select-none",
                    index === 0 ? "bg-muted motion-safe:animate-pulse" : "invisible",
                  )}
                >
                  {INCLUDES_BY_MODE[choice.value]}
                </span>
              </span>
            ))}
          </p>
          {/* The toggle's words drawn unseen, so it wraps (at large text) where the card's does. */}
          <div className="bg-muted flex min-w-0 gap-1 rounded-lg p-1">
            {EVERYTHING_MODES.map((choice) => (
              <span
                key={choice.value}
                className="flex min-h-11 min-w-0 flex-1 items-center justify-center px-2 text-center text-sm font-medium text-transparent"
              >
                {choice.label}
              </span>
            ))}
          </div>
          {/* v3.15 O2: the button is 44 px at every width. */}
          <Skeleton className="h-11 w-full rounded-md" />
          <span className="flex h-4 items-center">
            <Skeleton className="h-3 w-32 max-w-full" />
          </span>
        </section>
        <span className="sr-only">Loading the exports</span>
      </div>
    </>
  );
}
