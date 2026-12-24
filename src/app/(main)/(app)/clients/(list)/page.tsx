import type { Metadata } from "next";

import { listDefinitions } from "@/core/custom-fields/server";
import { startEarly } from "@/core/lib/start-early";
import { can } from "@/core/permissions";
import { requirePermission } from "@/core/permissions/server";
import { todayIST } from "@/core/time";
import { PageHeader } from "@/core/ui/composites/page-header";
import {
  clientDueOf,
  clientWorkLine,
  listClientWorkSummaries,
  whenWords,
} from "@/modules/client-work";
import { listClientSummaries } from "@/modules/clients";
import { ClientList } from "@/modules/clients/components/client-list";
import { NewClientDialog } from "@/modules/clients/components/new-client-dialog";

import { loadPeople } from "../[id]/client";

import { clientsHelp } from "./copy";

export const metadata: Metadata = { title: "Clients" };

/** A client with no deliverables running now (N4). */
const NO_WORK = "Nothing running now";

/**
 * The client list (3.4, PRODUCT §4.4; the calm Clients, owner 23 Dec 2026), opening on Active for
 * everyone, what is late first: the Owner sees every client, with "New client"; an Admin sees their
 * assigned clients and, since kickoff 7 amendment B, adds their own. "All deliverables" under it opens
 * the cross-client list (7.3). Staff never reach it. In the `(list)` route group so its skeleton never
 * wraps a client (the 2.9 rule).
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
  // PP-admin-10: each client's late count and next date; N4: an Admin's quiet line, how much is open
  // and done. Both from the same summed read, as All deliverables' own late count.
  const [[clients, people, allDefinitions], summaries] = await Promise.all([reads, workRead]);
  const summaryOf = new Map(summaries.map((summary) => [summary.clientId, summary]));
  const due = Object.fromEntries(
    clients.flatMap((client) => {
      const summary = summaryOf.get(client.id);
      const entry = summary ? clientDueOf(summary) : null;
      if (!entry) return [];
      const when = entry.next ? whenWords(entry.next, today) : null;
      return [
        [
          client.id,
          {
            late: entry.late,
            nextDate: entry.next,
            // Mid-sentence: "Next tomorrow", "Next 26 Dec".
            next: when ? `Next ${when.replace(/^To/, "to")}` : null,
          },
        ] as const,
      ];
    }),
  );
  const work = canManage
    ? {}
    : Object.fromEntries(
        clients.map((client) => [client.id, clientWorkLine(summaryOf.get(client.id)) ?? NO_WORK]),
      );
  // v4.7.2: each client's open deliverables in any cycle, for the line naming the clients the
  // State filter hides that still have work (the same read).
  const openWork = Object.fromEntries(
    summaries.map((summary) => [summary.clientId, summary.openItems]),
  );
  const definitions = canCreate ? allDefinitions : [];

  return (
    <>
      <PageHeader
        title="Clients"
        help={clientsHelp(canManage)}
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
      <ClientList
        clients={clients}
        admins={canManage ? people.assignees : []}
        canManage={canManage}
        due={due}
        work={work}
        openWork={openWork}
        lateInAll={summaries.reduce((sum, summary) => sum + summary.late, 0)}
      />
    </>
  );
}
