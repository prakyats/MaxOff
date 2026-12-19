import { ChevronRightIcon, ListChecksIcon } from "lucide-react";
import type { Metadata } from "next";

import { listDefinitions } from "@/core/custom-fields/server";
import { startEarly } from "@/core/lib/start-early";
import { can } from "@/core/permissions";
import { requirePermission } from "@/core/permissions/server";
import { todayIST } from "@/core/time";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { PageHeader } from "@/core/ui/composites/page-header";
import { clientDueOf, clientWorkLine, listClientWorkSummaries } from "@/modules/client-work";
import { listClientSummaries } from "@/modules/clients";
import { ClientList } from "@/modules/clients/components/client-list";
import { NewClientDialog } from "@/modules/clients/components/new-client-dialog";

import { loadPeople } from "../[id]/client";

export const metadata: Metadata = { title: "Clients" };

/**
 * The client list (3.4, PRODUCT §4.4), opening on Active for everyone: the Owner sees every
 * client, with "New client" and the lifecycle behind ⋯; an Admin sees their assigned clients and,
 * since kickoff 7 amendment B, adds their own. "Client items" opens the cross-client item list
 * (7.3). Staff never
 * reach it. In the `(list)` route group so its skeleton never wraps a client (the 2.9 rule).
 */
export default async function ClientsPage() {
  // The reads start with the session read (ARCHITECTURE §19); an Admin's field definitions
  // are dropped.
  const reads = Promise.all([listClientSummaries(), loadPeople(), listDefinitions("client")]);
  // Each client's running deliverables, added up in SQL (RLS: the Owner's every client, an
  // Admin's own; v1.8 speed fix 3), join the first wave.
  const today = todayIST();
  const workRead = listClientWorkSummaries(today);
  startEarly(reads, workRead);
  const viewer = await requirePermission(["clients.manage", "clients.edit_assigned"]);
  const canManage = can(viewer.role, "clients.manage");
  // Kickoff 7 amendment B: an Admin adds a client too (theirs, Active from the start).
  const canCreate = can(viewer.role, "clients.create");
  // N4 (an Admin's) and PP-clients-1 (the Owner's): each client's running deliverables, and
  // PP-admin-10 its Due (late count, else the next date), from the same summed read.
  const [[clients, people, allDefinitions], summaries] = await Promise.all([reads, workRead]);
  const summaryOf = new Map(summaries.map((summary) => [summary.clientId, summary]));
  const work = Object.fromEntries(
    clients.map((client) => [client.id, clientWorkLine(summaryOf.get(client.id))]),
  );
  const due = Object.fromEntries(
    clients.flatMap((client) => {
      const summary = summaryOf.get(client.id);
      const entry = summary ? clientDueOf(summary) : null;
      return entry ? [[client.id, entry] as const] : [];
    }),
  );
  // v4.7.2: each client's open deliverables in any cycle, for the line naming the clients the
  // State filter hides that still have work (the same read).
  const openWork = Object.fromEntries(
    summaries.map((summary) => [summary.clientId, summary.openItems]),
  );
  const definitions = canCreate ? allDefinitions : [];

  const description = canManage
    ? "Every client, its Admin and state. New clients start as drafts."
    : "The clients you run.";

  return (
    <>
      <PageHeader
        title="Clients"
        description={description}
        help={description}
        actions={
          canCreate ? (
            <NewClientDialog
              admins={canManage ? people.assignees : []}
              definitions={definitions}
              own={!canManage}
            />
          ) : undefined
        }
      />
      <DrillLink
        href="/clients/items"
        data-slot="client-items-link"
        className="border-border bg-card mb-3 flex min-h-11 items-center gap-3 rounded-lg border px-4 py-2 text-sm"
      >
        <ListChecksIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 font-medium">Client deliverables</span>
        <span className="text-muted-foreground hidden text-xs sm:inline">Across every client</span>
        <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
      </DrillLink>
      <ClientList
        clients={clients}
        admins={canManage ? people.assignees : []}
        adminNames={canManage ? people.runnerNames : people.names}
        canManage={canManage}
        work={work}
        due={due}
        openWork={openWork}
        today={today}
      />
    </>
  );
}
