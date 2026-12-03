import { CARD_GRID_CLASS, PersonCardSkeleton, ReportHeading } from "@/modules/reports";

/**
 * The people's cards while they load: the employees' block (its heading, as the page's) over four
 * cards of the card's own shape (tasks only, every view).
 */
export function PeopleSkeleton({
  slot = "loading-people-report",
}: {
  /** The route's `loading.tsx` passes its own, so the page's streamed fallback is the only one. */
  slot?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-4" role="status" aria-busy="true" data-slot={slot}>
      <span className="sr-only">Loading the people report</span>
      <div className="flex min-w-0 flex-col gap-2">
        {/* The employees' block label, as the page draws it. */}
        <ReportHeading id={`${slot}-employees`}>Employees</ReportHeading>
        <div className={CARD_GRID_CLASS}>
          {[0, 1, 2, 3].map((card) => (
            <PersonCardSkeleton key={card} />
          ))}
        </div>
      </div>
    </div>
  );
}
