import { z } from "zod";

import {
  type AdminFacts,
  type BoardClient,
  type ClientRow,
  type DelayFact,
  EMPTY_ADMIN_FACTS,
} from "./owner-reports";
import { type PersonTasks, toPersonTasks } from "./tasks-by-person";

/**
 * The Owner's report rows as the database gives them, and as the app reads them: one mapping for
 * the live reads (`data/owner-reports.ts`) and for the rows a closed month keeps (owner 22 Dec
 * 2026; DATA-MODEL §9a `people`, `client_work`), so both draw the same screen. Counts, days and
 * names only, never money.
 *
 * The saved rows are read back for years. Every key here is in every document since the first; a
 * key added later must be optional.
 */

/** A count or a median as the database sends it; null stays null. */
export function num(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

const id = z.string();
const count = z.number().nullable();

const boardRowSchema = z.object({
  client_id: id,
  client_name: z.string(),
  admin_id: id.nullable(),
  planned: count,
  done: count,
  overdue: count,
  no_date: count,
  held: count,
  on_track: count,
  done_on_time: count,
  overdue_outside: count,
  oldest_overdue_days: count,
  due_so_far: count,
  due_next_3_days: count,
  projects_completed: count,
  prev_planned: count,
  prev_done: count,
  prev_done_on_time: count,
  prev_open: count,
});

/** One client's row (`report_client_board_v2`, and the client part of `_v3`). */
export function toBoardClient(row: z.output<typeof boardRowSchema>): BoardClient {
  return {
    clientId: row.client_id,
    clientName: row.client_name,
    adminId: row.admin_id ?? null,
    planned: num(row.planned) ?? 0,
    done: num(row.done) ?? 0,
    overdue: num(row.overdue) ?? 0,
    noDate: num(row.no_date) ?? 0,
    held: num(row.held) ?? 0,
    onTrack: num(row.on_track) ?? 0,
    doneOnTime: num(row.done_on_time) ?? 0,
    overdueOutside: num(row.overdue_outside) ?? 0,
    oldestOverdueDays: num(row.oldest_overdue_days),
    dueSoFar: num(row.due_so_far) ?? 0,
    dueNext3Days: num(row.due_next_3_days) ?? 0,
    projectsCompleted: num(row.projects_completed) ?? 0,
    prevPlanned: num(row.prev_planned) ?? 0,
    prevDone: num(row.prev_done) ?? 0,
    prevDoneOnTime: num(row.prev_done_on_time) ?? 0,
    prevOpen: num(row.prev_open) ?? 0,
  };
}

const clientRowSchema = boardRowSchema.extend({
  admin_name: z.string().nullable(),
  active: z.boolean().nullable(),
  stuck: count,
  stuck_oldest_days: count,
  stuck_oldest_stage: z.string().nullable(),
  sent_back: count,
});

/** One client's row on By client (`report_client_board_v3`). */
export function toClientRow(row: z.output<typeof clientRowSchema>): ClientRow {
  return {
    ...toBoardClient(row),
    adminName: row.admin_name ?? null,
    active: row.active === true,
    stuck: num(row.stuck) ?? 0,
    stuckOldestDays: num(row.stuck_oldest_days),
    stuckOldestStage: row.stuck_oldest_stage ?? null,
    sentBack: num(row.sent_back) ?? 0,
  };
}

const lateRowSchema = z.object({
  task_id: id,
  title: z.string(),
  primary_owner_id: id,
  type_name: z.string().nullable(),
  client_name: z.string().nullable(),
  due_at: z.string(),
  handed_in_at: z.string().nullable(),
  open: z.boolean(),
  late_reason: z.string().nullable(),
});

/** One late or overdue task (`report_task_delays_v2`). */
export function toDelayFact(row: z.output<typeof lateRowSchema>): DelayFact {
  return {
    taskId: row.task_id,
    title: row.title,
    primaryOwnerId: row.primary_owner_id,
    typeName: row.type_name ?? null,
    clientName: row.client_name ?? null,
    dueAt: row.due_at,
    handedInAt: row.handed_in_at ?? null,
    open: row.open,
    lateReason: row.late_reason ?? null,
  };
}

// A closed month's saved rows -------------------------------------------------------------------

const savedPeopleSchema = z.object({
  rows: z.array(
    z.object({
      member_id: id,
      full_name: z.string(),
      engagement: z.string(),
      due: count,
      due_done: count,
      owned_completed: count,
      on_time: count,
      completed_late: count,
      helped: count,
      revision_loops: count,
      hand_in_hours: count,
      noted_in_hours: count,
      open_now: count,
      overdue_now: count,
    }),
  ),
  late: z.array(lateRowSchema),
});

/** Tasks by person as a closed month kept it: its rows, and its late and overdue tasks. */
export function savedPeople(report: unknown): { rows: PersonTasks[]; late: DelayFact[] } {
  const saved = savedPeopleSchema.safeParse(report);
  if (!saved.success) throw new Error("A closed month's Tasks by person couldn't be read.");
  return { rows: saved.data.rows.map(toPersonTasks), late: saved.data.late.map(toDelayFact) };
}

/**
 * One client as a closed month kept them: overdue and stuck of the month or from before it only, and
 * nothing due after it (the live row counts later work beside the month). `on_board`: By Admin's own
 * list has them too. The longest wait is the client's page's, which is always live.
 */
const savedClientSchema = clientRowSchema
  .omit({
    overdue_outside: true,
    due_next_3_days: true,
    stuck_oldest_days: true,
    stuck_oldest_stage: true,
  })
  .extend({ on_board: z.boolean(), overdue_earlier: count })
  .transform((row) => ({
    ...row,
    overdue_outside: row.overdue_earlier,
    due_next_3_days: 0,
    stuck_oldest_days: null,
    stuck_oldest_stage: null,
  }));

const savedClientWorkSchema = z.object({
  clients: z.array(savedClientSchema),
  admins: z.array(
    z.object({
      admin_id: id.nullable(),
      sent_back: count,
      approve_median_hours: count,
      overdue_earlier: count,
    }),
  ),
});

/**
 * Client work as a closed month kept it: By client's rows, By Admin's clients with their Admins'
 * names as they were, and each card's own facts. A card's next action and open escalations are
 * today's work and were not kept: they stand on this month's page.
 */
export function savedClientWork(report: unknown): {
  rows: ClientRow[];
  board: BoardClient[];
  adminNames: ReadonlyMap<string, string>;
  facts: AdminFacts[];
} {
  const saved = savedClientWorkSchema.safeParse(report);
  if (!saved.success) throw new Error("A closed month's Client work couldn't be read.");
  const { clients, admins } = saved.data;
  return {
    rows: clients.map(toClientRow),
    board: clients.filter((client) => client.on_board).map(toBoardClient),
    adminNames: new Map(
      clients.flatMap((client) =>
        client.admin_id && client.admin_name ? [[client.admin_id, client.admin_name]] : [],
      ),
    ),
    facts: admins.map((row) => ({
      ...EMPTY_ADMIN_FACTS,
      adminId: row.admin_id,
      sentBack: num(row.sent_back) ?? 0,
      approveMedianHours: num(row.approve_median_hours),
      overdueEarlier: num(row.overdue_earlier) ?? 0,
    })),
  };
}
