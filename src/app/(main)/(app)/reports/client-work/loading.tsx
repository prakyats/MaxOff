import { todayIST } from "@/core/time";
import { PageHeader } from "@/core/ui/composites/page-header";
import { AdminWorkSkeleton } from "@/modules/reports";
import { PendingClientWork } from "@/modules/reports/components/pending-client-work";
import { PendingTeamStrip } from "@/modules/reports/components/pending-team-strip";

import { FROM_TODAY } from "../../today/back";
import { CLIENT_WORK_DESCRIPTION } from "../copy";
import { ClientWorkSkeleton } from "./client-work-skeleton";

/**
 * Client work, traced (ARCHITECTURE §14.1): the same header, By client · By Admin and the period
 * switch (both as the address asks) and its pager row, then that view's own skeleton (`ClientWorkSkeleton`, also its
 * `<Suspense>` fallback).
 */
export default function Loading() {
  const today = todayIST();
  const strip = <PendingTeamStrip today={today} />;
  return (
    <>
      <PageHeader
        back={{ href: "/reports", label: "Reports", from: FROM_TODAY }}
        title="Client work"
        description={CLIENT_WORK_DESCRIPTION}
        help={CLIENT_WORK_DESCRIPTION}
      />
      <PendingClientWork
        today={today}
        base="/reports/client-work"
        byClient={<ClientWorkSkeleton slot="loading-client-work-route" strip={strip} />}
        byAdmin={<AdminWorkSkeleton slot="loading-client-work-route" strip={strip} />}
      />
    </>
  );
}
