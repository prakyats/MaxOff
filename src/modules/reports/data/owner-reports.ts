import "server-only";

import { cache } from "react";

import { createServerSupabase } from "@/core/db/server";
import { addISTDays, type ISODate } from "@/core/time";

import type { Database } from "@/core/db/database.types";

import {
  type AdminFacts,
  type BoardClient,
  type BoardFacts,
  type ClientRow,
  type ClientSummary,
  type ClientWorkFacts,
  type DelayFact,
  EMPTY_BOARD,
  type PersonFacts,
  type ProjectRecurrence,
  type ProjectPart,
  type StageFact,
} from "../domain/owner-reports";
import type { StuckItem, WaitingStage } from "../domain/stuck";
import { type TasksMonth, toTasksMonth } from "../domain/tasks-month";

/**
 * The Owner's reports' reads (v3.0, 9.3): one database function each, counted in the database and
 * refused to anyone without `reports.all` (security invoker: every row policy still decides).
 * Read only; never money (invariant 2). `cache()`d per request, so a section and its neighbour
 * share one read.
 */

function num(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** The people report's task facts per person (`report_people`). */
export const listPeopleFacts = cache(async (from: ISODate, to: ISODate): Promise<PersonFacts[]> => {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("report_people", { p_from: from, p_to: to });
  if (error) throw error;
  return data.map((row) => ({
    memberId: row.member_id,
    completed: num(row.completed) ?? 0,
    onTime: num(row.on_time) ?? 0,
    ownedCompleted: num(row.owned_completed) ?? 0,
    revisionLoops: num(row.revision_loops) ?? 0,
    handInHours: num(row.hand_in_hours),
    ackLagHours: num(row.ack_lag_hours),
    openNow: num(row.open_now) ?? 0,
    overdueNow: num(row.overdue_now) ?? 0,
  }));
});

/** The tasks due in the period that were late or still are (`report_task_delays`). */
export const listDelays = cache(async (from: ISODate, to: ISODate): Promise<DelayFact[]> => {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("report_task_delays", { p_from: from, p_to: to });
  if (error) throw error;
  return data.map((row) => ({
    taskId: row.task_id,
    title: row.title,
    primaryOwnerId: row.primary_owner_id,
    typeName: row.type_name ?? null,
    clientName: row.client_name ?? null,
    dueAt: row.due_at,
    handedInAt: row.handed_in_at ?? null,
    open: row.open,
    lateReason: row.late_reason ?? null,
  }));
});

/** The stage durations by name, overall and per project (`report_stage_durations`). */
export const listStageDurations = cache(
  async (from: ISODate, to: ISODate): Promise<StageFact[]> => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("report_stage_durations", {
      p_from: from,
      p_to: to,
    });
    if (error) throw error;
    return data.map((row) => ({
      projectId: row.project_id ?? null,
      projectName: row.project_name ?? null,
      clientName: row.client_name ?? null,
      stageKey: row.stage_key,
      stageName: row.stage_name,
      ticks: num(row.ticks) ?? 0,
      medianDays: num(row.median_days) ?? 0,
      longestDays: num(row.longest_days) ?? 0,
    }));
  },
);

/**
 * Where work is stuck (v3.3, `report_work_stuck`): in one read, the open deliverables whose next
 * stage has waited more than 3 days (now, oldest first) and the period's stage durations (the rows
 * `report_stage_durations` gives, overall and per project).
 */
export const listWorkStuck = cache(
  async (from: ISODate, to: ISODate): Promise<{ stuck: StuckItem[]; stages: StageFact[] }> => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("report_work_stuck", { p_from: from, p_to: to });
    if (error) throw error;
    const stuck: StuckItem[] = [];
    const stages: StageFact[] = [];
    for (const row of data) {
      if (row.kind === "stuck") {
        if (!row.item_id || !row.project_id || !row.client_id) continue;
        stuck.push({
          itemId: row.item_id,
          cycleId: row.cycle_id ?? null,
          projectId: row.project_id,
          clientId: row.client_id,
          projectName: row.project_name ?? "A project",
          clientName: row.client_name ?? "",
          itemTitle: row.item_title ?? "A deliverable",
          stageName: row.stage_name,
          adminId: row.admin_id ?? null,
          adminName: row.admin_name ?? null,
          waitingDays: num(row.waiting_days) ?? 0,
        });
      } else {
        stages.push({
          projectId: row.project_id ?? null,
          projectName: row.project_name ?? null,
          clientName: row.client_name ?? null,
          stageKey: row.stage_key,
          stageName: row.stage_name,
          ticks: num(row.ticks) ?? 0,
          medianDays: num(row.median_days) ?? 0,
          longestDays: num(row.longest_days) ?? 0,
        });
      }
    }
    return { stuck, stages };
  },
);

/**
 * The Month report's day strips (v3.6): one word per person and IST day. One call to
 * `report_people_days_v2`, one row per person with the day words in date order (the speed A/B on
 * #202: the row-a-day `report_people_days` passed PostgREST's 1000 rows on a large team and was read
 * page after page, each page a round trip on the last byte), spread back into a row a day here.
 */
export const listPeopleDays = cache(
  async (
    from: ISODate,
    to: ISODate,
  ): Promise<{ memberId: string; date: string; status: string }[]> => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("report_people_days_v2", {
      p_from: from,
      p_to: to,
    });
    if (error) throw error;
    return data.flatMap((row) =>
      row.statuses.map((status, index) => ({
        memberId: row.member_id,
        date: addISTDays(from, index),
        status,
      })),
    );
  },
);

/**
 * v3.7 the Work card's two rows in one read (`report_landing_work`): deliverables stuck over 3 days
 * (total, and red at 5 days or more), the Active clients with nothing planned this month, and the
 * month's working days.
 */
export const getLandingWork = cache(async (): Promise<LandingWork> => {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("report_landing_work");
  if (error) throw error;
  const row = data[0];
  return {
    total: num(row?.total) ?? 0,
    red: num(row?.red) ?? 0,
    unplanned: num(row?.unplanned_clients) ?? 0,
    workingDays: num(row?.working_days) ?? 0,
    workingDaysGone: num(row?.working_days_gone) ?? 0,
    workingDaysSoFar: num(row?.working_days_so_far) ?? 0,
  };
});

/**
 * The Work card's read (`report_landing_work`): stuck over 3 days (and red), the Active clients with
 * nothing planned, and this IST month's working days (all, before today, up to and including
 * today: the Work card's "left, including today" and clock, the Team card's "of 144 days").
 */
export type LandingWork = {
  total: number;
  red: number;
  unplanned: number;
  workingDays: number;
  workingDaysGone: number;
  workingDaysSoFar: number;
};

/** v3.7 the Tasks card's month (`report_tasks_month`): employee tasks only, counts and two names. */
export const getTasksMonth = cache(async (month: ISODate): Promise<TasksMonth> => {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("report_tasks_month", { p_month: month });
  if (error) throw error;
  return toTasksMonth(data[0] ?? null);
});

/**
 * Each client's deliverables for the period (`report_client_work_v2`: every deliverable by its
 * period date, undated ones included; owner 1 Dec 2026): counts, never money.
 */
export const listClientWork = cache(
  async (from: ISODate, to: ISODate): Promise<ClientWorkFacts[]> => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("report_client_work_v2", { p_from: from, p_to: to });
    if (error) throw error;
    return data.map((row) => ({
      clientId: row.client_id,
      clientName: row.client_name,
      planned: num(row.planned) ?? 0,
      done: num(row.done) ?? 0,
      doneOnTime: num(row.done_on_time) ?? 0,
      doneInPeriod: num(row.done_in_period) ?? 0,
      overdueNow: num(row.overdue_now) ?? 0,
      noDate: num(row.no_date) ?? 0,
      onHold: num(row.on_hold) ?? 0,
      projectsCompleted: num(row.projects_completed) ?? 0,
    }));
  },
);

type BoardRow = Database["public"]["Functions"]["report_client_board_v2"]["Returns"][number];

function toBoard(row: BoardRow): BoardClient {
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

/**
 * Every client's figures with its Admin now, for the period and the one before
 * (`report_client_board_v2`: every deliverable by its period date, No date its own part; the By
 * Admin view). Counts only.
 */
export const listClientBoard = cache(
  async (
    from: ISODate,
    to: ISODate,
    prevFrom: ISODate,
    prevTo: ISODate,
  ): Promise<BoardClient[]> => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("report_client_board_v2", {
      p_from: from,
      p_to: to,
      p_prev_from: prevFrom,
      p_prev_to: prevTo,
    });
    if (error) throw error;
    return data.map(toBoard);
  },
);

/**
 * The By Admin cards' facts row for the period (`report_admin_facts_v2`, v3.4; owner 1 Dec 2026): sent back,
 * approves in, escalations open. One row per card (null admin: Yours); a card with nothing to say
 * has no row. Never money.
 */
export const listAdminFacts = cache(async (from: ISODate, to: ISODate): Promise<AdminFacts[]> => {
  const supabase = await createServerSupabase();
  // v3.4: the same facts plus the card's next action, one read (`report_admin_facts_v2`).
  const { data, error } = await supabase.rpc("report_admin_facts_v2", { p_from: from, p_to: to });
  if (error) throw error;
  return data.map((row) => ({
    adminId: row.admin_id ?? null,
    sentBack: num(row.sent_back) ?? 0,
    approveMedianHours: num(row.approve_median_hours),
    escalated: num(row.escalated) ?? 0,
    toldAt: row.told_at ?? null,
    overdueEarlier: num(row.overdue_earlier) ?? 0,
    dueThisWeek: num(row.due_this_week) ?? 0,
    oldestOverdue:
      row.oldest_overdue_item_id && row.oldest_overdue_project_id && row.oldest_overdue_client_id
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
      row.next_due_item_id && row.next_due_project_id && row.next_due_client_id && row.next_due_date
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
  }));
});

/** One client's figures (the Owner's summary on the client's page). */
export const getClientBoard = cache(
  async (
    clientId: string,
    from: ISODate,
    to: ISODate,
    prevFrom: ISODate,
    prevTo: ISODate,
  ): Promise<BoardFacts> => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("report_client_board_v2", {
      p_from: from,
      p_to: to,
      p_prev_from: prevFrom,
      p_prev_to: prevTo,
      p_client_id: clientId,
    });
    if (error) throw error;
    const row = data[0];
    return row ? toBoard(row) : EMPTY_BOARD;
  },
);

type BoardV3Row = Database["public"]["Functions"]["report_client_board_v3"]["Returns"][number];

function toClientRow(row: BoardV3Row): ClientRow {
  return {
    ...toBoard(row),
    adminName: row.admin_name ?? null,
    active: row.active === true,
    stuck: num(row.stuck) ?? 0,
    stuckOldestDays: num(row.stuck_oldest_days),
    stuckOldestStage: row.stuck_oldest_stage ?? null,
    sentBack: num(row.sent_back) ?? 0,
  };
}

const RECURRENCES: readonly ProjectRecurrence[] = ["one_time", "weekly", "monthly"];

function toProjectPart(row: BoardV3Row & { project_id: string }): ProjectPart {
  const recurrence = RECURRENCES.find((value) => value === row.recurrence) ?? "one_time";
  return {
    projectId: row.project_id,
    projectName: row.project_name ?? "A project",
    recurrence,
    deliveryDate: row.delivery_date ?? null,
    planned: num(row.planned) ?? 0,
    done: num(row.done) ?? 0,
    overdue: num(row.overdue) ?? 0,
    noDate: num(row.no_date) ?? 0,
    held: num(row.held) ?? 0,
    onTrack: num(row.on_track) ?? 0,
    doneOnTime: num(row.done_on_time) ?? 0,
  };
}

/**
 * Client work · By client (v3.9, `report_client_board_v3`): every client with work in the period,
 * every Active client (planned 0: "Nothing planned"), and any with work stuck now, for the period
 * and the one before. Counts only.
 */
export const listClientRows = cache(
  async (from: ISODate, to: ISODate, prevFrom: ISODate, prevTo: ISODate): Promise<ClientRow[]> => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("report_client_board_v3", {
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
 * The client page's Deliverables summary (v3.9): the client's figures and one row per project with
 * a live deliverable in the period, in one read. Null: not a client of this organization.
 */
export const getClientSummary = cache(
  async (
    clientId: string,
    from: ISODate,
    to: ISODate,
    prevFrom: ISODate,
    prevTo: ISODate,
  ): Promise<ClientSummary | null> => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("report_client_board_v3", {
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

/**
 * Where work is stuck's Waiting by age and Open work by stage (v3.10, `report_work_waiting`): one
 * row per stage, every open deliverable waiting there now and its five age buckets. Counts only.
 */
export const listWorkWaiting = cache(async (): Promise<WaitingStage[]> => {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("report_work_waiting");
  if (error) throw error;
  return data.map((row) => ({
    stageName: row.stage_name ?? "A stage",
    open: num(row.open) ?? 0,
    buckets: [
      num(row.b_lt1) ?? 0,
      num(row.b_1_2) ?? 0,
      num(row.b_2_3) ?? 0,
      num(row.b_3_5) ?? 0,
      num(row.b_ge5) ?? 0,
    ],
  }));
});
