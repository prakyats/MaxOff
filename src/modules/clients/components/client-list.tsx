"use client";

import { BriefcaseIcon } from "lucide-react";
import { useMemo, useState } from "react";

import type { DataTableFilter } from "@/core/ui/composites/data-table-view";
import { EmptyState } from "@/core/ui/composites/empty-state";
import { FactRow, MoreRow } from "@/core/ui/composites/fact-row";
import { ListRows } from "@/core/ui/composites/list-row";
import { FilteredRows } from "@/core/ui/composites/filtered-rows";
import { type ListOrder, OrderWords } from "@/core/ui/composites/order-words";
import { WorkRow } from "@/core/ui/composites/work-row";
import { Button } from "@/core/ui/primitives/button";

import {
  ALL,
  assigneeLabel,
  CLIENT_STATE_LABELS,
  CLIENT_STATES,
  type ClientOrder,
  type ClientAssignee,
  type ClientDueWords,
  type ClientSummary,
  matchesAdmin,
  matchesState,
  NO_ADMIN,
  orderClients,
  otherClientsWithWorkLine,
} from "../domain/clients";

import { ClientLogo } from "./client-logo";

/** A phone shows ten rows, then the rest on a tap (ARCHITECTURE §14.1); a laptop shows them all. */
const PHONE_ROWS = 10;

/**
 * Clients, calm (owner 23 Dec 2026): **late first, then the nearest date**. The Owner reads a name and
 * its one fact ("3 late", or "Next 26 Dec"); an Admin also how much is open and done, and the next date
 * beside what is late. Everything else is one tap in: who runs it, its state and its ⋯ on the client's
 * page. A state is said here only when it is not Active.
 *
 * **On a laptop the list can be ordered** by what its columns gave until now ("Client · State · Admin ·
 * Due", `OrderWords`); it opens on Due, and a phone keeps that one.
 *
 * Search by name (a client's city and legal name find it too) and the State and Admin filters are view
 * controls (the URL keeps them with a replace, §14.2 d). Every list opens on Active, "All states" one
 * tap away (the Owner's by kickoff 3, an Admin's by the 3B review); a client the State filter hides
 * whose work still runs is named under the list. **All deliverables** is the last row, with how many
 * are late across them all. Never money (invariant 2).
 */
export function ClientList({
  clients,
  admins,
  canManage,
  due,
  work,
  openWork = {},
  lateInAll,
}: {
  clients: readonly ClientSummary[];
  /** Who may run a client (the Owner first, then the active Admins; v3.0.1), for the Owner's filter. */
  admins: readonly ClientAssignee[];
  /** The Owner's list; an Admin's holds only the clients they run. */
  canManage: boolean;
  /** Each client's late count and next date in words (absent: nothing open and dated). */
  due: Readonly<Record<string, ClientDueWords>>;
  /** An Admin's quiet line per client: "7 open · 1 of 6 done". */
  work: Readonly<Record<string, string>>;
  /** Each client's open deliverables in any cycle (v4.7.2), for the line naming hidden ones. */
  openWork?: Readonly<Record<string, number>>;
  /** Late across every client the viewer sees, whatever the filter: All deliverables' own count. */
  lateInAll: number;
}) {
  const [all, setAll] = useState(false);
  const ownerId = admins.find((admin) => admin.owner)?.id ?? null;
  const [order, setOrder] = useState<ListOrder<ClientOrder>>({ by: "due", reversed: false });
  const adminNames = useMemo(
    // Who runs one client, named for the Owner: their own reads "(yours)" (WORKFLOWS §4).
    () =>
      new Map(
        admins.map((admin) => [admin.id, admin.owner ? `${admin.name} (yours)` : admin.name]),
      ),
    [admins],
  );
  const adminOf = (client: ClientSummary) =>
    client.adminId === null ? null : (adminNames.get(client.adminId) ?? null);
  const sorted = orderClients(clients, order, { due, openWork, adminOf });

  const filters = useMemo<DataTableFilter<ClientSummary>[]>(() => {
    const state: DataTableFilter<ClientSummary> = {
      id: "state",
      label: "State",
      options: [
        { value: ALL, label: "All states" },
        ...CLIENT_STATES.map((value) => ({ value, label: CLIENT_STATE_LABELS[value] })),
      ],
      // The Owner's and an Admin's list both open on Active (owner decisions 2026-09-27).
      defaultValue: "active",
      match: matchesState,
    };
    if (!canManage) return [state];
    return [
      state,
      {
        id: "admin",
        label: "Admin",
        options: [
          { value: ALL, label: "All Admins" },
          // The Owner's own clients, one choice (v3.0.1): no Admin, or run by the Owner.
          { value: NO_ADMIN, label: "Yours" },
          ...admins
            .filter((admin) => !admin.owner)
            .map((admin) => ({ value: admin.id, label: assigneeLabel(admin) })),
        ],
        defaultValue: ALL,
        match: (client, value) => matchesAdmin(client, value, ownerId),
      },
    ];
  }, [admins, canManage, ownerId]);

  return (
    <FilteredRows
      data={sorted}
      search={{
        label: "Search clients",
        placeholder: "Search by name",
        text: (client) => [client.name, client.legalName, client.city].filter(Boolean).join(" "),
      }}
      filters={filters}
      end={
        <OrderWords
          slot="clients-order"
          words={[
            { by: "name", label: "Client" },
            { by: "state", label: "State" },
            ...(canManage ? [{ by: "admin", label: "Admin" } as const] : []),
            { by: "work", label: "Deliverables" },
            { by: "due", label: "Due" },
          ]}
          order={order}
          onOrder={setOrder}
        />
      }
      noMatchTitle="No clients match"
      emptyState={
        <EmptyState
          icon={BriefcaseIcon}
          title={canManage ? "No clients yet" : "No clients assigned to you yet"}
          description={
            canManage
              ? "Add the first client; assign an Admin and activate it when work starts."
              : "The Owner assigns clients to Admins. Yours appear here."
          }
        />
      }
      below={(view, setFilter) => {
        // A client the State filter hides but whose projects still run is named here, never
        // out of sight (the Owner's audit, 19 Dec 2026). A tap shows every state.
        const line = otherClientsWithWorkLine(
          clients,
          view.filters.state ?? "active",
          (id) => openWork[id] ?? 0,
        );
        return (
          <>
            {line ? (
              <Button
                variant="ghost"
                size="sm"
                // At large system text the line wraps instead of pushing past the phone's edge.
                className="h-auto min-h-11 max-w-full self-start py-1 text-left whitespace-normal underline underline-offset-4 md:min-h-7"
                data-slot="clients-hidden-with-work"
                onClick={() => setFilter("state", ALL)}
              >
                {line}
              </Button>
            ) : null}
            <ListRows label="Every client's work" slot="client-items-link">
              <FactRow
                slot="all-deliverables"
                roomy
                href="/clients/items"
                title="All deliverables"
                alert={lateInAll > 0 ? { label: `${lateInAll} late`, tone: "danger" } : null}
              />
            </ListRows>
          </>
        );
      }}
    >
      {(rows) => (
        <ListRows label="Clients" slot="clients">
          {rows.map((client, index) => {
            const facts = due[client.id];
            const late = facts?.late ?? 0;
            const row = {
              slot: "client-row",
              data: {
                "data-client": client.id,
                "data-more": !all && index >= PHONE_ROWS ? "" : undefined,
              },
              href: `/clients/${client.id}`,
              lead: <ClientLogo fileId={client.logoFileId} name={client.name} />,
              alert: late > 0 ? ({ label: `${late} late`, tone: "danger" } as const) : null,
            };
            // Ordered by its state, its Admin or its deliverables, a row says that too (an Admin's always
            // says its deliverables).
            const state =
              client.state === "active" && order.by !== "state"
                ? null
                : CLIENT_STATE_LABELS[client.state];
            const runs = order.by === "admin" ? (adminOf(client) ?? "No Admin yet") : null;
            const open = order.by === "work" ? `${openWork[client.id] ?? 0} open` : null;
            return canManage ? (
              <FactRow
                key={client.id}
                {...row}
                roomy
                title={client.name}
                note={[state, runs, open].filter(Boolean).join(" · ") || null}
                fact={late > 0 ? undefined : (facts?.next ?? (state ? undefined : "Nothing due"))}
              />
            ) : (
              <WorkRow
                key={client.id}
                {...row}
                title={
                  <>
                    {client.name}
                    {state ? (
                      <span className="text-muted-foreground font-normal"> · {state}</span>
                    ) : null}
                  </>
                }
                meta={work[client.id]}
                side={facts?.next ?? (late > 0 ? null : "Nothing due")}
              />
            );
          })}
          {!all && rows.length > PHONE_ROWS ? (
            <MoreRow slot="clients-more" className="md:hidden" onOpen={() => setAll(true)}>
              {rows.length - PHONE_ROWS} more
            </MoreRow>
          ) : null}
        </ListRows>
      )}
    </FilteredRows>
  );
}
