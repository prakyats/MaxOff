import { can } from "@/core/permissions";
import {
  ApprovalGroupSkeleton,
  ApprovalListSkeleton,
} from "@/core/ui/composites/approval-group-skeleton";
import { PageHeader } from "@/core/ui/composites/page-header";
import { ByRole } from "@/core/ui/shell/by-role";
import type { ShellRole } from "@/core/ui/shell/viewer";

import { ApprovalColumns } from "./columns";

const DESCRIPTION = "Everything waiting for your decision, oldest first.";

/**
 * One Approvals screen, grouped, no tabs (2.4), traced row for row. The Owner's (22 Dec 2026): in its
 * two columns, Attendance with its oldest three and "Show all", Leave, then Expenses and the Crew's
 * tasks, each a heading and one-line rows (`ApprovalListSkeleton`). An Admin's: the one group, the tasks
 * they check (4.5), its rows with two actions (`ApprovalGroupSkeleton`).
 */
export default function Loading() {
  return <ByRole outline={ApprovalsOutline} roles={["owner", "admin"]} />;
}

function ApprovalsOutline({ role }: { role: ShellRole }) {
  const decides = can(role, "attendance.decide");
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
