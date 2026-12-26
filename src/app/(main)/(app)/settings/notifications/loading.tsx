import { ReachabilityListSkeleton } from "@/core/notifications/components/reachability-list";
import { FoldCardSkeleton } from "@/core/ui/composites/fold-card";
import { PageLoading } from "@/core/ui/composites/loading-state";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { ByRole } from "@/core/ui/shell/by-role";
import type { ShellRole } from "@/core/ui/shell/viewer";

import { FROM_TODAY } from "../../today/back";
import { SETTINGS_HEADERS } from "../headers";

/**
 * Traces `page.tsx` (ARCHITECTURE §14.1): the "Can't be reached" heading, then its cards (the
 * name over the reason, 64px each). The Owner's: the few who can't be reached, then "Can be reached"
 * as its one closed line. The emails held back and the server warning stand between the two only when
 * there are any, so nothing above the first card depends on them.
 */
export default function Loading() {
  return <ByRole outline={ReachabilityOutline} roles={["owner", "admin"]} />;
}

function ReachabilityOutline({ role }: { role: ShellRole }) {
  const owner = role === "owner";
  return (
    <PageLoading
      title="Notifications"
      {...SETTINGS_HEADERS.notifications}
      shape="cards"
      back={{ href: "/settings", label: "Settings", from: FROM_TODAY }}
    >
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading Notifications"
        data-slot="loading-reachability"
        className="flex max-w-2xl flex-col gap-6"
      >
        <div className="flex flex-col gap-3">
          <span className="flex h-5 items-center">
            <Skeleton className="h-3.5 w-28" />
          </span>
          <ReachabilityListSkeleton rows={owner ? 2 : 4} />
        </div>
        {owner ? <FoldCardSkeleton /> : null}
        <span className="sr-only">Loading Notifications</span>
      </div>
    </PageLoading>
  );
}
