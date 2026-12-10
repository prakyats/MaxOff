import "server-only";

import { cache } from "react";

import { createServerSupabase } from "@/core/db/server";
import type { ISODate } from "@/core/time";

import type { Database } from "@/core/db/database.types";

import type {
  ClientRow,
  ClientSummary,
  ProjectPart,
  ProjectRecurrence,
} from "../domain/owner-reports";
import type { MyAdminFacts, MyClientRow } from "../domain/admin-reports";

/**
 * The Admin's Reports' reads (v3.14, locked 3 Dec 2026, page 13): the "Your clients" card is the
 * card the Owner sees for that Admin on By Admin, so it is counted by the same rules, on the
 * caller's own clients only (`report_my_client_board`, `report_my_admin_facts`: security definer,
 * `reports.scoped` or `reports.all`, the caller's org and `clients.admin_id = the caller` filtered
 * explicitly). Counts, names and dates only: never money, attendance or leave. `cache()`d per
 * request.
 */

function num(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

type MyBoardRow = Database["public"]["Functions"]["report_my_client_board"]["Returns"][number];

function toClientRow(row: MyBoardRow): MyClientRow {
  const client: ClientRow = {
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
    adminName: row.admin_name ?? null,
    active: row.active === true,
    stuck: num(row.stuck) ?? 0,
    stuckOldestDays: num(row.stuck_oldest_days),
    stuckOldestStage: row.stuck_oldest_stage ?? null,
    sentBack: num(row.sent_back) ?? 0,
  };
  return { ...client, heldSince: (row.held_since as ISODate | null) ?? null };
}

const RECURRENCES: readonly ProjectRecurrence[] = ["one_time", "weekly", "monthly"];

function toProjectPart(row: MyBoardRow & { project_id: string }): ProjectPart {
  return {
    projectId: row.project_id,
    projectName: row.project_name ?? "A project",
    recurrence: RECURRENCES.find((value) => value === row.recurrence) ?? "one_time",
    deliveryDate: (row.delivery_date as ISODate | null) ?? null,
    planned: num(row.planned) ?? 0,
    done: num(row.done) ?? 0,
    overdue: num(row.overdue) ?? 0,
    noDate: num(row.no_date) ?? 0,
    held: num(row.held) ?? 0,
    onTrack: num(row.on_track) ?? 0,
    doneOnTime: num(row.done_on_time) ?? 0,
  };
}

/** The clients the caller runs, for the period and the one before (the "Your clients" card). */
export const listMyClientRows = cache(
  async (
    from: ISODate,
    to: ISODate,
    prevFrom: ISODate,
    prevTo: ISODate,
  ): Promise<MyClientRow[]> => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("report_my_client_board", {
      p_from: from,
      p_to: to,
      p_prev_from: prevFrom,
      p_prev_to: prevTo,
    });
    if (error) throw error;
    return data.filter((row) => row.project_id === null).map(toClientRow);
  },
);

/**
 * One of the caller's clients with its projects (an Admin's Deliverables card on the client's
 * page). Null: not a client the caller runs.
 */
export const getMyClientSummary = cache(
  async (
    clientId: string,
    from: ISODate,
    to: ISODate,
    prevFrom: ISODate,
    prevTo: ISODate,
  ): Promise<ClientSummary | null> => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("report_my_client_board", {
      p_from: from,
      p_to: to,
      p_prev_from: prevFrom,
      p_prev_to: prevTo,
      p_client_id: clientId,
    });
    if (error) throw error;
    const head = data.find((row) => row.project_id === null);
    if (!head) return null;
    const projects: ProjectPart[] = [];
    for (const row of data) {
      if (row.project_id !== null)
        projects.push(toProjectPart({ ...row, project_id: row.project_id }));
    }
    return { client: toClientRow(head), projects };
  },
);

/** The caller's card facts: sent back, approves in (now and before), the next action. */
export const getMyAdminFacts = cache(
  async (from: ISODate, to: ISODate, prevFrom: ISODate, prevTo: ISODate): Promise<MyAdminFacts> => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("report_my_admin_facts", {
      p_from: from,
      p_to: to,
      p_prev_from: prevFrom,
      p_prev_to: prevTo,
    });
    if (error) throw error;
    const row = data[0];
    return {
      sentBack: num(row?.sent_back) ?? 0,
      approveMedianHours: num(row?.approve_median_hours),
      prevApproveMedianHours: num(row?.prev_approve_median_hours),
      overdueEarlier: num(row?.overdue_earlier) ?? 0,
      dueThisWeek: num(row?.due_this_week) ?? 0,
      workingDays: num(row?.working_days) ?? 0,
      workingDaysGone: num(row?.working_days_gone) ?? 0,
      samePointTo: (row?.same_point_to as ISODate | undefined) ?? prevTo,
      oldestOverdue:
        row?.oldest_overdue_item_id && row.oldest_overdue_project_id && row.oldest_overdue_client_id
          ? {
              itemId: row.oldest_overdue_item_id,
              projectId: row.oldest_overdue_project_id,
              cycleId: row.oldest_overdue_cycle_id ?? null,
              clientId: row.oldest_overdue_client_id,
              title: row.oldest_overdue_title ?? "A deliverable",
              clientName: row.oldest_overdue_client_name ?? "",
              days: num(row.oldest_overdue_days) ?? 0,
            }
          : null,
      nextDue:
        row?.next_due_item_id &&
        row.next_due_project_id &&
        row.next_due_client_id &&
        row.next_due_date
          ? {
              itemId: row.next_due_item_id,
              projectId: row.next_due_project_id,
              cycleId: row.next_due_cycle_id ?? null,
              clientId: row.next_due_client_id,
              title: row.next_due_title ?? "A deliverable",
              clientName: row.next_due_client_name ?? "",
              date: row.next_due_date,
            }
          : null,
    };
  },
);
