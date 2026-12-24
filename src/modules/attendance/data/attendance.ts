import "server-only";

import { cache } from "react";

import { readBeforeCheck } from "@/core/auth/server";
import type { Database } from "@/core/db/database.types";
import { createServerSupabase } from "@/core/db/server";

import type { PromptLeaveChoice } from "../domain/choices";
import { type DayLeave, eventActor, type HistoryDay, isEventAction } from "../domain/history";
import type { Half } from "../domain/hours";
import { type Month, monthRange } from "../domain/months";
import type { OwnToday } from "../domain/today";

/**
 * The attendance repository (CLAUDE.md rule 3). Reads go through RLS as the signed-in member
 * (own rows only) or through the security-definer reads of DATA-MODEL §3; every write is a
 * transition function (ADR-0006).
 */

/**
 * The caller's own day for today, and what today is (`attendance_own_today()`, 3b.1). Once per
 * request (`cache()`): the `(app)` layout asks for the Start-day prompt and the page's strip asks
 * again, and Next renders the two in parallel.
 */
type OwnTodayRow = Database["public"]["Functions"]["attendance_own_today"]["Returns"][number];

/** attendance_own_today()'s refusal, as `session_early()` names it (the Owner, a freelancer). */
class OwnDayRefused extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "OwnDayRefused";
  }
}

export const getOwnToday = cache(async (): Promise<OwnToday> => {
  // Started before the JWT check (`readBeforeCheck`): an Admin's or Crew's first byte waits for
  // it (the layout's Start-day prompt), so it must never queue behind the page's reads.
  // Since v2.0 X3 the answer rides in the shell's one early read (`session_early()`): the same
  // row, or the refusal attendance_own_today() would raise (the Owner, a freelancer).
  const { data, error } = await readBeforeCheck<OwnTodayRow[]>(
    (early) =>
      early.own_day
        ? { data: [early.own_day as OwnTodayRow], error: null }
        : { data: null, error: new OwnDayRefused(early.own_day_refused ?? "FORBIDDEN") },
    (supabase) => supabase.rpc("attendance_own_today"),
  );
  if (error) throw error;
  // `returns table`: PostgREST hands back a one-row array.
  const row = data?.[0];
  if (!row) throw new Error("attendance_own_today returned no row");
  return {
    workDate: row.work_date,
    attendanceStarted: row.attendance_started,
    isWorkingDay: row.is_working_day,
    day:
      row.day_id && row.state
        ? {
            id: row.day_id,
            workDate: row.work_date,
            state: row.state,
            submittedChoice: row.submitted_choice,
            finalStatus: row.final_status,
            isDayOff: row.is_day_off,
            proposedBySystem: row.proposed_by_system,
            decidedBySystem: row.decided_by_system,
            decisionReason: row.decision_reason,
            workedOnLeave: row.worked_on_leave,
            overtimeFlag: row.overtime_flag,
            overtimeReason: row.overtime_reason,
            leaveType: row.leave_type,
            startedAt: row.started_at,
            endedAt: row.ended_at,
            endNotRecorded: row.end_not_recorded,
          }
        : null,
    yesterdayOpen:
      row.yesterday_open_day_id && row.yesterday_started_at
        ? { dayId: row.yesterday_open_day_id, startedAt: row.yesterday_started_at }
        : null,
    coveringLeaveType: row.covering_leave_type,
  };
});

/** Start day: the tap is the start (`attendance_start_day()`). Returns the day id. */
export async function rpcStartDay(): Promise<string> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("attendance_start_day");
  if (error) throw error;
  return data;
}

/**
 * End day: today's started day, or yesterday's after midnight (`attendance_end_day()`), with the
 * confirmation's optional overtime note written in the same transaction (3b.2).
 */
export async function rpcEndDay(
  overtimeNote: string | null,
  overtimeMinutes: number | null,
): Promise<{ dayId: string; workDate: string }> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("attendance_end_day", {
    ...(overtimeNote ? { overtime_note: overtimeNote } : {}),
    ...(overtimeNote && overtimeMinutes ? { overtime_minutes: overtimeMinutes } : {}),
  });
  if (error) throw error;
  const row = data[0];
  if (!row) throw new Error("attendance_end_day returned no row");
  return { dayId: row.day_id, workDate: row.work_date };
}

/** The prompt's leave choice for today (`attendance_choose_leave_today()`). */
export async function rpcChooseLeaveToday(
  choice: PromptLeaveChoice,
  reason: string | null,
  half: "morning" | "afternoon" | null = null,
): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("attendance_choose_leave_today", {
    choice,
    ...(reason ? { reason } : {}),
    // v1.9 W4: a half day says which half (WORKFLOWS §1).
    ...(half ? { half } : {}),
  });
  if (error) throw error;
}

const HISTORY_COLUMNS =
  "id, work_date, state, submitted_choice, final_status, is_day_off, worked_on_leave, started_at, ended_at, end_not_recorded, overtime_flag, overtime_reason, late_minutes, late_reason, late_cleared_at, first:leave_requests!leave_request_id(type, half, credit_days), second:leave_requests!second_leave_request_id(half, credit_days), events:attendance_events(id, action, from_status, to_status, reason, actor_id, at), early:early_leave_requests(state, requested_at)";

/** v1.9 W4: the early leave a day shows, its latest request that ended it (or was answered). */
function earlyLeaveOf(
  requests: readonly { state: string; requested_at: string }[],
): NonNullable<HistoryDay["earlyLeave"]> | null {
  const shown = [...requests]
    .filter(
      (request) =>
        request.state === "approved" ||
        request.state === "left_unanswered" ||
        request.state === "corrected",
    )
    .sort((a, b) => b.requested_at.localeCompare(a.requested_at))[0];
  return (shown?.state as NonNullable<HistoryDay["earlyLeave"]> | undefined) ?? null;
}

/** A `half` column as the screens type it (checked morning | afternoon in the database). */
function halfOf(value: string | null): Half | null {
  return value === "morning" || value === "afternoon" ? value : null;
}

/**
 * v2.0.1: the leave behind a day, for its label: the linked half day's half and comp, and a split
 * day's afternoon. Read in the history's own query (two to-one embeds, no extra round trip).
 */
function dayLeaveOf(
  first: { type: string; half: string | null; credit_days: number | null } | null,
  second: { half: string | null; credit_days: number | null } | null,
): DayLeave | null {
  if (!first) return null;
  return {
    half: first.type === "half_day" ? halfOf(first.half) : null,
    comp: first.type === "half_day" && first.credit_days !== null,
    second: second ? { half: halfOf(second.half), comp: second.credit_days !== null } : null,
  };
}

/**
 * One member's days in one IST month, newest first, each with its events in the order they
 * happened (`id`: one transaction shares one `now()`, so `at` cannot order them). A month is at
 * most 31 rows, which is the page. RLS decides whose: the member's own, or anyone's for
 * `attendance.view_all` (the Owner's person history, 2.4). Event actors are relative to the
 * person the days belong to.
 */
export async function listDays(memberId: string, month: Month): Promise<HistoryDay[]> {
  const { first, last } = monthRange(month);
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("attendance_days")
    .select(HISTORY_COLUMNS)
    .eq("member_id", memberId)
    .gte("work_date", first)
    .lte("work_date", last)
    .order("work_date", { ascending: false })
    .order("id", { referencedTable: "attendance_events", ascending: true });
  if (error) throw error;
  return data.map((row) => ({
    id: row.id,
    workDate: row.work_date,
    state: row.state,
    submittedChoice: row.submitted_choice,
    finalStatus: row.final_status,
    isDayOff: row.is_day_off,
    workedOnLeave: row.worked_on_leave,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    endNotRecorded: row.end_not_recorded,
    overtimeFlag: row.overtime_flag,
    overtimeReason: row.overtime_reason,
    // v7.2: a Late the Owner cleared is no Late.
    lateMinutes: row.late_cleared_at ? null : row.late_minutes,
    lateReason: row.late_cleared_at ? null : row.late_reason,
    clearedMinutes: row.late_cleared_at ? row.late_minutes : null,
    earlyLeave: earlyLeaveOf(row.early),
    leave: dayLeaveOf(row.first, row.second),
    events: row.events.flatMap((event) =>
      isEventAction(event.action)
        ? [
            {
              id: event.id,
              action: event.action,
              fromStatus: event.from_status,
              toStatus: event.to_status,
              reason: event.reason,
              actor: eventActor(event.actor_id, memberId),
              at: event.at,
            },
          ]
        : [],
    ),
  }));
}

/**
 * v3.12 a person's month calendar (`/people/[id]/month`): the clock time of each late start in a
 * month, so the day's cell can say "10:42 am". Only the late days, two columns; the day's state
 * comes from the day strips' read (`report_people_days_v2`), so the calendar and the Month row
 * use the same words. Owner only (the page asks for `attendance.view_all`; RLS decides).
 */
export async function listLateStarts(
  memberId: string,
  month: Month,
): Promise<{ date: string; startedAt: string }[]> {
  const { first, last } = monthRange(month);
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("attendance_days")
    .select("work_date, started_at")
    .eq("member_id", memberId)
    .gte("work_date", first)
    .lte("work_date", last)
    .gt("late_minutes", 0)
    .is("late_cleared_at", null)
    .not("started_at", "is", null);
  if (error) throw error;
  return data.flatMap((row) =>
    row.started_at ? [{ date: row.work_date, startedAt: row.started_at }] : [],
  );
}
