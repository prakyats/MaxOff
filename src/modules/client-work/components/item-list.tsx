"use client";

import { ListChecksIcon } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import type { DataTableFilter, DataTableView } from "@/core/ui/composites/data-table-view";
import { applyView } from "@/core/ui/composites/data-table-view";
import { EmptyState } from "@/core/ui/composites/empty-state";
import { FactRow } from "@/core/ui/composites/fact-row";
import { ListRows } from "@/core/ui/composites/list-row";
import { ListToolbar, NoMatch } from "@/core/ui/composites/list-view";
import { WorkRow } from "@/core/ui/composites/work-row";
import { replaceViewAddress } from "@/core/ui/navigation/view-address";
import { closeOverlaysThen } from "@/core/ui/overlay/overlay-history";

import { dueAlert, dueGroups } from "../domain/due-words";
import type { ItemRowView } from "../domain/views";

import { StageProgress } from "./stage-progress";

/** Amendment D3: done is approved at once, so the list holds open deliverables (late or not). */
export type ItemListFilter = "live" | "overdue" | "on_hold";

const ALL = "all";
/** The Owner's own clients, one choice (v3.0.1): no Admin, or run by the Owner. */
const YOURS = "none";

export type ItemListAdmin = { id: string; name: string };

/**
 * All deliverables (7.3 / 7.4; PRODUCT §4.7, kickoff 7 decision 19, amendments C E1 and D3; the calm
 * Clients, owner 23 Dec 2026): every open deliverable the viewer may see, **under when it needs
 * them**: Late, This week, Later, No date, On hold. The Owner reads a name, the client (another month's
 * says which) and how late, with who runs it, or when; an Admin also the project, how far it is and the step it waits for. A tap opens the
 * deliverable.
 *
 * The search and the filters are **view controls** (the address is replaced, never pushed: one back
 * leaves the list, §14.2 d): Open, Overdue (`?filter=overdue`, where the overdue notice and the weekly
 * digest land) or On hold; the client; for the Owner whose client; and the project.
 */
export function ItemList({
  rows,
  owner,
  admins,
  ownerId = null,
  initial,
}: {
  /** In the order they are read: what matters first (`sortByDue`). */
  rows: readonly ItemRowView[];
  owner: boolean;
  /** The Owner's: whose clients. */
  admins: readonly ItemListAdmin[];
  /** The Owner's id: a client the Owner runs is in "Yours" (v3.0.1). */
  ownerId?: string | null;
  initial: { filter: ItemListFilter; client: string; admin: string; project: string };
}) {
  const [view, setView] = useState<DataTableView>({ query: "", filters: { ...initial } });
  const latest = useRef(view);
  const client = view.filters.client ?? ALL;

  const filters = useMemo<DataTableFilter<ItemRowView>[]>(() => {
    const named = (pairs: Iterable<readonly [string, string]>) =>
      [...new Map(pairs).entries()]
        .sort((a, b) => a[1].localeCompare(b[1]))
        .map(([value, label]) => ({ value, label }));
    return [
      {
        id: "filter",
        label: "State",
        options: [
          { value: "live", label: "Open" },
          { value: "overdue", label: "Overdue" },
          // v1.9 W8: a held project's deliverables, apart (the Reports' "On hold · n deliverables").
          { value: "on_hold", label: "On hold" },
        ],
        defaultValue: "live",
        match: (row, value) =>
          value === "live" || row.due.status === (value === "overdue" ? "late" : "on_hold"),
      },
      {
        id: "client",
        label: "Client",
        options: [
          { value: ALL, label: "Every client" },
          ...named(rows.map((row) => [row.clientId, row.clientName] as const)),
        ],
        defaultValue: ALL,
        match: (row, value) => value === ALL || row.clientId === value,
      },
      ...(owner
        ? [
            {
              id: "admin",
              label: "Admin",
              options: [
                { value: ALL, label: "All Admins" },
                { value: YOURS, label: "Yours" },
                ...admins.map((admin) => ({ value: admin.id, label: admin.name })),
              ],
              defaultValue: ALL,
              match: (row: ItemRowView, value: string) =>
                value === ALL ||
                (value === YOURS
                  ? row.adminId === null || row.adminId === ownerId
                  : row.adminId === value),
            },
          ]
        : []),
      {
        id: "project",
        label: "Project",
        options: [
          { value: ALL, label: "Every project" },
          ...named(
            rows
              .filter((row) => client === ALL || row.clientId === client)
              .map((row) => [row.projectId, row.projectName] as const),
          ),
        ],
        defaultValue: ALL,
        match: (row, value) => value === ALL || row.projectId === value,
      },
    ];
  }, [rows, owner, admins, ownerId, client]);

  // Whom to ask about a late one (owner 23 Dec 2026): an Admin's first name, never the Owner's own.
  const firstNames = new Map(
    admins
      .filter((admin) => admin.id !== ownerId)
      .map((admin) => [admin.id, admin.name.split(" ")[0]]),
  );
  const search = {
    label: "Search deliverables",
    placeholder: "Search",
    text: (row: ItemRowView) => `${row.title} ${row.clientName} ${row.projectName}`,
  };
  const shown = applyView(rows, view, search, filters);
  const narrowed =
    view.query.trim() !== "" ||
    filters.some((filter) => (view.filters[filter.id] ?? "") !== filter.defaultValue);

  function change(next: DataTableView) {
    const merged = { ...next, filters: { ...next.filters } };
    // A project of another client no longer applies.
    const project = merged.filters.project ?? ALL;
    if (
      project !== ALL &&
      !rows.some(
        (row) =>
          row.projectId === project &&
          (merged.filters.client === ALL || row.clientId === merged.filters.client),
      )
    ) {
      merged.filters.project = ALL;
    }
    const filtersChanged = filters.some(
      (filter) => merged.filters[filter.id] !== latest.current.filters[filter.id],
    );
    setView(merged);
    latest.current = merged;
    // The search text never enters the address (ARCHITECTURE §18.2).
    if (!filtersChanged) return;
    // A filter is chosen inside its open select, whose layer owns the current history entry:
    // that entry is backed out first, so the page's own entry keeps the view (as `DataTable`).
    closeOverlaysThen(() => replaceViewAddress(addressOf(latest.current, filters)));
  }

  const everything: DataTableView = {
    query: "",
    filters: Object.fromEntries(filters.map((filter) => [filter.id, filter.defaultValue])),
  };

  return (
    <div className="flex flex-col gap-5" data-slot="item-list">
      <ListToolbar search={search} filters={filters} view={view} onChange={change} shape="grid" />
      {shown.length > 0 ? (
        dueGroups(shown).map((group) => (
          <section
            key={group.key}
            aria-labelledby={`items-${group.key}`}
            data-slot="item-group"
            data-group={group.key}
            className="flex min-w-0 flex-col gap-2"
          >
            <h2 id={`items-${group.key}`} className="text-group font-semibold">
              {group.label}
              <span className="text-muted-foreground font-normal"> · {group.rows.length}</span>
            </h2>
            <ListRows label={group.label} slot="item-list-rows">
              {group.rows.map((row) =>
                owner ? (
                  <OwnerItem key={row.id} row={row} admin={firstNames.get(row.adminId ?? "")} />
                ) : (
                  <AdminItem key={row.id} row={row} />
                ),
              )}
            </ListRows>
          </section>
        ))
      ) : narrowed ? (
        <NoMatch title="No deliverables match" onShowEverything={() => change(everything)} />
      ) : (
        <EmptyState
          icon={ListChecksIcon}
          title="No open deliverables."
          description="Deliverables of every client's current work show here."
        />
      )}
    </div>
  );
}

/** What is wrong, said once: a group named No date or On hold has said it for its rows. */
function alertOf(row: ItemRowView) {
  return row.due.status === "late" ? dueAlert(row.due) : null;
}

/** The Owner's: the name, the client and another month's name, and when, or who runs it and how late. */
function OwnerItem({ row, admin }: { row: ItemRowView; admin: string | undefined }) {
  const alert = alertOf(row);
  const last = alert ? admin : row.due.when;
  return (
    <FactRow
      slot="item-list-row"
      href={row.href}
      title={row.title}
      fact={[row.clientName, row.month, last].filter(Boolean).join(" · ")}
      alert={alert}
    />
  );
}

/** An Admin's: the name, when and where it belongs, how far it is and the step it waits for. */
function AdminItem({ row }: { row: ItemRowView }) {
  const step = row.nextStage ? `Next:\u00a0${row.nextStage}` : null;
  const where = [row.due.when, row.clientName, row.projectName, row.month];
  return (
    <WorkRow
      slot="item-list-row"
      href={row.href}
      title={row.title}
      alert={alertOf(row)}
      meta={where.filter(Boolean).join(" · ")}
      metaNarrow={[...where, row.meter ? `${row.meter.done}/${row.meter.total}` : null, step]
        .filter(Boolean)
        .join(" · ")}
      trailing={
        step || row.meter ? (
          <span className="flex items-center gap-3">
            {step ? <span className="text-muted-foreground text-sm">{step}</span> : null}
            {row.meter ? (
              <StageProgress done={row.meter.done} next={row.meter.next} total={row.meter.total} />
            ) : null}
          </span>
        ) : null
      }
    />
  );
}

/** The address of a view: the defaults left out, whatever else the address says left alone. */
function addressOf(view: DataTableView, filters: readonly DataTableFilter<ItemRowView>[]): string {
  const params = new URLSearchParams(window.location.search);
  for (const filter of filters) {
    const value = view.filters[filter.id] ?? filter.defaultValue;
    if (value === filter.defaultValue) params.delete(filter.id);
    else params.set(filter.id, value);
  }
  const query = params.toString();
  return `${window.location.pathname}${query ? `?${query}` : ""}`;
}
