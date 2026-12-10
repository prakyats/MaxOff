import { StuckCardSkeleton, WaitingCardsSkeleton } from "@/modules/reports";

/**
 * Where work is stuck while it loads: the Stuck now card as a heading and one row (exactly the
 * card on a day nothing waits, and the first row's place when something does), the two v3.10
 * cards (Waiting by age, Open work by stage), Slowest steps
 * (three rows and the two folded lines), then Projects (three rows), in the page's
 * own card, row and gap classes.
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
      <StuckCardSkeleton rows={1} tall />
      <WaitingCardsSkeleton />
      <StuckCardSkeleton rows={3} folded={2} aside="bar = typical · mark = longest" />
      <StuckCardSkeleton rows={3} aside="each project's slowest stage" />
    </div>
  );
}
