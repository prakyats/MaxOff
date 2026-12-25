import { LineBar, PlainGroups, PlainGroupSkeleton } from "@/core/ui/composites/plain-list";
import { Skeleton } from "@/core/ui/primitives/skeleton";

/**
 * The columns of the member's claims (`OwnClaimsList`) and its loading outline, in a file of their own with
 * no "use client": the loading screen draws them without the list's code. What it was, what for and which
 * day, how much, ›. From 60 rem of the list's own width the first is always 19 rem (18 rem of words; a longer
 * text wraps); from 38 rem the two share the room. The groups stand in one set of them.
 */
export const OWN_CLAIMS_COLUMNS =
  "@min-[38rem]/list:grid @min-[38rem]/list:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto] @min-[38rem]/list:gap-x-6 @min-[60rem]/list:grid-cols-[19rem_minmax(0,1fr)_auto_auto]";

function RowBars() {
  return (
    <>
      <span className="flex min-w-0 flex-1 flex-col @min-[38rem]/list:contents">
        <LineBar width="w-44" />
        <LineBar width="w-32" />
      </span>
      <LineBar width="w-10" className="shrink-0" />
    </>
  );
}

/** Two groups as they stand: the first with Add expense beside its name. */
export function OwnClaimsListSkeleton() {
  return (
    <PlainGroups columns={OWN_CLAIMS_COLUMNS}>
      <PlainGroupSkeleton
        rows={2}
        title="w-28"
        action={<Skeleton className="h-11 w-28 rounded-lg md:h-(--button-h)" />}
        inColumns
      >
        <RowBars />
      </PlainGroupSkeleton>
      <PlainGroupSkeleton rows={1} title="w-40" inColumns>
        <RowBars />
      </PlainGroupSkeleton>
      <span data-slot="loading-own-claims" className="sr-only">
        Loading your expense claims
      </span>
    </PlainGroups>
  );
}
