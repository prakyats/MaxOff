import {
  type ColumnNames,
  LineBar,
  PlainGroups,
  PlainGroupSkeleton,
} from "@/core/ui/composites/plain-list";

/**
 * The columns of a person's leave (`LeaveGroups`: their own list, and the Owner's of them) and its loading
 * outline, in a file of their own with no "use client": the loading screen draws them without the list's code. Dates, what it is, where it stands, ›:
 * from 38 rem of the list's own width, each as wide as its longest cell in any group. The laptop's look has
 * larger dates: there the first starts wider, so the outline and the list stand alike.
 */
export const OWN_LEAVE_COLUMNS =
  "@min-[38rem]/list:grid @min-[38rem]/list:grid-cols-[minmax(12rem,max-content)_minmax(12rem,max-content)_minmax(7rem,1fr)_auto] @min-[38rem]/list:gap-x-6 soft:@min-[60rem]/list:grid-cols-[minmax(15rem,max-content)_minmax(12rem,max-content)_minmax(7rem,1fr)_auto]";

/** What they hold, over the first group. */
export const OWN_LEAVE_NAMES: ColumnNames = {
  names: ["Dates", "Leave", "Status"],
  opens: "Opens the request",
};

function RowBars({ state }: { state: boolean }) {
  return (
    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5 @min-[38rem]/list:contents">
      <LineBar width="w-24" className="flex-1" />
      <LineBar width="w-20" className="order-last basis-full @min-[38rem]/list:order-none" />
      {state ? <LineBar width="w-16" className="shrink-0" /> : <span />}
    </span>
  );
}

/** Coming up, then Past: the two groups as they stand, two lines a row on a phone and one on a laptop. */
export function OwnLeaveListSkeleton({ label = "Loading your leave" }: { label?: string }) {
  return (
    <>
      <PlainGroups columns={OWN_LEAVE_COLUMNS}>
        <PlainGroupSkeleton rows={2} title="w-20" inColumns names={OWN_LEAVE_NAMES}>
          <RowBars state />
        </PlainGroupSkeleton>
        <PlainGroupSkeleton rows={4} title="w-8" inColumns>
          <RowBars state={false} />
        </PlainGroupSkeleton>
      </PlainGroups>
      <span className="sr-only">{label}</span>
    </>
  );
}
