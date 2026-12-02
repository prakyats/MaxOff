import { StuckCardSkeleton } from "@/modules/reports";

/**
 * Where work is stuck while it loads: the Stuck now card (three rows and its note; most days there
 * is something waiting), Slowest steps (three rows and the two folded lines), then Projects (three
 * rows and its note), in the page's own card, row and gap classes.
 */
export function StagesSkeleton({
  slot = "loading-stages-report",
}: {
  /** The route's `loading.tsx` passes its own, so the page's streamed fallback is the only one. */
  slot?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-4" role="status" aria-busy="true" data-slot={slot}>
      <span className="sr-only">Loading where work is stuck</span>
      <StuckCardSkeleton rows={3} note />
      <StuckCardSkeleton rows={3} folded={2} />
      <StuckCardSkeleton rows={3} note />
    </div>
  );
}
