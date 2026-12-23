import { PeopleBlockSkeleton } from "@/modules/reports";

/**
 * The people's rows while they load (v3.11): the employees' block as the page draws it, its heading
 * over four rows of the row's own shape and the subtotal line.
 */
export function PeopleSkeleton({
  slot = "loading-people-report",
  all = false,
}: {
  /** The route's `loading.tsx` passes its own, so the page's streamed fallback is the only one. */
  slot?: string;
  /** "All numbers" was asked for. */
  all?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-4" role="status" aria-busy="true" data-slot={slot}>
      <span className="sr-only">Loading the people report</span>
      <PeopleBlockSkeleton id={`${slot}-employees`} all={all} />
    </div>
  );
}
