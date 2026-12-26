import { can } from "@/core/permissions";
import { FactRowsSkeleton } from "@/core/ui/composites/fact-row";
import { ListToolbarSkeleton } from "@/core/ui/composites/list-toolbar-skeleton";
import { PageHeader } from "@/core/ui/composites/page-header";
import { WorkRowsSkeleton } from "@/core/ui/composites/work-row";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { ByRole } from "@/core/ui/shell/by-role";
import type { ShellRole } from "@/core/ui/shell/viewer";

import { clientsHelp } from "./copy";

/**
 * The client list (3.4; the calm Clients, owner 23 Dec 2026) traced: "New client" (the FAB on a
 * phone), the search box and the filters (two for the Owner, state and Admin; one for an Admin), then
 * the rows: a logo, the name and its one fact for the Owner; for an Admin the quiet line under the name
 * and the next date beside it; then All deliverables' own row. In the `(list)` group so it never wraps
 * a client's page (the 2.9 rule).
 */
export default function Loading() {
  return <ByRole outline={ClientsOutline} roles={["owner", "admin"]} />;
}

function ClientsOutline({ role }: { role: ShellRole }) {
  const owner = can(role, "clients.manage");
  return (
    <>
      <PageHeader
        title="Clients"
        help={clientsHelp(owner)}
        actions={<Skeleton aria-hidden data-slot="loading-fab" className="w-32" />}
      />
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading Clients"
        data-slot="loading-clients"
        className="flex flex-col gap-4"
      >
        <ListToolbarSkeleton filters={owner ? 2 : 1} />
        {owner ? (
          <FactRowsSkeleton rows={5} lead="logo" />
        ) : (
          <WorkRowsSkeleton rows={5} lead side action={false} />
        )}
        <FactRowsSkeleton rows={1} lead="none" roomy />
        <span className="sr-only">Loading Clients</span>
      </div>
    </>
  );
}
