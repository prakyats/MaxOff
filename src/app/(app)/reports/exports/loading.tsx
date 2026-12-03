import { PageHeader } from "@/core/ui/composites/page-header";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { EVERYTHING_COPY } from "@/modules/exports/components/everything-card";

import { EXPORTS_DESCRIPTION } from "./copy";

/**
 * Reports → Export for AI, traced: the header with its back, then the card in its own geometry:
 * the title and its words (drawn, they are fixed), the last export's line, the two-choice toggle,
 * its line and the Build button, so nothing moves when the one read arrives.
 */
export default function Loading() {
  return (
    <>
      <PageHeader
        back={{ href: "/reports", label: "Reports" }}
        title="Export for AI"
        description={EXPORTS_DESCRIPTION}
        help={EXPORTS_DESCRIPTION}
      />
      <div role="status" aria-busy="true" aria-label="Loading the export">
        <section
          aria-hidden
          data-slot="loading-everything-card"
          className="border-border bg-card shadow-raised flex min-w-0 flex-col gap-4 rounded-xl border p-4 sm:p-5"
        >
          <div className="flex flex-col gap-1">
            <p className="text-base font-semibold">{EVERYTHING_COPY.title}</p>
            <p className="text-muted-foreground text-sm">{EVERYTHING_COPY.body}</p>
            <span className="flex h-5 items-center">
              <Skeleton className="h-3.5 w-44 max-w-full" />
            </span>
          </div>
          <div className="bg-muted flex min-w-0 gap-1 rounded-lg p-1">
            <span className="min-h-11 flex-1" />
            <span className="min-h-11 flex-1" />
          </div>
          <span className="-mt-2 flex h-4 items-center">
            <Skeleton className="h-3 w-64 max-w-full" />
          </span>
          <Skeleton className="h-11 w-full rounded-md" />
        </section>
        <span className="sr-only">Loading the export</span>
      </div>
    </>
  );
}
