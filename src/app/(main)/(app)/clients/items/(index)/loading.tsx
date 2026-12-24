import { FactRowsSkeleton } from "@/core/ui/composites/fact-row";
import { ListToolbarSkeleton } from "@/core/ui/composites/list-toolbar-skeleton";
import { PageHeader } from "@/core/ui/composites/page-header";
import { WorkRowsSkeleton } from "@/core/ui/composites/work-row";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { ByRole } from "@/core/ui/shell/by-role";
import type { ShellRole } from "@/core/ui/shell/viewer";

import { ITEMS_ORIGINS } from "../back";
import { itemsHelp } from "../copy";

/**
 * All deliverables (7.3; the calm Clients, owner 23 Dec 2026) traced: the title bar with its back,
 * the search and three filters (two to a line on a phone, one row from `md`), a group's heading and its
 * rows: a name, the client and when for the Owner; for an Admin the quiet line under the name, the step
 * it waits for and its bar.
 */
export default function Loading() {
  return <ByRole outline={DeliverablesOutline} roles={["owner", "admin"]} />;
}

function DeliverablesOutline({ role }: { role: ShellRole }) {
  const owner = role === "owner";
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading All deliverables"
      data-slot="loading-items"
    >
      <PageHeader
        title="All deliverables"
        help={itemsHelp(owner)}
        back={{ href: "/clients", label: "Clients", from: ITEMS_ORIGINS }}
      />
      <div aria-hidden className="flex flex-col gap-5">
        <ListToolbarSkeleton filters={owner ? 4 : 3} shape="grid" />
        {[4, 3].map((rows) => (
          <div key={rows} className="flex min-w-0 flex-col gap-2">
            <span className="flex h-5 items-center">
              <Skeleton className="h-4 w-24" />
            </span>
            {owner ? (
              <FactRowsSkeleton rows={rows} lead="none" />
            ) : (
              <WorkRowsSkeleton rows={rows} bar action={false} />
            )}
          </div>
        ))}
      </div>
      <span className="sr-only">Loading All deliverables</span>
    </div>
  );
}
