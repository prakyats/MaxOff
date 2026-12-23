import { getCurrentMember } from "@/core/auth/server";
import { can } from "@/core/permissions";
import {
  ApprovalGroupSkeleton,
  ApprovalListSkeleton,
} from "@/core/ui/composites/approval-group-skeleton";
import { PageHeader } from "@/core/ui/composites/page-header";

import { ApprovalColumns } from "./columns";

const DESCRIPTION = "Everything waiting for your decision, oldest first.";

/**
 * One Approvals screen, grouped, no tabs (2.4), traced row for row. The Owner's (22 Dec 2026): in its
 * two columns, Attendance with its oldest three and "Show all", Leave, then Expenses and the Crew's
 * tasks, each a heading and one-line rows (`ApprovalListSkeleton`). An Admin's: the one group, the tasks
 * they check (4.5), its rows with two actions (`ApprovalGroupSkeleton`). The `(app)` layout already
 * resolved the member for this request (`cache()`), so asking costs no query.
 */
export default async function Loading() {
  const member = await getCurrentMember();
  const decides = member !== null && can(member.role, "attendance.decide");
  return (
    <>
      <PageHeader
        title="Approvals"
        description={decides ? undefined : DESCRIPTION}
        help={DESCRIPTION}
      />
      {decides ? (
        <ApprovalColumns
          loading
          people={
            <>
              <ApprovalListSkeleton rows={3} action more />
              <ApprovalListSkeleton rows={2} action />
            </>
          }
          work={
            <>
              <ApprovalListSkeleton rows={1} opens />
              <ApprovalListSkeleton rows={2} action />
            </>
          }
        />
      ) : (
        <div data-slot="loading-approvals">
          <ApprovalGroupSkeleton rows={3} />
          <span className="sr-only">Loading approvals</span>
        </div>
      )}
    </>
  );
}
