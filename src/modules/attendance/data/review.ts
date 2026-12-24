import "server-only";

import { cache } from "react";

import { withDeadlockRetry } from "@/core/db/retry";
import { createServerSupabase } from "@/core/db/server";

import { boardPart } from "./board";
import { displayName } from "@/core/lib/display-name";

import type { DayStatus } from "../domain/choices";
import { type ContextDay, weekAround } from "../domain/review-context";
import {
  type PendingDay,
  sortPending,
  type TodayDetailRow,
  todayPersonFromRow,
  type TodayPerson,
} from "../domain/review";

/**
 * The Owner's attendance reads and decisions (task 2.4). Reads go through RLS
 * (`attendance.view_all`: every member's days); decisions are `attendance_decide()`, which
 * checks `attendance.decide` itself and takes the person's lock first (ADR-0006, DATA-MODEL §3).
 */

/** At most this many waiting days are listed; nobody decides more in one sitting. */
const PENDING_LIMIT = 200;

const PENDING_COLUMNS =
  "id, member_id, work_date, submitted_choice, submitted_at, updated_at, final_status, proposed_by_system, is_day_off, started_at, late_minutes, late_reason, late_cleared_at, offline_tried_at, offline_clock_off_seconds, offline_in_time, member:members!member_id(full_name, avatar_file_id), leave_request:leave_requests!leave_request_id(state), events:attendance_events(id, action, reason)";

/** Every day waiting for the Owner, oldest first (PRODUCT "Approvals"). */
export async function listPendingDays(): Promise<PendingDay[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("attendance_days")
    .select(PENDING_COLUMNS)
    .eq("state", "pending_review")
    .order("work_date", { ascending: true })
    .order("id", { referencedTable: "attendance_events", ascending: true })
    .limit(PENDING_LIMIT);
  if (error) throw error;
  return sortPending(
    data.map((row): PendingDay => {
      const submitted = row.events.filter((event) => event.action === "submitted").at(-1);
      return {
        id: row.id,
        memberId: row.member_id,
        memberName: displayName(row.member?.full_name),
        memberAvatarFileId: row.member?.avatar_file_id ?? null,
        workDate: row.work_date,
        submittedChoice: row.submitted_choice,
        finalStatus: row.final_status,
        proposedBySystem: row.proposed_by_system,
        onApprovedLeave: row.leave_request?.state === "approved",
        isDayOff: row.is_day_off,
        startedAt: row.started_at,
        // v7.2: a Late the Owner cleared is no Late; what it was stays to be read.
        lateMinutes: row.late_cleared_at ? null : (row.late_minutes ?? null),
        lateReason: row.late_cleared_at ? null : (row.late_reason ?? null),
        clearedMinutes: row.late_cleared_at ? row.late_minutes : null,
        phoneTry: row.offline_tried_at
          ? {
              triedAt: row.offline_tried_at,
              clockOffSeconds: row.offline_clock_off_seconds ?? 0,
              inTime: row.offline_in_time ?? false,
            }
          : null,
        note: submitted?.reason ?? null,
        submittedAt: row.submitted_at,
        updatedAt: row.updated_at,
      };
    }),
  );
}

/** How many days wait for the Owner: part of the Approvals badge. */
export async function countPendingDays(): Promise<number> {
  const supabase = await createServerSupabase();
  const { count, error } = await supabase
    .from("attendance_days")
    .select("id", { count: "exact", head: true })
    .eq("state", "pending_review");
  if (error) throw error;
  return count ?? 0;
}

/**
 * Today for everyone who marks attendance (`attendance_today_detail()`, 3b.1, with the day's
 * start and end), read loosely (`TodayDetailRow`: a person with no day yet has nulls). Once per
 * request (`cache()`): /today starts it alongside the session read (`startEarly`) and reads it
 * again once the role is known.
 */
export const getTodayPeople = cache(
  async (): Promise<{ people: TodayPerson[]; isDayOff: boolean }> => {
    // Since v2.0 X3 from the board's one read (`attendance_board_today()`), with the hours.
    const people = ((await boardPart("people")) as TodayDetailRow[]).map(todayPersonFromRow);
    // A day row opened on a working day records false, so any true means today is a day off.
    return { people, isDayOff: people.some((person) => person.isDayOff) };
  },
);

/**
 * Yesterday's days with a Start day and no End day the Owner has not decided, from the End-day
 * cutoff on (`attendance_end_not_recorded_yesterday()`; kickoff 6 decision 24, amended by the owner
 * 2026-10-08), each with yesterday's state: the card's "End of day not recorded" and the board on
 * that group. Once per request.
 */
export const getUnendedYesterday = cache(async (): Promise<TodayPerson[]> => {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("attendance_end_not_recorded_yesterday");
  if (error) throw error;
  return (data as TodayDetailRow[]).map(todayPersonFromRow);
});

export async function rpcApproveDay(dayId: string): Promise<void> {
  const supabase = await createServerSupabase();
  await withDeadlockRetry(async () => {
    const { error } = await supabase.rpc("attendance_decide", {
      day_id: dayId,
      decision: "approve",
    });
    if (error) throw error;
  });
}

export async function rpcCorrectDay(
  dayId: string,
  status: DayStatus,
  reason: string,
  /**
   * v2.0.1: which half was off (a half day) and which half is comp leave (a ½ comp day: the same
   * half; a split day: status `leave`); `attendance_decide` refuses any other combination.
   */
  halves: { half: "morning" | "afternoon" | null; compHalf: "morning" | "afternoon" | null } = {
    half: null,
    compHalf: null,
  },
): Promise<void> {
  const supabase = await createServerSupabase();
  await withDeadlockRetry(async () => {
    const { error } = await supabase.rpc("attendance_decide", {
      day_id: dayId,
      decision: "correct",
      status,
      reason,
      ...(halves.half ? { half: halves.half } : {}),
      ...(halves.compHalf ? { comp_half: halves.compHalf } : {}),
    });
    if (error) throw error;
  });
}

/**
 * The Review panel's context for one waiting day (B4): whose day it is and that person's days in
 * the IST week around it. Through RLS (`attendance.view_all`, the Owner); NOT_FOUND for a day the
 * caller cannot read.
 */
export async function readDayContext(
  dayId: string,
): Promise<{ memberId: string; workDate: string; days: ContextDay[] } | null> {
  const supabase = await createServerSupabase();
  const { data: day, error } = await supabase
    .from("attendance_days")
    .select("member_id, work_date")
    .eq("id", dayId)
    .maybeSingle();
  if (error) throw error;
  if (!day) return null;
  const { from, to } = weekAround(day.work_date);
  const { data: rows, error: weekError } = await supabase
    .from("attendance_days")
    .select("work_date, state, submitted_choice, final_status")
    .eq("member_id", day.member_id)
    .gte("work_date", from)
    .lte("work_date", to);
  if (weekError) throw weekError;
  return {
    memberId: day.member_id,
    workDate: day.work_date,
    days: rows.map((row) => ({
      workDate: row.work_date,
      state: row.state,
      submittedChoice: row.submitted_choice,
      finalStatus: row.final_status,
    })),
  };
}
