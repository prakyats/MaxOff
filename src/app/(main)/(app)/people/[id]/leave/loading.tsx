import { CompLeaveLineSkeleton, OwnLeaveListSkeleton } from "@/modules/leave";

/**
 * A person's comp leave line with its Grant and their leave (2.4; the calm page, 23 Dec 2026) under the
 * layout's header and tabs (which stay painted): Coming up, then Past, as on the member's own /leave.
 */
export default function Loading() {
  return (
    <div role="status" aria-busy="true">
      <CompLeaveLineSkeleton grants />
      <OwnLeaveListSkeleton label="Loading their leave" />
    </div>
  );
}
