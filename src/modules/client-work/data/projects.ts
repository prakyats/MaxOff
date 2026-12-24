import "server-only";

import { cache } from "react";

import type { ActivityEntry } from "@/core/activity";
import { listActivity } from "@/core/activity/server";
import type { Database, Json, Tables } from "@/core/db";
import { createServerSupabase } from "@/core/db/server";
import {
  type Deliverable,
  deliverablesToJson,
  groupsFromJson,
  groupsToJson,
  type StageGroup,
} from "@/core/lib/stage-groups";
import type { ISODate } from "@/core/time";
import { deletedTemplateLabel } from "@/core/lib/owner-delete";

import type { ResumeRow } from "../domain/hold";

import type {
  Blueprint,
  CarryDecision,
  ClientWorkSummary,
  Cycle,
  Item,
  ItemStage,
  ItemState,
  Project,
  ProjectState,
  Recurrence,
  Review,
  Stage,
} from "../domain/types";
import type { ActivityKind } from "../domain/activity";
import { type CloseKind, isCloseKind } from "../domain/close-kinds";

type Functions = Database["public"]["Functions"];

/** The generated argument types mark some nullable parameters as plain strings: null is valid. */
type Nullable<T, K extends keyof T> = Omit<T, K> & { [P in K]: T[P] | null };

/**
 * The client-work repository (CLAUDE.md rule 3): every database call of the module. Reads run
 * under RLS as the signed-in member, so the Owner sees every client's projects, an Admin only their
 * clients', Crew nothing (PERMISSIONS §2). **Every write is a transition function** (7A: the seven
 * tables have no API write): permission, scope, state, change, audit and notifications in one
 * transaction (ADR-0006). A raised error carries the function's own code and message.
 */

/** PostgREST answers at most 1000 rows a call (`max_rows`): longer reads go page by page. */
export const PAGE = 1000;

export async function allPages<T>(
  page: (first: number, last: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let first = 0; ; first += PAGE) {
    const { data, error } = await page(first, first + PAGE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

/** Ids per `in.(…)` filter: the address stays far below the proxy's limit (150 uuids ≈ 5.6 KB). */
export const IDS_PER_READ = 150;

export function chunks<T>(values: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let start = 0; start < values.length; start += IDS_PER_READ) {
    out.push(values.slice(start, start + IDS_PER_READ));
  }
  return out;
}

/**
 * One read per chunk of ids, in parallel, the answers joined: every read keyed by a list of ids
 * goes through it, so no address outgrows the proxy however many ids a screen holds.
 */
export async function byChunks<T>(
  ids: readonly string[],
  read: (chunk: string[]) => Promise<T[]>,
): Promise<T[]> {
  if (ids.length === 0) return [];
  const parts = await Promise.all(chunks([...new Set(ids)]).map(read));
  return parts.flat();
}

export function asObject(value: Json | null | undefined): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export const PROJECT_COLUMNS =
  "id, client_id, name, description, recurrence, state, delivery_date, custom_fields, template_id, created_by, created_at, cancelled_at, cancelled_reason, held_at, held_by, hold_reason";

export function toProject(
  row: Pick<
    Tables<"projects">,
    | "id"
    | "client_id"
    | "name"
    | "description"
    | "recurrence"
    | "state"
    | "delivery_date"
    | "custom_fields"
    | "template_id"
    | "created_by"
    | "created_at"
    | "cancelled_at"
    | "cancelled_reason"
    | "held_at"
    | "held_by"
    | "hold_reason"
  >,
): Project {
  return {
    id: row.id,
    clientId: row.client_id,
    name: row.name,
    description: row.description,
    recurrence: row.recurrence as Recurrence,
    state: row.state as ProjectState,
    deliveryDate: row.delivery_date,
    customFields: asObject(row.custom_fields),
    templateId: row.template_id,
    createdBy: row.created_by,
    createdAt: row.created_at,
    cancelledAt: row.cancelled_at,
    cancelledReason: row.cancelled_reason,
    heldAt: row.held_at,
    heldBy: row.held_by,
    holdReason: row.hold_reason,
  };
}

export const CYCLE_COLUMNS =
  "id, project_id, period_start, period_end, label, state, item_list_copied, extras_decided_at";

export function toCycle(
  row: Pick<
    Tables<"project_cycles">,
    | "id"
    | "project_id"
    | "period_start"
    | "period_end"
    | "label"
    | "state"
    | "item_list_copied"
    | "extras_decided_at"
  >,
): Cycle {
  return {
    id: row.id,
    projectId: row.project_id,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    label: row.label,
    state: row.state,
    itemListCopied: row.item_list_copied,
    extrasDecided: row.extras_decided_at !== null,
  };
}

export const ITEM_COLUMNS =
  "id, project_id, cycle_id, title, position, planned_date, notes, custom_fields, state, done_at, done_by, approved_at, approved_by, cancelled_reason, cancelled_at, cancelled_by, close_kind, carry_decision, carried_from_item_id, origin_cycle_id, created_at";

type ItemColumns = Pick<
  Tables<"project_items">,
  | "id"
  | "project_id"
  | "cycle_id"
  | "title"
  | "position"
  | "planned_date"
  | "notes"
  | "custom_fields"
  | "state"
  | "done_at"
  | "done_by"
  | "approved_at"
  | "approved_by"
  | "cancelled_reason"
  | "cancelled_at"
  | "cancelled_by"
  | "close_kind"
  | "carry_decision"
  | "carried_from_item_id"
  | "origin_cycle_id"
  | "created_at"
>;

export function toItem(row: ItemColumns): Item {
  return {
    id: row.id,
    projectId: row.project_id,
    cycleId: row.cycle_id,
    title: row.title,
    position: row.position,
    plannedDate: row.planned_date,
    notes: row.notes,
    customFields: asObject(row.custom_fields),
    state: row.state as ItemState,
    doneAt: row.done_at,
    doneBy: row.done_by,
    approvedAt: row.approved_at,
    approvedBy: row.approved_by,
    cancelledReason: row.cancelled_reason,
    cancelledAt: row.cancelled_at,
    cancelledBy: row.cancelled_by,
    closeKind: isCloseKind(row.close_kind) ? row.close_kind : null,
    carryDecision: row.carry_decision as CarryDecision | null,
    carriedFromItemId: row.carried_from_item_id,
    originCycleId: row.origin_cycle_id,
    createdAt: row.created_at,
  };
}

// Reads ---------------------------------------------------------------------------------------------

/** A client's projects, newest first (its Work). */
export async function listClientProjects(clientId: string): Promise<Project[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("projects")
    .select(PROJECT_COLUMNS)
    .eq("client_id", clientId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data.map(toProject);
}

/** The cycles of some projects (a project has one per period; a one-time project one). */
export async function listCycles(projectIds: readonly string[]): Promise<Cycle[]> {
  const supabase = await createServerSupabase();
  const rows = await byChunks(projectIds, (ids) =>
    allPages((first, last) =>
      supabase
        .from("project_cycles")
        .select(CYCLE_COLUMNS)
        .in("project_id", ids)
        .order("period_start", { ascending: true, nullsFirst: true })
        .order("id")
        .range(first, last),
    ),
  );
  return rows.map(toCycle);
}

/**
 * The stages of some projects (every one: the screen keeps the active ones), each in its group
 * (6b): the untitled group first (`group_position` null), then the groups, each by `position`.
 * Rows from before groups have no group: one untitled group.
 */
export async function listStagesOf(projectIds: readonly string[]): Promise<Stage[]> {
  const supabase = await createServerSupabase();
  const rows = await byChunks(projectIds, (ids) =>
    allPages((first, last) =>
      supabase
        .from("project_stages")
        .select("id, project_id, name, position, group_label, group_position, archived_at")
        .in("project_id", ids)
        .order("group_position", { nullsFirst: true })
        .order("position")
        .order("id")
        .range(first, last),
    ),
  );
  return stagesFrom(rows);
}

/** A project_stages row as `listStagesOf` (and `project_page()`) carries it. */
export type StageRow = Pick<
  Tables<"project_stages">,
  "id" | "project_id" | "name" | "position" | "group_label" | "group_position" | "archived_at"
>;

/** Stages from their rows, in the order given. */
export function stagesFrom(rows: readonly StageRow[]): Stage[] {
  return rows.map((row) => ({
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    position: row.position,
    groupLabel: row.group_label,
    groupPosition: row.group_position,
    archived: row.archived_at !== null,
  }));
}

/**
 * A project's page read: the project, with its Details' Template and Client contact cells (the
 * v1.8 sample) embedded in the same request, so the page's first wave has no read of its own for
 * either (v1.8 speed fix 2). RLS decides each embed as it decided the separate reads: a template
 * the viewer may not read (`project_templates` is read with `templates.manage`) embeds as null,
 * and the contacts are the client's under `client_contacts`' own policies. Never money.
 */
export type ProjectDetails = Project & {
  /**
   * The template it was started from: null when started blank or hidden by RLS; "‹name›
   * (deleted)" once the Owner deleted it (V5a 6b: the project keeps everything it has).
   */
  templateName: string | null;
  /** The client's primary live contact, else its first live one (the Contacts order). */
  contactName: string | null;
};

/** One project (null: none, or not one the viewer may see), with its Details' embeds. */
export async function getProject(projectId: string): Promise<ProjectDetails | null> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("projects")
    .select(
      `${PROJECT_COLUMNS}, template:project_templates(name, deleted_at), client:clients(contacts:client_contacts(name, is_primary, created_at))`,
    )
    .eq("id", projectId)
    .is("client.contacts.archived_at", null)
    .order("is_primary", { referencedTable: "client.contacts", ascending: false })
    .order("created_at", { referencedTable: "client.contacts", ascending: true })
    .limit(1, { referencedTable: "client.contacts" })
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const { template, client, ...row } = data;
  return projectDetailsFrom(row, template, client?.contacts[0]?.name ?? null);
}

/** A project's Details from its row, its template (or null) and its contact's name. */
export function projectDetailsFrom(
  row: Parameters<typeof toProject>[0],
  template: { name: string; deleted_at: string | null } | null,
  contactName: string | null,
): ProjectDetails {
  return {
    ...toProject(row),
    templateName: !template
      ? null
      : template.deleted_at === null
        ? template.name
        : deletedTemplateLabel(template.name),
    contactName,
  };
}

const TITLE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A project's name alone, for the browser tab (`generateMetadata`): one column, under the same
 * RLS as `getProject`, and only when it belongs to the client in the address, so a project the
 * reader may not see (or another client's) is null and the tab stays neutral. Next resolves a
 * route's metadata on every prefetch of it, so this is all the title adds to a prefetch, never
 * the page's reads (P2 item 6). Not ids: null, with no read. `cache()`d per request.
 */
export const getProjectTitle = cache(
  async (clientId: string, projectId: string): Promise<string | null> => {
    if (!TITLE_ID.test(clientId) || !TITLE_ID.test(projectId)) return null;
    const supabase = await createServerSupabase();
    const { data, error } = await supabase
      .from("projects")
      .select("name")
      .eq("id", projectId)
      .eq("client_id", clientId)
      .maybeSingle();
    if (error) throw error;
    return data?.name ?? null;
  },
);

export async function listStages(projectId: string): Promise<Stage[]> {
  return listStagesOf([projectId]);
}

export async function listBlueprints(projectId: string): Promise<Blueprint[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("project_item_blueprints")
    .select("id, project_id, title, position, archived_at, stages, stage_groups")
    .eq("project_id", projectId);
  if (error) throw error;
  return blueprintsFrom(data);
}

/** A project_item_blueprints row as `listBlueprints` (and `project_page()`) carries it. */
export type BlueprintRow = Pick<
  Tables<"project_item_blueprints">,
  "id" | "project_id" | "title" | "position" | "archived_at" | "stages" | "stage_groups"
>;

export function blueprintsFrom(rows: readonly BlueprintRow[]): Blueprint[] {
  return rows.map((row) => ({
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    position: row.position,
    archived: row.archived_at !== null,
    stages: row.stages,
    // A line from before groups (`stage_groups` null) reads its stages as one untitled group.
    stageGroups: groupsFromJson(row.stage_groups, row.stages),
  }));
}

/** A cycle's items (at most 100 live, plus closed and carried ones). */
export async function listItems(cycleId: string): Promise<Item[]> {
  const supabase = await createServerSupabase();
  const rows = await allPages((first, last) =>
    supabase
      .from("project_items")
      .select(ITEM_COLUMNS)
      .eq("cycle_id", cycleId)
      .order("position")
      .range(first, last),
  );
  return rows.map(toItem);
}

/** Items by id (a carried item's origin, an item sheet opened from elsewhere). */
export async function listItemsById(itemIds: readonly string[]): Promise<Item[]> {
  const supabase = await createServerSupabase();
  const rows = await byChunks(itemIds, async (ids) => {
    const { data, error } = await supabase.from("project_items").select(ITEM_COLUMNS).in("id", ids);
    if (error) throw error;
    return data;
  });
  return rows.map(toItem);
}

export async function listCyclesById(cycleIds: readonly string[]): Promise<Cycle[]> {
  const supabase = await createServerSupabase();
  const rows = await byChunks(cycleIds, async (ids) => {
    const { data, error } = await supabase
      .from("project_cycles")
      .select(CYCLE_COLUMNS)
      .in("id", ids);
    if (error) throw error;
    return data;
  });
  return rows.map(toCycle);
}

/** A working project's current cycle: its client and its items' states (each progress line). */
export type CurrentCycle = Cycle & {
  clientId: string;
  states: ItemState[];
  /** Each item's planned date, in `states`' order (PP-admin-10: the Clients list's Due). */
  plannedDates: (string | null)[];
};

/**
 * **The current cycles, in one request** (ARCHITECTURE §19, "one wave per screen"): the cycle of
 * each open or in-progress project whose period covers today (IST), or a one-time project's
 * cycle (no period), with its items' states embedded. Only what the progress lines use: never
 * every cycle a project ever had. `clientId` narrows it to one client (its Work).
 */
export async function listCurrentCycles(
  today: ISODate,
  clientId?: string,
): Promise<CurrentCycle[]> {
  const supabase = await createServerSupabase();
  const rows = await allPages((first, last) => {
    let request = supabase
      .from("project_cycles")
      .select(
        `${CYCLE_COLUMNS}, project:projects!project_cycles_project_id_fkey!inner(client_id, state), items:project_items!project_items_cycle_id_fkey(state, planned_date)`,
      )
      .in("project.state", ["open", "in_progress"])
      .or(`period_start.is.null,and(period_start.lte.${today},period_end.gte.${today})`);
    if (clientId) request = request.eq("project.client_id", clientId);
    return request.order("id").range(first, last);
  });
  return rows.map((row) => ({
    ...toCycle(row),
    clientId: row.project.client_id,
    states: row.items.map((item) => item.state as ItemState),
    plannedDates: row.items.map((item) => item.planned_date),
  }));
}

/**
 * **Each client's running deliverables, added up in SQL** (v4.7.2, DATA-MODEL §5
 * `client_work_counts()`): the Clients list's work column and Due, one row per client. Done/total
 * over its current cycles (as `listCurrentCycles` picks them); open, late and the next date over any
 * cycle of its working projects, so earlier periods' open work counts (the Owner's audit, 19 Dec
 * 2026). Security invoker: RLS decides every row (the Owner every client, an Admin their own, Crew
 * none). Counts and dates, never money.
 */
export async function listClientWorkSummaries(today: ISODate): Promise<ClientWorkSummary[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("client_work_counts", { on_date: today });
  if (error) throw error;
  return data.map((row) => ({
    clientId: row.client_id,
    total: row.total,
    done: row.done,
    closed: row.closed,
    openItems: row.open_items,
    late: row.late,
    // The generated type says string; the function returns null when nothing open is dated.
    next: (row.next_planned as string | null) ?? null,
  }));
}

/**
 * Some items' own stages (amendment D2), removed ones included (the screens keep the active), each
 * in its group (6b; rows from before groups are the untitled group).
 */
export async function listItemStages(itemIds: readonly string[]): Promise<ItemStage[]> {
  const supabase = await createServerSupabase();
  const rows = await byChunks(itemIds, (ids) =>
    allPages((first, last) =>
      supabase
        .from("project_item_stage_list")
        .select(
          "id, item_id, project_id, name, position, group_label, group_position, archived_at, done_at, done_by",
        )
        .in("item_id", ids)
        .order("item_id")
        .order("group_position", { nullsFirst: true })
        .order("position")
        .order("id")
        .range(first, last),
    ),
  );
  return rows.map((row) => ({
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
  }));
}

/**
 * The send-backs (reviews rejected) of some projects' deliverables in [from, until), newest first,
 * with each deliverable's title and project (v3.9: the client page's "Sent back n times" opens
 * these; the same rows `report_client_board_v3` counts). Under RLS.
 */
export async function listSendBacks(
  projectIds: readonly string[],
  from: Date,
  until: Date,
): Promise<
  {
    id: string;
    at: string;
    reviewerId: string;
    reason: string | null;
    title: string;
    projectId: string;
  }[]
> {
  const supabase = await createServerSupabase();
  const rows = await byChunks(projectIds, (ids) =>
    allPages((first, last) =>
      supabase
        .from("item_reviews")
        .select("id, at, reviewer_id, reason, item:project_items!inner(title, project_id)")
        .eq("decision", "rejected")
        .in("item.project_id", ids)
        .gte("at", from.toISOString())
        .lt("at", until.toISOString())
        .order("at", { ascending: false })
        .order("id")
        .range(first, last),
    ),
  );
  return rows
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((row) => ({
      id: row.id,
      at: row.at,
      reviewerId: row.reviewer_id,
      reason: row.reason,
      title: row.item.title,
      projectId: row.item.project_id,
    }));
}

/** The approvals and rejections of some items, newest first. */
export async function listReviews(itemIds: readonly string[]): Promise<Review[]> {
  const supabase = await createServerSupabase();
  const parts = await byChunks(itemIds, (ids) =>
    allPages((first, last) =>
      supabase
        .from("item_reviews")
        .select("item_id, decision, reason, reviewer_id, at")
        .in("item_id", ids)
        .order("at", { ascending: false })
        .order("item_id")
        .range(first, last),
    ),
  );
  // Newest first across the chunks too.
  const rows = parts.sort((a, b) => b.at.localeCompare(a.at));
  return rows.map((row) => ({
    itemId: row.item_id,
    decision: row.decision === "approved" ? "approved" : "rejected",
    reason: row.reason,
    reviewerId: row.reviewer_id,
    at: row.at,
  }));
}

type ActivityRow = {
  id: number;
  actor_id: string | null;
  entity: string;
  entity_id: string;
  action: string;
  diff: Json;
  meta: Json;
  at: string;
};

function toEntry(row: ActivityRow): ActivityEntry {
  const diff = asObject(row.diff);
  return {
    id: row.id,
    actorId: row.actor_id,
    onBehalfOfId: null,
    entity: row.entity,
    entityId: row.entity_id,
    action: row.action,
    old: asObject(diff.old as Json),
    new: asObject(diff.new as Json),
    meta: asObject(row.meta),
    at: row.at,
  };
}

/**
 * One page of a project's history, or one item's (`project_activity`, the owner's preview
 * feedback): newest first, `limit` entries before the cursor, under RLS. Entries the history
 * never shows are skipped by the function.
 */
export async function pageProjectActivity(args: {
  projectId: string;
  kind: ActivityKind;
  itemId: string | null;
  before: { at: string; id: number } | null;
  limit: number;
}): Promise<ActivityEntry[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("project_activity", {
    project_id: args.projectId,
    kind: args.kind,
    ...(args.itemId ? { item_id: args.itemId } : {}),
    ...(args.before ? { before_at: args.before.at, before_id: args.before.id } : {}),
    max_rows: args.limit,
  });
  if (error) throw error;
  return (data as ActivityRow[]).map(toEntry);
}

/** Several projects' own entries (created, started, completed, cancelled, reopened, details). */
export async function listProjectsActivity(
  projectIds: readonly string[],
): Promise<ActivityEntry[]> {
  return listActivity([{ entity: "projects", ids: [...projectIds] }]);
}

// Transition functions (ADR-0006) --------------------------------------------------------------------

export type CreateProjectArgs = {
  clientId: string;
  name: string;
  recurrence: Recurrence;
  description: string | null;
  deliveryDate: string | null;
  stages: string[];
  items: string[];
  templateId: string | null;
  customFields: Record<string, unknown>;
  /** v7.0 unit 2: a repeat with the same key returns the first project (`_once`). */
  requestKey?: string | undefined;
};

export async function createProject(args: CreateProjectArgs): Promise<string> {
  const supabase = await createServerSupabase();
  const rpcArgs = {
    client_id: args.clientId,
    name: args.name,
    recurrence: args.recurrence,
    ...(args.description ? { description: args.description } : {}),
    ...(args.deliveryDate ? { delivery_date: args.deliveryDate } : {}),
    stages: args.stages,
    items: args.items,
    ...(args.templateId ? { template_id: args.templateId } : {}),
    custom_fields: args.customFields as Json,
  };
  const { data, error } = args.requestKey
    ? await supabase.rpc("project_create_once", { request_key: args.requestKey, ...rpcArgs })
    : await supabase.rpc("project_create", rpcArgs);
  if (error) throw error;
  return data;
}

export type CreateGroupedProjectArgs = Omit<CreateProjectArgs, "stages" | "items"> & {
  stageGroups: StageGroup[];
  deliverables: Deliverable[];
};

/**
 * New project with stage groups and deliverables (6b, `project_create_grouped`): one-time, the
 * deliverables become the cycle's items; weekly or monthly, the item-list lines.
 */
export async function createGroupedProject(args: CreateGroupedProjectArgs): Promise<string> {
  const supabase = await createServerSupabase();
  const rpcArgs = {
    client_id: args.clientId,
    name: args.name,
    recurrence: args.recurrence,
    ...(args.description ? { description: args.description } : {}),
    ...(args.deliveryDate ? { delivery_date: args.deliveryDate } : {}),
    stage_groups: groupsToJson(args.stageGroups) as Json,
    deliverables: deliverablesToJson(args.deliverables) as Json,
    ...(args.templateId ? { template_id: args.templateId } : {}),
    custom_fields: args.customFields as Json,
  };
  const { data, error } = args.requestKey
    ? await supabase.rpc("project_create_grouped_once", {
        request_key: args.requestKey,
        ...rpcArgs,
      })
    : await supabase.rpc("project_create_grouped", rpcArgs);
  if (error) throw error;
  return data;
}

export async function updateProject(projectId: string, changes: Record<string, unknown>) {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("project_update", {
    project_id: projectId,
    changes: changes as Json,
  });
  if (error) throw error;
  return data;
}

export async function completeProject(projectId: string): Promise<ProjectState> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("project_complete", { project_id: projectId });
  if (error) throw error;
  return data as ProjectState;
}

export async function cancelProject(projectId: string, reason: string): Promise<ProjectState> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("project_cancel", { project_id: projectId, reason });
  if (error) throw error;
  return data as ProjectState;
}

export async function reopenProject(projectId: string, reason: string): Promise<ProjectState> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("project_reopen", { project_id: projectId, reason });
  if (error) throw error;
  return data as ProjectState;
}

/** Put on hold (v1.9 W8, `project_hold`): the reason is required; returns when it was held. */
export async function holdProject(projectId: string, reason: string): Promise<string> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("project_hold", { project_id: projectId, reason });
  if (error) throw error;
  return data;
}

/**
 * What the resume must settle today (v1.9 W8, `project_resume_list`): the deliverables whose
 * planned date passed (a new date) and those of an ended month (a choice), oldest cycle first.
 */
export async function listResumeRows(projectId: string): Promise<ResumeRow[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("project_resume_list", { project_id: projectId });
  if (error) throw error;
  return data.map((row) => ({
    itemId: row.item_id,
    title: row.title,
    cycleLabel: row.cycle_label,
    plannedDate: (row.planned_date as ISODate | null) ?? null,
    monthEnded: row.month_ended,
    needsDate: row.needs_date,
    leftPending: row.left_pending,
    carryForwardAllowed: row.carry_forward_allowed,
  }));
}

/** Resume in one transaction (v1.9 W8, `project_resume`); returns what it settled. */
export async function resumeProject(
  projectId: string,
  items: Record<string, unknown>[],
  newDeliveryDate: ISODate | null,
): Promise<{ dates: number; carried: number; closed: number; leftPending: number }> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("project_resume", {
    project_id: projectId,
    items: items as Json,
    ...(newDeliveryDate ? { new_delivery_date: newDeliveryDate } : {}),
  });
  if (error) throw error;
  const result = (data ?? {}) as Record<string, unknown>;
  const count = (key: string) => (typeof result[key] === "number" ? (result[key] as number) : 0);
  return {
    dates: count("dates"),
    carried: count("carried"),
    closed: count("closed"),
    leftPending: count("left_pending"),
  };
}

/**
 * The reports' "On hold · n deliverables" (v1.9 W8, `client_work_on_hold`): each held project the
 * viewer sees (RLS: the Owner every client, an Admin theirs, Crew none) with its unfinished
 * deliverables in the cycles overlapping the range. A count, never an amount.
 */
export async function listOnHold(
  from: ISODate | null,
  to: ISODate | null,
): Promise<{ clientId: string; projectId: string; deliverables: number }[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("client_work_on_hold", {
    ...(from ? { from_date: from } : {}),
    ...(to ? { to_date: to } : {}),
  });
  if (error) throw error;
  return data.map((row) => ({
    clientId: row.client_id,
    projectId: row.project_id,
    deliverables: row.deliverables,
  }));
}

export async function startNextCycle(projectId: string): Promise<string> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("cycle_start_next", { project_id: projectId });
  if (error) throw error;
  return data;
}

/** A default stage into a group (6b; null = the untitled group, the function's 2-arg form). */
export async function addStage(
  projectId: string,
  name: string,
  groupLabel: string | null,
): Promise<string> {
  const supabase = await createServerSupabase();
  const { data, error } =
    groupLabel === null
      ? await supabase.rpc("project_stage_add", { project_id: projectId, name })
      : await supabase.rpc("project_stage_add", {
          project_id: projectId,
          name,
          group_label: groupLabel,
        });
  if (error) throw error;
  return data;
}

/** A new named group of default stages, after the last (6b). */
export async function addStageGroup(
  projectId: string,
  label: string,
  stages: readonly string[],
): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("project_stage_group_add", {
    project_id: projectId,
    label,
    stages: [...stages],
  });
  if (error) throw error;
}

/** A group of default stages renamed or moved (`label` null: the untitled group). */
export async function updateStageGroup(
  projectId: string,
  label: string | null,
  changes: Record<string, unknown>,
): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("project_stage_group_update", {
    project_id: projectId,
    // The function reads null as the untitled group.
    label: label as string,
    changes: changes as Json,
  });
  if (error) throw error;
}

/** Every active stage of a group of default stages archived (6b). */
export async function archiveStageGroup(projectId: string, label: string | null): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("project_stage_group_archive", {
    project_id: projectId,
    label: label as string,
  });
  if (error) throw error;
}

export async function updateStage(stageId: string, changes: Record<string, unknown>) {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("project_stage_update", {
    stage_id: stageId,
    changes: changes as Json,
  });
  if (error) throw error;
}

export async function archiveStage(stageId: string): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("project_stage_archive", { stage_id: stageId });
  if (error) throw error;
}

/**
 * "Also add ‹title› to ‹period›?" answered Add too (v1.9 W1): the deliverables-list line and an open
 * deliverable in the running cycle, one transaction (`project_blueprint_add_to_cycle`).
 */
export async function addBlueprintToCycle(
  projectId: string,
  title: string,
  cycleId: string,
): Promise<{ blueprintId: string; itemId: string }> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("project_blueprint_add_to_cycle", {
    project_id: projectId,
    title,
    cycle_id: cycleId,
  });
  if (error) throw error;
  const row = asObject(data);
  return { blueprintId: String(row.blueprint_id ?? ""), itemId: String(row.item_id ?? "") };
}

export async function addBlueprint(projectId: string, title: string): Promise<string> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("project_blueprint_add", {
    project_id: projectId,
    title,
  });
  if (error) throw error;
  return data;
}

export async function updateBlueprint(blueprintId: string, changes: Record<string, unknown>) {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("project_blueprint_update", {
    blueprint_id: blueprintId,
    changes: changes as Json,
  });
  if (error) throw error;
}

export async function archiveBlueprint(blueprintId: string): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("project_blueprint_archive", { blueprint_id: blueprintId });
  if (error) throw error;
}

export async function addItem(args: {
  cycleId: string;
  title: string;
  plannedDate: string | null;
  notes: string | null;
  /** v7.0 unit 2: a repeat with the same key returns the first (`_once`). */
  requestKey?: string | undefined;
}): Promise<string> {
  const supabase = await createServerSupabase();
  const rpcArgs = {
    cycle_id: args.cycleId,
    title: args.title,
    ...(args.plannedDate ? { planned_date: args.plannedDate } : {}),
    ...(args.notes ? { notes: args.notes } : {}),
  };
  const { data, error } = args.requestKey
    ? await supabase.rpc("item_add_once", { request_key: args.requestKey, ...rpcArgs })
    : await supabase.rpc("item_add", rpcArgs);
  if (error) throw error;
  return data;
}

export async function updateItem(itemId: string, changes: Record<string, unknown>) {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("item_update", {
    item_id: itemId,
    changes: changes as Json,
  });
  if (error) throw error;
  return data;
}

/** Close a deliverable with its kind and reason (v1.9 W1: `item_cancel(…, close_kind)`). */
export async function cancelItem(
  itemId: string,
  reason: string,
  closeKind: CloseKind,
): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("item_cancel", {
    item_id: itemId,
    reason,
    close_kind: closeKind,
  });
  if (error) throw error;
}

/**
 * The Owner sets, changes or clears (null) a closed deliverable's kind (v1.9 W1, OPEN 4:
 * `item_set_close_kind`; the function refuses anyone else). False: it already held that value.
 */
export async function setCloseKind(itemId: string, closeKind: CloseKind | null): Promise<boolean> {
  const supabase = await createServerSupabase();
  const args: Nullable<Functions["item_set_close_kind"]["Args"], "close_kind"> = {
    item_id: itemId,
    close_kind: closeKind,
  };
  const { data, error } = await supabase.rpc(
    "item_set_close_kind",
    args as unknown as Functions["item_set_close_kind"]["Args"],
  );
  if (error) throw error;
  return data;
}

export async function markItemDone(itemId: string): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("item_mark_done", { item_id: itemId });
  if (error) throw error;
}

/**
 * "Mark done and complete project" (kickoff 9 R1, v2.1; `item_mark_done_and_complete`): a one-time
 * project's last open deliverable is marked done and the project completed in one transaction.
 * Refused, with nothing marked, for a repeating project (VALIDATION) or while another deliverable
 * is still open (INVALID_STATE). Never an amount.
 */
export async function markItemDoneAndComplete(itemId: string): Promise<ProjectState> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("item_mark_done_and_complete", { item_id: itemId });
  if (error) throw error;
  return data as ProjectState;
}

/**
 * The working one-time projects of these deliverables, each with all its deliverables' states:
 * what `readyProjects` needs right after a Mark done to say "All deliverables done". Under the
 * caller's RLS; a repeating project's deliverable ends at the first read (no row). Never money.
 */
export async function listOneTimeProjectsOf(itemIds: readonly string[]): Promise<
  {
    id: string;
    clientId: string;
    name: string;
    recurrence: Project["recurrence"];
    state: ProjectState;
    held: boolean;
    states: ItemState[];
  }[]
> {
  if (itemIds.length === 0) return [];
  const supabase = await createServerSupabase();
  const projects = await byChunks(itemIds, async (ids) => {
    const { data, error } = await supabase
      .from("projects")
      .select(
        "id, client_id, name, recurrence, state, held_at, marked:project_items!project_items_project_id_fkey!inner(id)",
      )
      .eq("recurrence", "one_time")
      .in("state", ["open", "in_progress"])
      .in("marked.id", ids);
    if (error) throw error;
    return data;
  });
  const unique = [...new Map(projects.map((project) => [project.id, project])).values()];
  if (unique.length === 0) return [];
  const items = await byChunks(
    unique.map((project) => project.id),
    async (ids) => {
      const { data, error } = await supabase
        .from("project_items")
        .select("project_id, state")
        .in("project_id", ids);
      if (error) throw error;
      return data;
    },
  );
  return unique.map((project) => ({
    id: project.id,
    clientId: project.client_id,
    name: project.name,
    recurrence: project.recurrence,
    state: project.state,
    held: project.held_at !== null,
    states: items.filter((item) => item.project_id === project.id).map((item) => item.state),
  }));
}

/** Send back (the Owner) or reopen (the client's Admin) a done item, with a reason (D3). */
export async function reopenItem(itemId: string, reason: string): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("item_reopen", { item_id: itemId, reason });
  if (error) throw error;
}

/** A stage on one item, into a group (6b; null = the untitled group, the 2-arg form). */
export async function addItemStage(
  itemId: string,
  name: string,
  groupLabel: string | null,
): Promise<string> {
  const supabase = await createServerSupabase();
  const { data, error } =
    groupLabel === null
      ? await supabase.rpc("item_stage_add", { item_id: itemId, name })
      : await supabase.rpc("item_stage_add", { item_id: itemId, name, group_label: groupLabel });
  if (error) throw error;
  return data;
}

/** A new named group of stages on one item, after the last (6b). */
export async function addItemStageGroup(
  itemId: string,
  label: string,
  stages: readonly string[],
): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("item_stage_group_add", {
    item_id: itemId,
    label,
    stages: [...stages],
  });
  if (error) throw error;
}

/** A group of one item's stages renamed or moved; ticks kept (`label` null: the untitled group). */
export async function updateItemStageGroup(
  itemId: string,
  label: string | null,
  changes: Record<string, unknown>,
): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("item_stage_group_update", {
    item_id: itemId,
    label: label as string,
    changes: changes as Json,
  });
  if (error) throw error;
}

/** Every active stage of a group on one item archived, ticks kept in the history (6b). */
export async function archiveItemStageGroup(itemId: string, label: string | null): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("item_stage_group_archive", {
    item_id: itemId,
    label: label as string,
  });
  if (error) throw error;
}

/** A deliverable's ungrouped stages split into named groups at the chosen starts (V3, fix D). */
export async function groupItemStages(
  itemId: string,
  groups: readonly { label: string; start: string }[],
): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("item_stages_group", {
    item_id: itemId,
    labels: groups.map((group) => group.label),
    starts: groups.map((group) => group.start),
  });
  if (error) throw error;
}

export async function updateItemStage(stageId: string, changes: Record<string, unknown>) {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("item_stage_update", {
    stage_id: stageId,
    changes: changes as Json,
  });
  if (error) throw error;
}

export async function archiveItemStage(stageId: string): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("item_stage_archive", { stage_id: stageId });
  if (error) throw error;
}

export async function tickItemStage(stageId: string, done: boolean): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("item_stage_tick", { stage_id: stageId, done });
  if (error) throw error;
}

/** A bulk call's answer, one result per id (7A mechanics (3)). */
export type BulkRow =
  | { id: string; ok: true; state: string }
  | { id: string; ok: false; code: string; message: string };

function bulkRows(data: Json): BulkRow[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((value): BulkRow[] => {
    const row = asObject(value as Json);
    if (typeof row.id !== "string") return [];
    return row.ok === true
      ? [{ id: row.id, ok: true as const, state: String(row.state ?? "") }]
      : [
          {
            id: row.id,
            ok: false as const,
            code: String(row.code ?? "UNKNOWN"),
            message: String(row.message ?? "This item could not be changed."),
          },
        ];
  });
}

export async function carryDecide(
  itemIds: readonly string[],
  decision: CarryDecision,
  reason: string | null,
  closeKind: CloseKind | null = null,
): Promise<BulkRow[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("cycle_carry_decide", {
    item_ids: [...itemIds],
    decision,
    ...(reason ? { reason } : {}),
    // v1.9 W1: why it is closed, with a close only.
    ...(closeKind ? { close_kind: closeKind } : {}),
  });
  if (error) throw error;
  return bulkRows(data);
}

/** A current cycle with what its progress meter needs (6b.11 (5)): each item's date and ticks. */
export type CurrentCycleMeter = CurrentCycle & {
  items: { state: ItemState; plannedDate: string | null; stages: { done: boolean }[] }[];
};

/**
 * One client's current cycles (as `listCurrentCycles`) with each item's planned date and its
 * active stages' ticks embedded, for its projects' bars on Work; still one request.
 */
export async function listCurrentCycleMeters(
  today: ISODate,
  clientId: string,
): Promise<CurrentCycleMeter[]> {
  const supabase = await createServerSupabase();
  const rows = await allPages((first, last) =>
    supabase
      .from("project_cycles")
      .select(
        `${CYCLE_COLUMNS}, project:projects!project_cycles_project_id_fkey!inner(client_id, state), items:project_items!project_items_cycle_id_fkey(state, planned_date, stages:project_item_stage_list!project_item_stage_list_item_id_fkey(done_at, archived_at))`,
      )
      .in("project.state", ["open", "in_progress"])
      .eq("project.client_id", clientId)
      .or(`period_start.is.null,and(period_start.lte.${today},period_end.gte.${today})`)
      .order("id")
      .range(first, last),
  );
  return rows.map((row) => {
    const items = row.items.map((item) => ({
      state: item.state as ItemState,
      plannedDate: item.planned_date,
      stages: item.stages
        .filter((stage) => stage.archived_at === null)
        .map((stage) => ({ done: stage.done_at !== null })),
    }));
    return {
      ...toCycle(row),
      clientId: row.project.client_id,
      states: items.map((item) => item.state),
      plannedDates: items.map((item) => item.plannedDate),
      items,
    };
  });
}
