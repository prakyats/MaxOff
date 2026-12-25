import { PageHeader } from "@/core/ui/composites/page-header";
import { Skeleton } from "@/core/ui/primitives/skeleton";

/**
 * The carry screen (7.4) traced: the title bar, then a cycle group: the project · cycle heading
 * and the client line, its rows (the select box, the title over its date line, Close…) and the
 * group's two buttons.
 */
export default function Loading() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading Unfinished deliverables"
      data-slot="loading-decide"
    >
      <PageHeader title="Unfinished deliverables" back={{ href: "/today", label: "Today" }} />
      <div aria-hidden className="flex flex-col gap-2">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-3 w-24" />
        <ul className="border-border divide-border bg-card shadow-raised divide-y rounded-lg border">
          {[0, 1, 2].map((row) => (
            <li key={row} className="flex min-h-15 items-center gap-3 px-3 py-2 sm:px-4">
              {/* The row's 44 px select target around its box (§14.1), as the row draws it. */}
              <span className="-ml-2 flex size-11 shrink-0 items-center justify-center">
                <Skeleton className="size-4 rounded-sm" />
              </span>
              <span className="flex flex-1 flex-col gap-1.5">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-3 w-1/4" />
              </span>
              <Skeleton className="h-11 w-16 shrink-0 rounded-lg md:h-7" />
            </li>
          ))}
        </ul>
        <div className="flex justify-end gap-2">
          <Skeleton className="h-11 w-36 rounded-lg md:h-(--button-h)" />
          <Skeleton className="h-11 w-36 rounded-lg md:h-(--button-h)" />
        </div>
      </div>
      <span className="sr-only">Loading Unfinished deliverables</span>
    </div>
  );
}
