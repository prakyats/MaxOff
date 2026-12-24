import "server-only";

import { createServerSupabase } from "@/core/db/server";
import { addISTDays, type ISODate, toISTDate } from "@/core/time";

import type { ClientOpenItem } from "../domain/dates";
import type {
  ClientState,
  ItemRow,
  ItemStage,
  ItemState,
  ProjectState,
  Recurrence,
} from "../domain/types";

import { allPages, byChunks, ITEM_COLUMNS, toItem } from "./projects";

/**
 * The reads that cross projects and clients (7.3 / 7.4): the cross-client item list, Today's
 * Client work and Needs you counts, the carry screen, the calendar's
 * planned dates and the work report's item facts. All under RLS: the Owner reads every client's
 * items, an Admin only their clients', Crew none. Each list is read page by page (PostgREST's
 * 1000-row limit, 6A mechanics (1)); a count is a head request.
 */

const ROW_SELECT = `${ITEM_COLUMNS}, project:projects!project_items_project_id_fkey!inner(name, recurrence, client_id, held_at, delivery_date, client:clients!projects_client_id_fkey!inner(name, admin_id, state)), cycle:project_cycles!project_items_cycle_id_fkey!inner(label, period_end)`;

type Embedded = {
  project: {
    name: string;
    recurrence: Recurrence;
    client_id: string;
    held_at: string | null;
    /** Absent from the project page's own read (`project_page()`), which knows its project. */
    delivery_date?: string | null;
    client: { name: string; admin_id: string | null; state: ClientState };
  };
  cycle: { label: string | null; period_end: string | null };
};

function toRow(row: Parameters<typeof toItem>[0] & Embedded): ItemRow {
  return {
    ...toItem(row),
    projectName: row.project.name,
    recurrence: row.project.recurrence,
    clientId: row.project.client_id,
    clientName: row.project.client.name,
    adminId: row.project.client.admin_id,
    clientState: row.project.client.state,
    cycleLabel: row.cycle.label,
    cyclePeriodEnd: row.cycle.period_end,
    deliveryDate: row.project.delivery_date ?? null,
    projectHeldAt: row.project.held_at,
  };
}

export type ItemQuery = {
  states: readonly ItemState[];
  /** Planned on or before this date (items without a date are left out). */
  plannedTo?: ISODate;
  /** Planned on or after this date. */
  plannedFrom?: ISODate;
  /** Only items of cycles whose period ended before this date. */
  cycleEndedBefore?: ISODate;
  clientId?: string;
  projectId?: string;
};

/** Items with their project, client and cycle, by the query, oldest planned date first. */
export async function listItemRows(query: ItemQuery): Promise<ItemRow[]> {
  const supabase = await createServerSupabase();
  const rows = await allPages((first, last) => {
    let request = supabase
      .from("project_items")
      .select(ROW_SELECT)
      .in("state", [...query.states]);
    if (query.plannedTo) request = request.lte("planned_date", query.plannedTo);
    if (query.plannedFrom) request = request.gte("planned_date", query.plannedFrom);
    if (query.cycleEndedBefore) request = request.lt("cycle.period_end", query.cycleEndedBefore);
    if (query.projectId) request = request.eq("project_id", query.projectId);
    if (query.clientId) request = request.eq("project.client_id", query.clientId);
    return request
      .order("planned_date", { ascending: true, nullsFirst: false })
      .order("id")
      .range(first, last);
  });
  return itemRowsFrom(rows as unknown as (Parameters<typeof toItem>[0] & Embedded)[]);
}

/** Item rows from their rows with the project, client and cycle embedded (a page's one read too). */
export function itemRowsFrom(
  rows: readonly (Parameters<typeof toItem>[0] & Embedded)[],
): ItemRow[] {
  return rows.map(toRow);
}

/** How many items match, with no rows read (a held project's left out). */
async function countItems(query: ItemQuery): Promise<number> {
  const supabase = await createServerSupabase();
  // v1.9 W7: a held project's deliverables are On hold, never overdue or waiting for a decision
  // (WORKFLOWS §5.5), so both counts leave them out.
  const project = "project:projects!project_items_project_id_fkey!inner(held_at)";
  const embed = query.cycleEndedBefore
    ? `id, ${project}, cycle:project_cycles!project_items_cycle_id_fkey!inner(period_end)`
    : `id, ${project}`;
  let request = supabase
    .from("project_items")
    .select(embed, { count: "exact", head: true })
    .in("state", [...query.states])
    .is("project.held_at", null);
  if (query.plannedTo) request = request.lte("planned_date", query.plannedTo);
  if (query.cycleEndedBefore) request = request.lt("cycle.period_end", query.cycleEndedBefore);
  const { count, error } = await request;
  if (error) throw error;
  return count ?? 0;
}

/** Open items planned before today (IST): the Owner's Today count (amendment C E1). */
export function countOverdueItems(today: ISODate): Promise<number> {
  return countItems({ states: ["open"], plannedTo: addISTDays(today, -1) });
}

/** Open items of ended cycles (undecided or left pending): the carry decision (decision 11). */
export function countItemsToDecide(today: ISODate): Promise<number> {
  return countItems({ states: ["open"], cycleEndedBefore: today });
}

/**
 * Open items whose latest send-back is someone else's: "sent back" on the Admin's Needs you
 * (decision 19, amendment D3: the Owner's send-back of a done item), with the reason. The viewer's
 * own reopens are not news to them (never the actor). Only rejections are read (a done item is
 * locked, so an open item's latest review is always its send-back or reopen); the rows by chunks
 * of ids.
 */
export async function listSentBack(
  viewerId: string,
): Promise<(ItemRow & { reason: string | null; reviewerId: string; at: string })[]> {
  const supabase = await createServerSupabase();
  const reviews = await allPages((first, last) =>
    supabase
      .from("item_reviews")
      .select("item_id, reason, reviewer_id, at, item:project_items!inner(state)")
      .eq("decision", "rejected")
      .eq("item.state", "open")
      .order("at", { ascending: false })
      .order("item_id")
      .range(first, last),
  );
  const latest = new Map<string, (typeof reviews)[number]>();
  for (const review of reviews) if (!latest.has(review.item_id)) latest.set(review.item_id, review);
  const sentBack = [...latest.values()].filter((review) => review.reviewer_id !== viewerId);
  const data = await byChunks(
    sentBack.map((review) => review.item_id),
    async (ids) => {
      const { data: part, error } = await supabase
        .from("project_items")
        .select(ROW_SELECT)
        .in("id", ids);
      if (error) throw error;
      return part as unknown as (Parameters<typeof toItem>[0] & Embedded)[];
    },
  );
  const rows = new Map(data.map((row) => [row.id, toRow(row)]));
  return sentBack.flatMap((review) => {
    const row = rows.get(review.item_id);
    return row
      ? [{ ...row, reason: review.reason, reviewerId: review.reviewer_id, at: review.at }]
      : [];
  });
}

/**
 * The work report's item facts (7.4, PRODUCT §4.13) for the IST days `from` to `to`: every item
 * with a planned date in the range (On time), and the reviews in it.
 */
export async function listPlannedItems(from: ISODate, to: ISODate): Promise<ItemRow[]> {
  return listItemRows({
    states: ["open", "done", "approved", "cancelled", "carried"],
    plannedFrom: from,
    plannedTo: to,
  });
}

// v3.16 client Overview (owner 17 Dec 2026): a client's open deliverables with what "Needs a date"
// and each project's next deliverable need: the project's state and delivery date (the reports'
// period rule) and when it became undated (`overdue_armed_at`: its insert or last date change).
const CLIENT_OPEN_SELECT = `${ITEM_COLUMNS}, overdue_armed_at, project:projects!project_items_project_id_fkey!inner(name, recurrence, client_id, held_at, state, delivery_date, client:clients!projects_client_id_fkey!inner(name, admin_id, state)), cycle:project_cycles!project_items_cycle_id_fkey!inner(label, period_end), stages:project_item_stage_list(id, item_id, project_id, name, position, group_label, group_position, archived_at, done_at, done_by)`;

/** Plain code-point order, as the positions are written to sort. */
function order(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

type ClientOpenEmbedded = Embedded & {
  overdue_armed_at: string | null;
  project: Embedded["project"] & { state: ProjectState };
  stages: {
    id: string;
    item_id: string;
    project_id: string;
    name: string;
    position: string;
    group_label: string | null;
    group_position: string | null;
    archived_at: string | null;
    done_at: string | null;
    done_by: string | null;
  }[];
};

/**
 * A client's open deliverables (RLS: the Owner, the client's Admin), oldest planned date first,
 * each with its own stages in the same request (one read: the Overview's next deliverable needs
 * them for its Next: ‹stage›).
 */
export async function listClientOpenItems(
  clientId: string,
): Promise<{ items: ClientOpenItem[]; stages: ItemStage[] }> {
  const supabase = await createServerSupabase();
  const rows = await allPages((first, last) =>
    supabase
      .from("project_items")
      .select(CLIENT_OPEN_SELECT)
      .eq("state", "open")
      .eq("project.client_id", clientId)
      .order("planned_date", { ascending: true, nullsFirst: false })
      .order("id")
      .range(first, last),
  );
  const typed = rows as unknown as (Parameters<typeof toItem>[0] & ClientOpenEmbedded)[];
  return {
    items: typed.map((row) => ({
      ...toRow(row),
      projectState: row.project.state,
      undatedSince: toISTDate(row.overdue_armed_at ?? row.created_at),
    })),
    // In the order `listItemStages` gives them: by group, then place.
    stages: typed
      .flatMap((row) => row.stages)
      .sort(
        (a, b) =>
          order(a.item_id, b.item_id) ||
          order(a.group_position ?? "", b.group_position ?? "") ||
          order(a.position, b.position) ||
          order(a.id, b.id),
      )
      .map((row) => ({
        id: row.id,
        itemId: row.item_id,
        projectId: row.project_id,
        name: row.name,
        position: row.position,
        groupLabel: row.group_label,
        groupPosition: row.group_position,
        archived: row.archived_at !== null,
        doneAt: row.done_at,
        doneBy: row.done_by,
      })),
  };
}
