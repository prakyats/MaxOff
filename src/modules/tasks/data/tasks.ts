import "server-only";

import { cache } from "react";

import { activityFrom, type ActivityRow, listActivity } from "@/core/activity/server";
import { getSessionBundle } from "@/core/auth/session-bundle";
import { ACTIVITY_LIMIT, type ActivityEntry } from "@/core/activity";
import type { Database, Json, Tables } from "@/core/db";
import { createServerSupabase } from "@/core/db/server";
import { AppError } from "@/core/errors";
import { nextPosition } from "@/core/lists";
import { parseReminderRules } from "@/core/lib/reminder-rules";
import { type ISODate, systemClock } from "@/core/time";

import { CHAT_PAGE } from "../domain/chat";
import type { TaskChanges, TaskFields } from "../domain/form";
import type { TaskListRow } from "../domain/lists";
import { rowBrief } from "../domain/today-rows";
import type {
  ReviewDecision,
  Task,
  TaskAssignee,
  TaskComment,
  TaskReview,
  TaskStage,
  TaskState,
  TaskSubmission,
  TaskType,
} from "../domain/types";
import type { AvailabilityDay, EventBlock, LeaveMark } from "../domain/warnings";
import { onlyFinished, onlyOpen } from "./open-tasks";

/**
 * The tasks repository (CLAUDE.md rule 3; ARCHITECTURE §4). Reads run under RLS as the signed-in
 * member, so `app.task_visible()` decides what exists (a task someone may not see simply is not
 * there). Every workflow change is a `task_*` transition function (4A, ADR-0006); the two plain
 * API paths are a stage (a manager's add or remove, a worker's tick) and a comment, each checked
 * by its guard trigger and audited by `audit_row_change()`.
 */

type Functions = Database["public"]["Functions"];

/** The generated argument types mark some nullable parameters as plain strings: null is valid. */
type Nullable<T, K extends keyof T> = Omit<T, K> & { [P in K]: T[P] | null };

function toTask(row: Tables<"tasks">): Task {
  const custom = row.custom_fields;
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    taskTypeId: row.task_type_id,
    clientId: row.client_id,
    priority: row.priority,
    dueAt: row.due_at,
    eventDate: row.event_date,
    eventStartAt: row.event_start_at,
    eventEndAt: row.event_end_at,
    location: row.location,
    purpose: row.purpose,
    state: row.state,
    approvingAdminId: row.approving_admin_id,
    adminStep: row.admin_step,
    createdBy: row.created_by,
    primaryOwnerId: row.primary_owner_id,
    lateReason: row.late_reason,
    cancelledReason: row.cancelled_reason,
    customFields:
      custom !== null && typeof custom === "object" && !Array.isArray(custom)
        ? (custom as Record<string, unknown>)
        : {},
    submittedAt: row.submitted_at,
    submittedBy: row.submitted_by,
    submittedOnBehalfOf: row.submitted_on_behalf_of,
    adminApprovedAt: row.admin_approved_at,
    completedAt: row.completed_at,
    cancelledAt: row.cancelled_at,
    createdAt: row.created_at,
    reminderRules: parseReminderRules(row.reminder_rules),
    templateId: row.template_id,
    heldAt: row.held_at,
    heldBy: row.held_by,
    holdReason: row.hold_reason,
    resumedAt: row.resumed_at,
    copyingSince: row.copying_since,
  };
}

/** A task type's row as `listTaskTypes` reads it. */
export type TaskTypeRow = Pick<
  Tables<"task_types">,
  | "id"
  | "name"
  | "kind"
  | "has_location"
  | "shows_on_calendar"
  | "archived_at"
  | "position"
  | "default_reminders"
  | "color"
> & {
  /** "Takes files"; `templates_library()` carries no such column (read as on). */
  has_handin?: boolean;
};

/** Task types from their rows, as `listTaskTypes` reads them or `templates_library()` carries them. */
export function taskTypesFrom(rows: readonly TaskTypeRow[]): TaskType[] {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    kind: row.kind,
    hasLocation: row.has_location,
    showsOnCalendar: row.shows_on_calendar,
    hasHandin: row.has_handin ?? true,
    archived: row.archived_at !== null,
    defaultReminders: parseReminderRules(row.default_reminders),
    color: row.color,
  }));
}

/** Every task type, archived ones included (a task keeps its type), in the Owner's order. */
export async function listTaskTypes(): Promise<TaskType[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("task_types")
    .select(
      "id, name, kind, has_location, shows_on_calendar, has_handin, archived_at, position, default_reminders, color",
    )
    .order("position", { ascending: true });
  if (error) throw error;
  return taskTypesFrom(data);
}

/** The task-page rows, as their reads (and `task_page()`) carry them. */
export type AssigneeRow = Pick<
  Tables<"task_assignees">,
  "member_id" | "is_primary" | "assigned_at" | "acknowledged_at" | "acknowledged_by" | "removed_at"
>;
export type StageRow = Pick<
  Tables<"task_stages">,
  "id" | "name" | "position" | "done_at" | "done_by" | "on_behalf_of"
>;
type CommentRow = Pick<
  Tables<"task_comments">,
  "id" | "author_id" | "on_behalf_of" | "body" | "created_at"
>;
export type SubmissionRow = Pick<
  Tables<"task_submissions">,
  "id" | "version" | "note" | "submitted_by" | "on_behalf_of" | "at"
>;
export type ReviewRow = Pick<
  Tables<"task_reviews">,
  "id" | "step" | "decision" | "reason" | "reviewer_id" | "at"
>;

/** One task, or null when it does not exist or the viewer may not see it (RLS). */
export async function getTask(id: string): Promise<Task | null> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("tasks").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? toTask(data) : null;
}

const TITLE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A task's title alone, for the browser tab (`generateMetadata`): one column under the same RLS
 * as `getTask` (`app.task_visible()`), so a task the reader may not see is null and the tab
 * stays neutral. Next resolves a route's metadata on every prefetch of it, so this is all a task
 * row's prefetch reads, never the page's set (P2 item 6). Not an id: null, with no read.
 * `cache()`d per request.
 */
export const getTaskTitle = cache(async (id: string): Promise<string | null> => {
  if (!TITLE_ID.test(id)) return null;
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("tasks").select("title").eq("id", id).maybeSingle();
  if (error) throw error;
  return data?.title ?? null;
});

/** Assignees from their rows, as `listAssignees` reads them or `task_page()` carries them. */
export function assigneesFrom(rows: readonly AssigneeRow[]): TaskAssignee[] {
  return rows.map((row) => ({
    memberId: row.member_id,
    isPrimary: row.is_primary,
    assignedAt: row.assigned_at,
    acknowledgedAt: row.acknowledged_at,
    acknowledgedBy: row.acknowledged_by,
    removedAt: row.removed_at,
  }));
}

/** Everyone ever on the task, removed people included (the history names them). */
export async function listAssignees(taskId: string): Promise<TaskAssignee[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("task_assignees")
    .select("member_id, is_primary, assigned_at, acknowledged_at, acknowledged_by, removed_at")
    .eq("task_id", taskId)
    .order("assigned_at", { ascending: true });
  if (error) throw error;
  return assigneesFrom(data);
}

/** Stages from their rows, as `listStages` reads them or `task_page()` carries them. */
export function stagesFrom(rows: readonly StageRow[]): TaskStage[] {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    position: row.position,
    doneAt: row.done_at,
    doneBy: row.done_by,
    onBehalfOf: row.on_behalf_of,
  }));
}

export async function listStages(taskId: string): Promise<TaskStage[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("task_stages")
    .select("id, name, position, done_at, done_by, on_behalf_of")
    .eq("task_id", taskId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw error;
  return stagesFrom(data);
}

/**
 * A page of the comments, oldest first (a timeline reads down): the latest `CHAT_PAGE`, or with
 * `before` the page just before that message (Chat's "Load earlier", v1.8 V5b E). `more`: earlier
 * comments remain.
 */
export async function listComments(
  taskId: string,
  before: { at: string; id: string } | null = null,
): Promise<{ comments: TaskComment[]; more: boolean }> {
  const supabase = await createServerSupabase();
  let query = supabase
    .from("task_comments")
    .select("id, author_id, on_behalf_of, body, created_at")
    .eq("task_id", taskId);
  // Keyset (created_at, id): the page just before the oldest message the reader holds.
  if (before) {
    query = query.or(
      `created_at.lt."${before.at}",and(created_at.eq."${before.at}",id.lt.${before.id})`,
    );
  }
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(CHAT_PAGE + 1);
  if (error) throw error;
  return commentsPageFrom(data);
}

/**
 * A page of comments from up to `CHAT_PAGE + 1` rows newest first (as `listComments` reads them or
 * `task_page()` carries them): the page oldest first, and whether earlier ones remain.
 */
function commentsPageFrom(rows: readonly CommentRow[]): { comments: TaskComment[]; more: boolean } {
  const more = rows.length > CHAT_PAGE;
  const comments = rows
    .slice(0, CHAT_PAGE)
    .reverse()
    .map((row) => ({
      id: row.id,
      authorId: row.author_id,
      onBehalfOf: row.on_behalf_of,
      body: row.body,
      createdAt: row.created_at,
    }));
  return { comments, more };
}

/**
 * The viewer's own last read of the task's comments (Kickoff 4 decision 28), or null when they
 * have not opened its Chat. RLS: a member reads only their own `task_reads` rows.
 */
export async function getTaskRead(taskId: string): Promise<string | null> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("task_reads")
    .select("last_read_at")
    .eq("task_id", taskId)
    .maybeSingle();
  if (error) throw error;
  return data?.last_read_at ?? null;
}

/** `task_unread_counts()` takes at most this many ids a call (phase 4 review A-S4). */
const UNREAD_CHUNK = 500;

/**
 * The viewer's unread comments on these tasks, for the lists' markers (`task_unread_counts()`:
 * comments by someone else after the viewer's last read, on the tasks they see; only tasks with
 * any). A list passes its own rows' ids, so the count never scans the whole organization; more
 * than 500 go in parallel chunks.
 */
export async function listUnreadCounts(
  taskIds: readonly string[],
): Promise<Record<string, number>> {
  if (taskIds.length === 0) return {};
  const supabase = await createServerSupabase();
  const chunks: string[][] = [];
  for (let at = 0; at < taskIds.length; at += UNREAD_CHUNK) {
    chunks.push(taskIds.slice(at, at + UNREAD_CHUNK));
  }
  const answers = await Promise.all(
    chunks.map((ids) => supabase.rpc("task_unread_counts", { task_ids: ids })),
  );
  const counts: Record<string, number> = {};
  for (const { data, error } of answers) {
    if (error) throw error;
    for (const row of data) counts[row.task_id] = row.unread;
  }
  return counts;
}

/** Hand-ins from their rows, as `listSubmissions` reads them or `task_page()` carries them. */
export function submissionsFrom(rows: readonly SubmissionRow[]): TaskSubmission[] {
  return rows.map((row) => ({
    id: row.id,
    version: row.version,
    note: row.note,
    submittedBy: row.submitted_by,
    onBehalfOf: row.on_behalf_of,
    at: row.at,
  }));
}

/** The hand-ins, newest version first. */
export async function listSubmissions(taskId: string): Promise<TaskSubmission[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("task_submissions")
    .select("id, version, note, submitted_by, on_behalf_of, at")
    .eq("task_id", taskId)
    .order("version", { ascending: false });
  if (error) throw error;
  return submissionsFrom(data);
}

/** Reviews from their rows, as `listReviews` reads them or `task_page()` carries them. */
export function reviewsFrom(rows: readonly ReviewRow[]): TaskReview[] {
  return rows.map((row) => ({
    id: row.id,
    step: row.step === "owner" ? "owner" : "admin",
    decision: row.decision,
    reason: row.reason,
    reviewerId: row.reviewer_id,
    at: row.at,
  }));
}

export async function listReviews(taskId: string): Promise<TaskReview[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("task_reviews")
    .select("id, step, decision, reason, reviewer_id, at")
    .eq("task_id", taskId)
    .order("at", { ascending: false });
  if (error) throw error;
  return reviewsFrom(data);
}

/**
 * Every task table audits with `entity_id` = the task (4A), so one read covers its history. Only
 * the tables the history describes: a comment has its own timeline, and a review or a submission
 * row only echoes the task's own entry (4B review S2: they spent the read's limit on rows never
 * shown).
 */
const TASK_ENTITIES = ["tasks", "task_assignees", "task_stages", "task_warnings"] as const;

/**
 * The task's history, newest first, under RLS: a Staff viewer gets no `task_warnings` entries
 * (4A review M1: they are `availability.view`'s).
 */
export async function listTaskActivity(taskId: string): Promise<ActivityEntry[]> {
  return listActivity(TASK_ENTITIES.map((entity) => ({ entity, ids: [taskId] })));
}

/**
 * A task's page's reads in one (v2.0 X3, `task_page()`; ARCHITECTURE §19): the task, its people,
 * stages, latest comments, hand-ins, reviews, history and the viewer's own last read, each exactly
 * as its own read gives it (`getTask`, `listAssignees`, `listStages`, `listComments`,
 * `listSubmissions`, `listReviews`, `listTaskActivity`, `getTaskRead`), under the same RLS
 * (security invoker), the hand-ins, completions and reopens apart from the latest history (`turns`:
 * each file added is an entry too, so fifty photos would push them out of it), plus the rows of three reads other modules map (who coordinates whom, the
 * viewer's freelancers, the client labels), which the page maps with their own mappers.
 */
export async function readTaskPage(id: string) {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("task_page", {
    p_task_id: id,
    p_comments: CHAT_PAGE + 1,
    p_activity: ACTIVITY_LIMIT,
  });
  if (error) throw error;
  const page = data as {
    task: Tables<"tasks"> | null;
    assignees: AssigneeRow[];
    stages: StageRow[];
    comments: CommentRow[];
    submissions: SubmissionRow[];
    reviews: ReviewRow[];
    activity: ActivityRow[];
    turns: ActivityRow[];
    last_read: string | null;
    coordinators: { member_id: string | null; coordinator_id: string | null }[];
    freelancers: string[];
    labels: Tables<"client_labels">[];
  };
  return {
    task: page.task ? toTask(page.task) : null,
    assignees: assigneesFrom(page.assignees),
    stages: stagesFrom(page.stages),
    chat: commentsPageFrom(page.comments),
    submissions: submissionsFrom(page.submissions),
    reviews: reviewsFrom(page.reviews),
    activity: activityFrom(page.activity),
    turns: activityFrom(page.turns),
    lastRead: page.last_read,
    coordinatorRows: page.coordinators,
    freelancers: page.freelancers,
    labelRows: page.labels,
  };
}

// Lists (4.5) --------------------------------------------------------------------------------------

const LIST_COLUMNS =
  "id, title, state, admin_step, priority, due_at, client_id, task_type_id, primary_owner_id, approving_admin_id, created_by, submitted_at, created_at, held_at, hold_reason, copying_since, event_date, event_start_at, event_end_at, location, task_assignees(member_id, is_primary, assigned_at, acknowledged_at, removed_at)";

type ListRowData = {
  id: string;
  title: string;
  state: TaskState;
  admin_step: Tables<"tasks">["admin_step"];
  priority: Tables<"tasks">["priority"];
  due_at: string;
  client_id: string | null;
  task_type_id: string;
  primary_owner_id: string;
  approving_admin_id: string | null;
  created_by: string;
  submitted_at: string | null;
  created_at: string;
  held_at: string | null;
  hold_reason: string | null;
  copying_since: string | null;
  // v6.5 S2: an event task's row leads with its day, time and place (no read more).
  event_date: string | null;
  event_start_at: string | null;
  event_end_at: string | null;
  location: string | null;
  task_assignees: {
    member_id: string;
    is_primary: boolean;
    assigned_at: string;
    acknowledged_at: string | null;
    removed_at: string | null;
  }[];
};

function toListRow(row: ListRowData): TaskListRow {
  return {
    id: row.id,
    title: row.title,
    state: row.state,
    adminStep: row.admin_step,
    priority: row.priority,
    dueAt: row.due_at,
    clientId: row.client_id,
    taskTypeId: row.task_type_id,
    primaryOwnerId: row.primary_owner_id,
    approvingAdminId: row.approving_admin_id,
    createdBy: row.created_by,
    submittedAt: row.submitted_at,
    createdAt: row.created_at,
    heldAt: row.held_at,
    holdReason: row.hold_reason,
    copyingSince: row.copying_since,
    event: row.event_date
      ? {
          date: row.event_date as ISODate,
          startAt: row.event_start_at,
          endAt: row.event_end_at,
          location: row.location,
        }
      : null,
    assignees: row.task_assignees.map((a) => ({
      memberId: a.member_id,
      isPrimary: a.is_primary,
      assignedAt: a.assigned_at,
      acknowledgedAt: a.acknowledged_at,
      removedAt: a.removed_at,
    })),
  };
}

/**
 * Every open task the viewer may see (RLS: `app.task_visible()`), with its people: the Tasks
 * tab's first screen and the full list's open part. Open tasks are bounded by the work in hand.
 */
export async function listOpenTaskRows(): Promise<TaskListRow[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await onlyOpen(supabase.from("tasks").select(LIST_COLUMNS)).order(
    "due_at",
    { ascending: true },
  );
  if (error) throw error;
  return (data as ListRowData[]).map(toListRow);
}

/**
 * The same open tasks, each with its brief cut for a row (`rowBrief`): the Crew's My Day, whose rows
 * say what to hand in (owner 22 Dec 2026). One read, the list's own with the description beside it;
 * no other list carries it.
 */
export async function listOpenTaskRowsWithBriefs(): Promise<
  (TaskListRow & { brief: string | null })[]
> {
  const supabase = await createServerSupabase();
  const { data, error } = await onlyOpen(
    supabase.from("tasks").select(`${LIST_COLUMNS}, description`),
  ).order("due_at", { ascending: true });
  if (error) throw error;
  return (data as (ListRowData & Pick<Tables<"tasks">, "description">)[]).map((row) => ({
    ...toListRow(row),
    brief: rowBrief(row.description),
  }));
}

/**
 * What to hand in on these tasks, cut for a row (`rowBrief`), by task; a task with no brief has none.
 * The Crew's Tasks tab, whose rows say it as My Day's do: its list read is every role's, so the briefs
 * are not a column of it.
 */
export async function listTaskBriefs(ids: readonly string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {};
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("tasks")
    .select("id, description")
    .in("id", [...ids])
    .not("description", "is", null);
  if (error) throw error;
  return Object.fromEntries(
    data.flatMap((row) => {
      const brief = rowBrief(row.description);
      return brief ? [[row.id, brief]] : [];
    }),
  );
}

/**
 * The open tasks due in `[from, to)` (instants), the calendar's Due lists and counts for the range
 * it draws (6.4b; 6B review later item (f): the calendar no longer reads every open task). Page by
 * page under PostgREST's 1000-row answer (6A mechanics (1)). RLS decides which tasks.
 */
export async function listOpenTaskRowsDueBetween(from: string, to: string): Promise<TaskListRow[]> {
  const supabase = await createServerSupabase();
  const rows: TaskListRow[] = [];
  const page = 1000;
  for (let first = 0; ; first += page) {
    const { data, error } = await onlyOpen(supabase.from("tasks").select(LIST_COLUMNS))
      .gte("due_at", from)
      .lt("due_at", to)
      .order("due_at", { ascending: true })
      .order("id", { ascending: true })
      .range(first, first + page - 1);
    if (error) throw error;
    rows.push(...(data as ListRowData[]).map(toListRow));
    if (data.length < page) return rows;
  }
}

/**
 * How many open tasks a person is on (an active assignee): the warning in the Owner's "Invite as
 * employee" (4A later item L5). RLS: the Owner sees every task.
 */
export async function countOpenAssignments(memberId: string): Promise<number> {
  const supabase = await createServerSupabase();
  const { count, error } = await onlyOpen(
    supabase
      .from("tasks")
      .select("id, task_assignees!inner(member_id)", { count: "exact", head: true }),
  )
    .eq("task_assignees.member_id", memberId)
    .is("task_assignees.removed_at", null);
  if (error) throw error;
  return count ?? 0;
}

/**
 * How many open tasks carry a client's label (kickoff 7 decision 20: the client Overview's "N open
 * tasks labelled ‹client›", which opens All tasks filtered to it). RLS decides which tasks count,
 * as All tasks does; a label is all that links tasks to a client (ADR-0005).
 */
export async function countOpenTasksForClient(clientId: string): Promise<number> {
  const supabase = await createServerSupabase();
  const { count, error } = await onlyOpen(
    supabase.from("tasks").select("id", { count: "exact", head: true }),
  )
    .eq("client_id", clientId)
    .is("archived_at", null);
  if (error) throw error;
  return count ?? 0;
}

/** The finished tasks, the latest first, at most `limit` (the full list's window). */
export async function listFinishedTaskRows(limit: number): Promise<TaskListRow[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await onlyFinished(supabase.from("tasks").select(LIST_COLUMNS))
    .order("updated_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data as ListRowData[]).map(toListRow);
}

/**
 * The viewer's badge counts (`task_counts()`, Kickoff 4 decision 16); zeros when there is no row.
 * Read with the shell's other counts in one call (`session_bundle()`, P2 2026-10-15), which the
 * `(app)` layout has already started: the badges and the Tasks and Today screens share it.
 */
export async function countTasks(): Promise<{
  notNoted: number;
  changesRequested: number;
  badge: number;
  toDecide: number;
}> {
  return (await getSessionBundle()).tasks;
}

/** A task waiting for a decision, with its latest hand-in (the Approvals group, 4.5). */
export type TaskToDecide = {
  row: TaskListRow;
  lateReason: string | null;
  submission: TaskSubmission | null;
  /**
   * The approving Admin's latest approval of it (`task_reviews`, step admin), or null: with the
   * hand-in, when a task waiting for the Owner reached them (the Owner's Today, owner 2026-10-09).
   */
  adminApprovedAt: string | null;
};

/**
 * The tasks at the step the viewer decides (WORKFLOWS §3.1): the Owner the ones waiting for the
 * final approval, an approving Admin the ones waiting for their check (never a task they are on:
 * the step is skipped). Oldest hand-in first (PRODUCT §4.7).
 */
export async function listTasksToDecide(
  viewer: { final: true } | { final: false; id: string },
): Promise<TaskToDecide[]> {
  const rows = await readTasksToDecide((query) =>
    viewer.final
      ? query.eq("state", "admin_approved")
      : query.eq("state", "submitted").eq("approving_admin_id", viewer.id),
  );
  return decidable(rows, viewer.final ? null : viewer.id);
}

/**
 * Both steps in **one** read (v2.0 X3, ARCHITECTURE §19 "Six connections"): the tasks waiting for
 * the final approval and the ones waiting for `id`'s check, before the viewer's role is known
 * (Approvals starts its reads with the session read); the role then picks one. RLS decides every
 * row, exactly as the two separate reads did.
 */
export async function listTasksAtBothSteps(
  id: string,
): Promise<{ final: TaskToDecide[]; check: TaskToDecide[] }> {
  const rows = await readTasksToDecide((query) =>
    query.or(`state.eq.admin_approved,and(state.eq.submitted,approving_admin_id.eq.${id})`),
  );
  return {
    final: decidable(
      rows.filter((item) => item.row.state === "admin_approved"),
      null,
    ),
    check: decidable(
      rows.filter((item) => item.row.state === "submitted" && item.row.approvingAdminId === id),
      id,
    ),
  };
}

/** Never a task the checker is on: the step is skipped (WORKFLOWS §3.1). */
function decidable(rows: TaskToDecide[], checker: string | null): TaskToDecide[] {
  return rows.filter(
    ({ row }) =>
      checker === null ||
      !row.assignees.some((a) => a.memberId === checker && a.removedAt === null),
  );
}

async function readTasksToDecide(
  // The builder's own type, which supabase-js does not export: the step's filter.
  step: (query: ReturnType<typeof tasksToDecideQuery>) => ReturnType<typeof tasksToDecideQuery>,
): Promise<TaskToDecide[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await step(tasksToDecideQuery(supabase));
  if (error) throw error;
  type Row = ListRowData & {
    late_reason: string | null;
    task_submissions: {
      id: string;
      version: number;
      note: string | null;
      submitted_by: string;
      on_behalf_of: string | null;
      at: string;
    }[];
    task_reviews: { at: string }[];
  };
  return (data as unknown as Row[]).map((row) => {
    const latest = row.task_submissions[0];
    return {
      row: toListRow(row),
      lateReason: row.late_reason,
      adminApprovedAt: row.task_reviews[0]?.at ?? null,
      submission: latest
        ? {
            id: latest.id,
            version: latest.version,
            note: latest.note,
            submittedBy: latest.submitted_by,
            onBehalfOf: latest.on_behalf_of,
            at: latest.at,
          }
        : null,
    };
  });
}

function tasksToDecideQuery(supabase: Awaited<ReturnType<typeof createServerSupabase>>) {
  return (
    // A task that waits for a decision is an open one.
    onlyOpen(
      supabase
        .from("tasks")
        .select(
          `${LIST_COLUMNS}, late_reason, task_submissions(id, version, note, submitted_by, on_behalf_of, at), task_reviews(at)`,
        ),
    )
      .order("submitted_at", { ascending: true })
      .order("version", { referencedTable: "task_submissions", ascending: false })
      .limit(1, { referencedTable: "task_submissions" })
      // The approving Admin's latest approval: when a task waiting for the Owner reached them.
      .eq("task_reviews.step", "admin")
      .eq("task_reviews.decision", "approved")
      .order("at", { referencedTable: "task_reviews", ascending: false })
      .limit(1, { referencedTable: "task_reviews" })
  );
}

// Warnings (4.3) -----------------------------------------------------------------------------------

const LEAVE_MARKS: readonly LeaveMark[] = ["leave", "half_day", "comp_leave", "requested"];

/**
 * A person's event blocks as `member_availability()` writes them (v6.0): a timed one with its
 * start and end, a date-only one with neither (busy all day), each with its type and who booked
 * it. A key an older function leaves out reads as null.
 */
function toBlocks(value: Json): EventBlock[] {
  if (!Array.isArray(value)) return [];
  const text = (field: Json | undefined) => (typeof field === "string" ? field : null);
  return value.flatMap((block) => {
    if (block === null || typeof block !== "object" || Array.isArray(block)) return [];
    const start = text(block.start_at);
    const end = text(block.end_at);
    // A timed block needs both ends; a date-only one says so (never guessed from a broken row).
    if (start === null ? block.all_day !== true : end === null) return [];
    return [
      {
        startAt: start,
        endAt: end,
        typeName: text(block.type_name),
        bookedById: text(block.booked_by),
        bookedByName: text(block.booked_by_name),
      },
    ];
  });
}

/**
 * The people's availability on the given IST days (`member_availability()`, 4A): counts, busy
 * blocks and leave, never anyone's tasks (ADR-0004). One call per day, so a deadline and an event
 * far apart never ask for a range of months.
 */
export async function availability(
  days: readonly string[],
  /** Omitted: everyone the caller may see (the function's own default). */
  memberIds?: readonly string[],
): Promise<AvailabilityDay[]> {
  const supabase = await createServerSupabase();
  const answers = await Promise.all(
    days.map((day) =>
      supabase.rpc("member_availability", {
        from_date: day,
        to_date: day,
        ...(memberIds ? { member_ids: [...memberIds] } : {}),
      }),
    ),
  );
  return answers.flatMap(({ data, error }) => {
    if (error) throw error;
    return data.map((row) => ({
      memberId: row.member_id,
      day: row.day,
      openTasksDue: row.open_tasks_due,
      eventBlocks: toBlocks(row.event_blocks),
      leave: (LEAVE_MARKS as readonly string[]).includes(row.leave)
        ? (row.leave as LeaveMark)
        : null,
    }));
  });
}

// Transition functions (ADR-0006) --------------------------------------------------------------------

type WarningRow = { kind: string; member_id: string; details: Record<string, string | number> };

export async function rpcCreateTask(
  fields: TaskFields,
  options: {
    approvingAdminId: string | null;
    stages: string[];
    warnings: WarningRow[];
    templateId: string | null;
    /** v7.0 unit 2: a repeat with the same key returns the first task (`_once`). */
    requestKey?: string | undefined;
  },
): Promise<string> {
  const supabase = await createServerSupabase();
  const nullable: Nullable<
    Functions["task_create"]["Args"],
    | "client_id"
    | "description"
    | "approving_admin_id"
    | "event_date"
    | "event_start_at"
    | "event_end_at"
    | "location"
    | "purpose"
    | "template_id"
  > = {
    title: fields.title,
    description: fields.description,
    task_type_id: fields.taskTypeId,
    client_id: fields.clientId,
    priority: fields.priority,
    due_at: fields.dueAt,
    assignee_ids: fields.assigneeIds,
    primary_owner_id: fields.primaryOwnerId,
    approving_admin_id: options.approvingAdminId,
    event_date: fields.eventDate,
    event_start_at: fields.eventStartAt,
    event_end_at: fields.eventEndAt,
    location: fields.location,
    purpose: fields.purpose,
    stages: options.stages,
    custom_fields: fields.customFields as Json,
    warnings: options.warnings as unknown as Json,
    template_id: options.templateId,
    // Always sent, `[]` included: a missing list would take the type's default (5.3).
    reminder_rules: fields.reminderRules as unknown as Json,
  };
  // The function takes null for each of these (the generated types cannot say so).
  const args = nullable as unknown as Functions["task_create"]["Args"];
  const { data, error } = options.requestKey
    ? await supabase.rpc("task_create_once", { request_key: options.requestKey, ...args })
    : await supabase.rpc("task_create", args);
  if (error) throw error;
  return data;
}

/** camelCase changes → the jsonb keys `task_update_assignment` reads (4A mechanics 4). */
const CHANGE_KEYS: Record<keyof TaskChanges, string> = {
  title: "title",
  description: "description",
  taskTypeId: "task_type_id",
  clientId: "client_id",
  priority: "priority",
  dueAt: "due_at",
  eventDate: "event_date",
  eventStartAt: "event_start_at",
  eventEndAt: "event_end_at",
  location: "location",
  purpose: "purpose",
  customFields: "custom_fields",
  assigneeIds: "assignee_ids",
  primaryOwnerId: "primary_owner_id",
  reminderRules: "reminder_rules",
};

export async function rpcUpdateTask(
  taskId: string,
  changes: { [K in keyof TaskChanges]?: TaskChanges[K] | undefined },
  warnings: WarningRow[],
): Promise<string[]> {
  const payload: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(changes)) {
    const column = CHANGE_KEYS[key as keyof TaskChanges];
    if (column && value !== undefined) payload[column] = value;
  }
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("task_update_assignment", {
    task_id: taskId,
    changes: payload as Json,
    warnings: warnings as unknown as Json,
  });
  if (error) throw error;
  return data;
}

export async function rpcAcknowledge(taskId: string, onBehalfOf: string | null): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("task_acknowledge", {
    task_id: taskId,
    ...(onBehalfOf ? { on_behalf_of: onBehalfOf } : {}),
  });
  if (error) throw error;
}

export async function rpcStart(taskId: string, onBehalfOf: string | null): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("task_start", {
    task_id: taskId,
    ...(onBehalfOf ? { on_behalf_of: onBehalfOf } : {}),
  });
  if (error) throw error;
}

export async function rpcSubmitDone(input: {
  taskId: string;
  note: string | null;
  lateReason: string | null;
  onBehalfOf: string | null;
}): Promise<TaskState> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("task_submit_done", {
    task_id: input.taskId,
    ...(input.note ? { note: input.note } : {}),
    ...(input.lateReason ? { late_reason: input.lateReason } : {}),
    ...(input.onBehalfOf ? { on_behalf_of: input.onBehalfOf } : {}),
  });
  if (error) throw error;
  return data;
}

export async function rpcReview(
  taskId: string,
  decision: ReviewDecision,
  reason: string | null,
): Promise<TaskState> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("task_review", {
    task_id: taskId,
    decision,
    ...(reason ? { reason } : {}),
  });
  if (error) throw error;
  return data;
}

/**
 * Request changes naming the handed-in files to redo (v5.0, owner 18 Dec 2026): `task_review_files`
 * runs `task_review` (who, which step, the notification) and records the ticked files.
 */
export async function rpcReviewWithFiles(
  taskId: string,
  reason: string,
  fileIds: readonly string[],
): Promise<TaskState> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("task_review_files", {
    p_task_id: taskId,
    p_reason: reason,
    p_file_ids: [...fileIds],
  });
  if (error) throw error;
  return data;
}

/** Remind (6b.2): asks the task's people about it; returns when it can be used again. */
export async function rpcRemind(taskId: string): Promise<string> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("task_remind", { task_id: taskId });
  if (error) throw error;
  return data;
}

/** Put on hold (v1.9 W8, `task_hold`): the reason is required; returns when it was held. */
export async function rpcHold(taskId: string, reason: string): Promise<string> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("task_hold", { task_id: taskId, reason });
  if (error) throw error;
  return data;
}

/**
 * Resume (v1.9 W8, `task_resume`): a new deadline when the old one passed (the function refuses
 * otherwise); returns the deadline now in force.
 */
export async function rpcResume(taskId: string, newDueAt: string | null): Promise<string> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc(
    "task_resume",
    newDueAt ? { task_id: taskId, new_due_at: newDueAt } : { task_id: taskId },
  );
  if (error) throw error;
  return data;
}

export async function rpcCancel(taskId: string, reason: string): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("task_cancel", { task_id: taskId, reason });
  if (error) throw error;
}

export async function rpcReopen(taskId: string, reason: string): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("task_reopen", { task_id: taskId, reason });
  if (error) throw error;
}

/** The Owner's approver change; null sends the task to the Owner (4A mechanics 5). */
export async function rpcSetApprover(
  taskId: string,
  approvingAdminId: string | null,
): Promise<TaskState> {
  const supabase = await createServerSupabase();
  const args: Nullable<Functions["task_set_approver"]["Args"], "approving_admin_id"> = {
    task_id: taskId,
    approving_admin_id: approvingAdminId,
  };
  const { data, error } = await supabase.rpc(
    "task_set_approver",
    args as unknown as Functions["task_set_approver"]["Args"],
  );
  if (error) throw error;
  return data;
}

// The plain paths: stages and comments (guarded, audited) ------------------------------------------

/**
 * A worker's tick or untick. The guard sets `done_by` to the caller and stamps `done_at` with the
 * database's own time (4B review S5): the time sent here only says "tick". A refused tick matches
 * no row under RLS, or raises from the guard.
 */
export async function setStageDone(input: {
  taskId: string;
  stageId: string;
  done: boolean;
  onBehalfOf: string | null;
}): Promise<void> {
  const supabase = await createServerSupabase();
  const patch = input.done
    ? { done_at: systemClock().toISOString(), on_behalf_of: input.onBehalfOf }
    : { done_at: null, done_by: null, on_behalf_of: null };
  const { error, count } = await supabase
    .from("task_stages")
    .update(patch, { count: "exact" })
    .eq("id", input.stageId)
    .eq("task_id", input.taskId);
  if (error) throw error;
  if (count === 0) throw new AppError("NOT_FOUND", "This stage is gone. Refresh the task.");
}

/** A manager's new stage, after the last one. */
export async function addStage(taskId: string, name: string): Promise<void> {
  const supabase = await createServerSupabase();
  const last = await supabase
    .from("task_stages")
    .select("position")
    .eq("task_id", taskId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (last.error) throw last.error;
  const { error } = await supabase
    .from("task_stages")
    .insert({ task_id: taskId, name, position: nextPosition(last.data?.position ?? null) });
  if (error) throw error;
}

/** A manager removes an unticked stage (a ticked one stays: the guard refuses). */
export async function removeStage(taskId: string, stageId: string): Promise<void> {
  const supabase = await createServerSupabase();
  const { error, count } = await supabase
    .from("task_stages")
    .delete({ count: "exact" })
    .eq("id", stageId)
    .eq("task_id", taskId);
  if (error) throw error;
  if (count === 0) throw new AppError("NOT_FOUND", "This stage is gone. Refresh the task.");
}

/**
 * A stage moved to just after `afterStageId` (null: to the top) through `task_stage_move` (6b.18,
 * owner 2026-10-15): whoever may edit the task, never Crew; the database decides, keeps every tick
 * and writes the history entry.
 */
export async function rpcMoveStage(input: {
  taskId: string;
  stageId: string;
  afterStageId: string | null;
}): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("task_stage_move", {
    task_id: input.taskId,
    stage_id: input.stageId,
    ...(input.afterStageId ? { after_stage_id: input.afterStageId } : {}),
  });
  if (error) throw error;
}

/** Moves the viewer's own read of the task's comments forward to `upTo` (`task_mark_read`). */
export async function rpcMarkRead(taskId: string, upTo: string): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("task_mark_read", { task_id: taskId, up_to: upTo });
  if (error) throw error;
}

/**
 * A comment, as the caller or for a freelancer they coordinate (the guard checks, ADR-0013).
 * Returns its id: the copy shown while it was on its way gives way to that message.
 */
export async function addComment(input: {
  taskId: string;
  body: string;
  onBehalfOf: string | null;
  /** v7.0 unit 2: the composer's key for this message. */
  requestKey?: string | undefined;
}): Promise<string> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("task_comments")
    .insert({
      task_id: input.taskId,
      body: input.body,
      ...(input.onBehalfOf ? { on_behalf_of: input.onBehalfOf } : {}),
      ...(input.requestKey ? { request_key: input.requestKey } : {}),
    })
    .select("id")
    .single();
  if (!error) return data.id;
  // The same message sent again (a lost reply, then Retry): task_comments_request_key_idx
  // refuses the second one, and the first is already there, so it is saved.
  if (input.requestKey && error.code === "23505") {
    const first = await supabase
      .from("task_comments")
      .select("id")
      .eq("request_key", input.requestKey)
      .single();
    if (first.error) throw first.error;
    return first.data.id;
  }
  throw error;
}
