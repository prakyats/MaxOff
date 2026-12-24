import { LineBar, PlainGroupSkeleton } from "@/core/ui/composites/plain-list";
import { Skeleton } from "@/core/ui/primitives/skeleton";

/**
 * The columns of the member's extra work (`OwnNotesList`) and its loading outline, in a file of their own
 * with no "use client": the loading screen draws them without the list's code. What they did, the day, the
 * Owner's answer, ›. A row's own padding counts in the first and the last column (a subgrid), so 19 rem is
 * 18 rem of words.
 */
export const OWN_NOTES_COLUMNS =
  "@min-[38rem]/list:grid @min-[38rem]/list:grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,1fr)_auto] @min-[38rem]/list:gap-x-6 @min-[60rem]/list:grid-cols-[19rem_18rem_minmax(0,1fr)_auto]";

export function OwnNotesListSkeleton() {
  return (
    <>
      <PlainGroupSkeleton
        rows={3}
        action={<Skeleton className="h-11 w-24 rounded-lg md:h-(--button-h) md:w-20" />}
        columns={OWN_NOTES_COLUMNS}
      >
        <span className="flex min-w-0 flex-1 flex-col @min-[38rem]/list:contents">
          <LineBar width="w-44" />
          <LineBar width="w-40" />
          <LineBar width="w-36" />
        </span>
      </PlainGroupSkeleton>
      <span className="sr-only">Loading your extra work</span>
    </>
  );
}
