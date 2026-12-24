import { getCurrentMember } from "@/core/auth/server";
import { can } from "@/core/permissions";
import { PageHeader } from "@/core/ui/composites/page-header";
import { AlertsBarSkeleton, AlertsSkeleton } from "@/modules/notifications-center";

/**
 * Alerts' header, its row of controls (nothing chosen yet), the first day heading and the rows, traced per
 * role (ARCHITECTURE §14.1): a line an alert for the Owner and Admins, the whole text for the Crew. The
 * `(app)` layout already read the member for this request (`cache()`), so asking costs no query.
 */
export default async function Loading() {
  const member = await getCurrentMember();
  return (
    <>
      <PageHeader title="Alerts" />
      <AlertsBarSkeleton />
      <AlertsSkeleton calm={member !== null && can(member.role, "team.view")} />
    </>
  );
}
