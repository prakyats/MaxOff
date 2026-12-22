import "server-only";

import { createServerSupabase } from "@/core/db/server";
import { addISTDays, istDayStart, type ISODate } from "@/core/time";

import type { EventTask, KpiFacts } from "../domain/dashboards";

/**
 * The task reads behind the dashboards (6A: My Day, Today, the Admin's work report). Under RLS as
 * the signed-in member, like every task read: `app.task_visible()` decides what exists.
 */

/**
 * The event tasks (an event date, kickoff 4) on the IST days `from` to `to`, cancelled ones left
 * out, with their people: My Day's events and Today's events strip (Kickoff 6 decisions 2, 12), and
 * the calendar's events (6.4, decision 14: the end time, the client label and the type).
 */
export async function listEventTasks(from: ISODate, to: ISODate): Promise<EventTask[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("tasks")
    .select(
      "id, title, state, event_date, event_start_at, event_end_at, location, client_id, task_type_id, primary_owner_id, created_by, task_assignees(member_id, removed_at)",
    )
    .gte("event_date", from)
    .lte("event_date", to)
    .neq("state", "cancelled")
    .order("event_date", { ascending: true })
    .order("event_start_at", { ascending: true, nullsFirst: true });
  if (error) throw error;
  return data.flatMap((row) =>
    row.event_date
      ? [
          {
            id: row.id,
            title: row.title,
            state: row.state,
            eventDate: row.event_date as ISODate,
            eventStartAt: row.event_start_at,
            eventEndAt: row.event_end_at,
            location: row.location,
            clientId: row.client_id,
            taskTypeId: row.task_type_id,
            primaryOwnerId: row.primary_owner_id,
            createdById: row.created_by,
            assigneeIds: row.task_assignees
              .filter((a) => a.removed_at === null)
              .map((a) => a.member_id),
          },
        ]
      : [],
  );
}

/**
 * The week strip's two reads in one (v2.0 X3, `own_week()`; ARCHITECTURE §19 "Six connections"):
 * the event tasks in [from, to] exactly as `listEventTasks` reads them, and the holidays in the
 * same window (`listHolidays` read them all; every week strip keeps the window's), the caller's own
 * approved leave touching it and the freelancers they coordinate now (`leave`, `freelancers`: the
 * /my-day folds), and the Tasks tab's request count and escalation thresholds (`requests_to_decide`,
 * `ack_escalate_*`: the /tasks fold). At most 62 days (the database refuses more). RLS decides every row, as for the
 * API reads.
 */
export async function listOwnWeek(
  from: ISODate,
  to: ISODate,
): Promise<{
  events: EventTask[];
  holidays: { id: string; date: ISODate; name: string }[];
  /** The caller's own approved leave touching the window; undefined from an older own_week. */
  leave: { type: string; startDate: string; endDate: string }[] | undefined;
  /** The members the caller coordinates now (not windowed); undefined from an older own_week. */
  freelancers: string[] | undefined;
  /**
   * The pending task requests the caller may decide, never their own (`countRequestsToDecide`;
   * not windowed); undefined from an older own_week.
   */
  requestsToDecide: number | undefined;
  /** The organisation's "not noted" escalation thresholds; null from an older own_week or none visible. */
  escalation: { ackEscalateHours: number; ackEscalateOwnerHours: number } | null;
}> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("own_week", { from_date: from, to_date: to });
  if (error) throw error;
  const week = data as {
    leave?: { type: string; start_date: string; end_date: string }[];
    freelancers?: string[];
    requests_to_decide?: number;
    ack_escalate_hours?: number | null;
    ack_escalate_owner_hours?: number | null;
    holidays: { id: string; date: string; name: string }[];
    events: {
      id: string;
      title: string;
      state: EventTask["state"];
      event_date: string;
      event_start_at: string | null;
      event_end_at: string | null;
      location: string | null;
      client_id: string | null;
      task_type_id: string;
      primary_owner_id: string;
      assignee_ids: string[];
    }[];
  };
  return {
    freelancers: week.freelancers,
    requestsToDecide: week.requests_to_decide,
    escalation:
      week.ack_escalate_hours != null && week.ack_escalate_owner_hours != null
        ? {
            ackEscalateHours: week.ack_escalate_hours,
            ackEscalateOwnerHours: week.ack_escalate_owner_hours,
          }
        : null,
    leave: week.leave?.map((row) => ({
      type: row.type,
      startDate: row.start_date,
      endDate: row.end_date,
    })),
    holidays: week.holidays.map((row) => ({
      id: row.id,
      date: row.date as ISODate,
      name: row.name,
    })),
    events: week.events.map((row) => ({
      id: row.id,
      title: row.title,
      state: row.state,
      eventDate: row.event_date as ISODate,
      eventStartAt: row.event_start_at,
      eventEndAt: row.event_end_at,
      location: row.location,
      clientId: row.client_id,
      taskTypeId: row.task_type_id,
      primaryOwnerId: row.primary_owner_id,
      assigneeIds: row.assignee_ids,
    })),
  };
}

/** PostgREST answers at most 1000 rows a call (`max_rows`): longer reads go page by page. */
const PAGE = 1000;

async function allPages<T>(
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

/**
 * The facts the Admin's work report counts (6.3, PRODUCT §4.13), for the IST days `from` to `to`
 * inclusive: every hand-in (a submission version), every review, and every "Task Noted" in the
 * range, on the tasks the viewer sees, read page by page (a quarter and the one before it can
 * pass PostgREST's row limit).
 */
export async function listKpiFacts(from: ISODate, to: ISODate): Promise<KpiFacts> {
  const supabase = await createServerSupabase();
  const start = istDayStart(from).toISOString();
  const end = istDayStart(addISTDays(to, 1)).toISOString();
  const [submissions, reviews, notes] = await Promise.all([
    allPages((first, last) =>
      supabase
        .from("task_submissions")
        .select("id, task_id, at, judged_at, tasks!inner(primary_owner_id, due_at)")
        .gte("at", start)
        .lt("at", end)
        .order("id")
        .range(first, last),
    ),
    allPages((first, last) =>
      supabase
        .from("task_reviews")
        .select(
          "id, task_id, step, decision, reviewer_id, submission_id, at, tasks!inner(primary_owner_id)",
        )
        .gte("at", start)
        .lt("at", end)
        .order("id")
        .range(first, last),
    ),
    allPages((first, last) =>
      supabase
        .from("task_assignees")
        .select("task_id, member_id, assigned_at, acknowledged_at")
        .gte("acknowledged_at", start)
        .lt("acknowledged_at", end)
        .order("task_id")
        .order("member_id")
        .range(first, last),
    ),
  ]);
  // A submission's or review's own submission, for the turnaround (Done → this approval).
  const submissionIds = reviews.flatMap((r) => (r.submission_id ? [r.submission_id] : []));
  const handIns = new Map(submissions.map((s) => [s.id, s.at]));
  const missing = submissionIds.filter((id) => !handIns.has(id));
  // In slices: a list of ids is part of the address.
  for (let first = 0; first < missing.length; first += 200) {
    const earlier = await supabase
      .from("task_submissions")
      .select("id, at")
      .in("id", missing.slice(first, first + 200));
    if (earlier.error) throw earlier.error;
    for (const row of earlier.data) handIns.set(row.id, row.at);
  }
  return {
    submissions: submissions.map((s) => ({
      taskId: s.task_id,
      at: s.at,
      // v5.5: with a pasted Drive link in it, on time or late is when it was all there, not Google's time.
      judgedAt: s.judged_at ?? s.at,
      primaryOwnerId: s.tasks.primary_owner_id,
      dueAt: s.tasks.due_at,
    })),
    reviews: reviews.map((r) => ({
      taskId: r.task_id,
      step: r.step as "admin" | "owner",
      decision: r.decision,
      reviewerId: r.reviewer_id,
      at: r.at,
      handedInAt: r.submission_id ? (handIns.get(r.submission_id) ?? null) : null,
      primaryOwnerId: r.tasks.primary_owner_id,
    })),
    notes: notes.flatMap((n) =>
      n.acknowledged_at
        ? [
            {
              taskId: n.task_id,
              memberId: n.member_id,
              assignedAt: n.assigned_at,
              acknowledgedAt: n.acknowledged_at,
            },
          ]
        : [],
    ),
  };
}
