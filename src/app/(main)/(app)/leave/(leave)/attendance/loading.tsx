import { Skeleton } from "@/core/ui/primitives/skeleton";
import { OwnAttendanceDaysSkeleton } from "@/modules/attendance";

/**
 * The month's days under the layout's header and tabs: the month switcher (together at the left on a laptop,
 * across the width on a phone), a line a day, then the one note under them.
 */
export default function Loading() {
  return (
    <>
      <div
        data-slot="loading-leave-pager"
        aria-hidden
        className="mb-3 flex min-h-11 items-center justify-between gap-2 md:justify-start md:gap-1"
      >
        <Skeleton className="size-11 rounded-md md:size-(--button-h)" />
        <Skeleton className="h-4 w-28" />
        <Skeleton className="size-11 rounded-md md:size-(--button-h)" />
      </div>
      <OwnAttendanceDaysSkeleton />
      <div aria-hidden className="mt-3 flex h-4 items-center">
        <Skeleton className="h-3 w-72 max-w-full" />
      </div>
    </>
  );
}
