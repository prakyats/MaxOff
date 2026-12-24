import { LeaveBalanceStripSkeleton, OwnLeaveListSkeleton } from "@/modules/leave";

/**
 * The balance line, then the requests in their two groups under the layout's header and tabs (which stay
 * painted). No pager row: it only appears past 20 requests.
 */
export default function Loading() {
  return (
    <>
      <LeaveBalanceStripSkeleton />
      <OwnLeaveListSkeleton />
    </>
  );
}
