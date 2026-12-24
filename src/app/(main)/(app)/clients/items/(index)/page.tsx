import type { Metadata } from "next";

import { startEarly } from "@/core/lib/start-early";
import { requirePermission } from "@/core/permissions/server";
import { todayIST } from "@/core/time";
import { PageHeader } from "@/core/ui/composites/page-header";
import {
  itemRowView,
  listItemRows,
  listItemStages,
  sortByDue,
  stagesByItem,
} from "@/modules/client-work";
import { ItemList, type ItemListFilter } from "@/modules/client-work/components/item-list";

import { loadPeople } from "../../[id]/client";

import { ITEMS_ORIGINS } from "../back";
import { itemsHelp } from "../copy";

export const metadata: Metadata = { title: "All deliverables" };

const FILTERS: readonly ItemListFilter[] = ["live", "overdue", "on_hold"];

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * All deliverables (7.3 / 7.4; PRODUCT §4.7, kickoff 7 decision 19, amendment C E1; the calm Clients,
 * owner 23 Dec 2026; PERMISSIONS "Screens (phase 7)": `items.tick`, RLS decides the rows): every open
 * deliverable (amendment D3) of the clients the viewer runs (an Admin) or of every client (the Owner),
 * under when it needs them, late first. `?filter=overdue` is where the overdue notice and the weekly
 * digest land (`app.client_items_overdue_link()`); `?client=`, `?admin=` (the Owner) and `?project=`
 * narrow it. A drill-down from Clients, a client, Today or a notification: back returns there.
 */
export default async function ClientItemsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const reads = Promise.all([listItemRows({ states: ["open"] }), loadPeople()]);
  startEarly(reads);
  const [viewer, params] = await Promise.all([requirePermission("items.tick"), searchParams]);
  const [rows, people] = await reads;
  // Each deliverable's own stages, for its bar and the step it waits for (6b.11 (5)).
  const stages = stagesByItem(await listItemStages(rows.map((row) => row.id)));
  const today = todayIST();
  const filter = first(params.filter);
  const owner = viewer.role === "owner";

  return (
    <>
      <PageHeader
        title="All deliverables"
        help={itemsHelp(owner)}
        back={{ href: "/clients", label: "Clients", from: ITEMS_ORIGINS }}
      />
      <ItemList
        rows={sortByDue(
          rows.map((row) =>
            itemRowView(
              row,
              today,
              (stages.get(row.id) ?? []).map((stage) => ({
                name: stage.name,
                done: stage.doneAt !== null,
              })),
            ),
          ),
        )}
        owner={owner}
        admins={
          owner
            ? people.assignees
                .filter((one) => !one.owner)
                .map((one) => ({ id: one.id, name: one.name }))
            : []
        }
        ownerId={people.ownerId}
        initial={{
          filter: FILTERS.find((value) => value === filter) ?? "live",
          client: first(params.client) ?? "all",
          admin: first(params.admin) ?? "all",
          project: first(params.project) ?? "all",
        }}
      />
    </>
  );
}
