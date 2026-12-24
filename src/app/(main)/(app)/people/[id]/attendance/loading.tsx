import { Skeleton } from "@/core/ui/primitives/skeleton";
import { OwnAttendanceDaysSkeleton } from "@/modules/attendance";

/**
 * A person's month (2.4) under the layout's header and tabs (which stay painted): the month switcher's row,
 * a line a day as on the member's own /leave/attendance, and the note under them.
 */
export default function Loading() {
  return (
    <div role="status" aria-busy="true">
      <div
        data-slot="loading-leave-pager"
        aria-hidden
        className="mb-3 flex min-h-11 items-center justify-between gap-2"
      >
        <Skeleton className="size-11 rounded-md md:size-(--button-h)" />
        <Skeleton className="h-4 w-28" />
        <Skeleton className="size-11 rounded-md md:size-(--button-h)" />
      </div>
      <OwnAttendanceDaysSkeleton label="Loading their attendance" />
      <div aria-hidden className="mt-3 flex h-4 items-center">
        <Skeleton className="h-3 w-36" />
      </div>
    </div>
  );
}
