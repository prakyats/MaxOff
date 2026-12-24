import { can } from "@/core/permissions";
import { PageHeader } from "@/core/ui/composites/page-header";
import { ByRole } from "@/core/ui/shell/by-role";
import type { ShellRole } from "@/core/ui/shell/viewer";
import { AlertsBarSkeleton, AlertsSkeleton } from "@/modules/notifications-center";

/**
 * Alerts' header, its row of controls (nothing chosen yet), the first day heading and the rows, traced per
 * role (ARCHITECTURE §14.1): a line an alert for the Owner and Admins, the whole text for the Crew.
 */
export default function Loading() {
  return <ByRole outline={AlertsOutline} />;
}

function AlertsOutline({ role }: { role: ShellRole }) {
  return (
    <>
      <PageHeader title="Alerts" />
      <AlertsBarSkeleton />
      <AlertsSkeleton calm={can(role, "team.view")} />
    </>
  );
}
