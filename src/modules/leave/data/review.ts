import "server-only";

import { withDeadlockRetry } from "@/core/db/retry";
import { createServerSupabase } from "@/core/db/server";
import { displayName } from "@/core/lib/display-name";

import {
  mergePendingPairs,
  type PendingLeave,
  type PersonPendingLeave,
  sortPendingLeave,
} from "../domain/review";
import {
  LEAVE_SOURCES,
  type LeaveSource,
  type LeaveHalf,
  type LeaveState,
  type LeaveType,
  toHalf,
} from "../domain/requests";

/**
 * The Owner's leave reads and decisions (task 2.4). Reads go through RLS
 * (`attendance.view_all`); decisions are `leave_decide`, `leave_owner_edit` and
 * `leave_owner_cancel`, which check `attendance.decide` and take the person's lock first.
 */

const PENDING_LIMIT = 200;

const PENDING_COLUMNS =
  "id, member_id, type, start_date, end_date, reason, source, requests_cancellation, created_at, credit_days, half, pair_id, member:members!member_id(full_name, avatar_file_id), original:supersedes_id(type, start_date, end_date, state)";

function toSource(value: string): LeaveSource {
  if ((LEAVE_SOURCES as readonly string[]).includes(value)) return value as LeaveSource;
  throw new Error(`Unknown leave source: ${value}`);
}

/**
 * Every request waiting for the Owner, oldest first. Gate requests (`source = attendance`) are
 * left out: they are decided with their day, in the Attendance group (WORKFLOWS §2). v2.0.1: a
 * waiting split day (two halves sharing a `pair_id`) is one item (`mergePendingPairs`), here and
 * on the Owner's Today, so one Approve or Reject decides it and "Approve all" never sends a half
 * twice.
 */
export async function listPendingRequests(): Promise<PendingLeave[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("leave_requests")
    .select(PENDING_COLUMNS)
    .eq("state", "submitted")
    .neq("source", "attendance")
    .order("created_at", { ascending: true })
    .limit(PENDING_LIMIT);
  if (error) throw error;
  return sortPendingLeave(
    mergePendingPairs(
      data.map((row): PendingLeave => {
        // The request this one changes: one object or null (see data/leave.ts).
        const { original } = row;
        return {
          id: row.id,
          memberId: row.member_id,
          memberName: displayName(row.member?.full_name),
          memberAvatarFileId: row.member?.avatar_file_id ?? null,
          type: row.type,
          startDate: row.start_date,
          endDate: row.end_date,
          reason: row.reason,
          source: toSource(row.source),
          requestsCancellation: row.requests_cancellation,
          createdAt: row.created_at,
          creditDays: row.credit_days === null ? null : Number(row.credit_days),
          half: toHalf(row.half),
          pairId: row.pair_id,
          original: original
            ? {
                type: original.type,
                startDate: original.start_date,
                endDate: original.end_date,
                state: original.state,
              }
            : null,
        };
      }),
    ),
  );
}

/** What waits for the Owner about one person, as Approvals has it: their days (IST dates) and their leave. */
export type PersonWaiting = { days: string[]; leave: PersonPendingLeave[] };

/**
 * One person's waiting days, of any month, and waiting leave in one read (`person_waiting()`, the calm
 * person's page, 23 Dec 2026), for "Needs you" on their first tab and on Leave. The same requests, in the same
 * order, as Approvals' (`listPendingRequests`); RLS decides whose.
 */
export async function readPersonWaiting(memberId: string): Promise<PersonWaiting> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("person_waiting", { p_member: memberId });
  if (error) throw error;
  const waiting = data as {
    days: string[];
    leave: {
      id: string;
      type: LeaveType;
      start_date: string;
      end_date: string;
      reason: string | null;
      source: string;
      requests_cancellation: boolean;
      created_at: string;
      credit_days: number | string | null;
      half: string | null;
      pair_id: string | null;
      original: {
        type: LeaveType;
        start_date: string;
        end_date: string;
        state: LeaveState;
      } | null;
    }[];
  };
  return {
    days: waiting.days,
    leave: sortPendingLeave(
      mergePendingPairs(
        waiting.leave.map((row): PersonPendingLeave => ({
          id: row.id,
          memberId,
          type: row.type,
          startDate: row.start_date,
          endDate: row.end_date,
          reason: row.reason,
          source: toSource(row.source),
          requestsCancellation: row.requests_cancellation,
          createdAt: row.created_at,
          creditDays: row.credit_days === null ? null : Number(row.credit_days),
          half: toHalf(row.half),
          pairId: row.pair_id,
          original: row.original
            ? {
                type: row.original.type,
                startDate: row.original.start_date,
                endDate: row.original.end_date,
                state: row.original.state,
              }
            : null,
        })),
      ),
    ),
  };
}

/** How many requests wait for the Owner: part of the Approvals badge. */
export async function countPendingRequests(): Promise<number> {
  const supabase = await createServerSupabase();
  const { count, error } = await supabase
    .from("leave_requests")
    .select("id", { count: "exact", head: true })
    .eq("state", "submitted")
    .neq("source", "attendance");
  if (error) throw error;
  return count ?? 0;
}

/** Approve (returns the dates whose earlier Owner decision was kept) or reject with a reason. */
export async function rpcDecide(
  requestId: string,
  decision: "approve" | "reject",
  reason: string | null,
): Promise<string[]> {
  const supabase = await createServerSupabase();
  return withDeadlockRetry(async () => {
    const { data, error } = await supabase.rpc("leave_decide", {
      request_id: requestId,
      decision,
      ...(reason ? { reason } : {}),
    });
    if (error) throw error;
    return data[0]?.kept_dates ?? [];
  });
}

export async function rpcApprove(requestId: string): Promise<string[]> {
  return rpcDecide(requestId, "approve", null);
}

export async function rpcOwnerEdit(input: {
  requestId: string;
  type: LeaveType;
  startDate: string;
  endDate: string;
  reason: string | null;
  /** v2.0.1, a half day only: which half is off, and a ½ comp day; null keeps the original's. */
  half?: LeaveHalf | null;
  comp?: boolean | null;
}): Promise<string[]> {
  const supabase = await createServerSupabase();
  return withDeadlockRetry(async () => {
    const { data, error } = await supabase.rpc("leave_owner_edit", {
      request_id: input.requestId,
      type: input.type,
      start_date: input.startDate,
      end_date: input.endDate,
      ...(input.reason ? { reason: input.reason } : {}),
      ...(input.type === "half_day" && input.half ? { half: input.half } : {}),
      ...(input.type === "half_day" && typeof input.comp === "boolean" ? { comp: input.comp } : {}),
    });
    if (error) throw error;
    return data[0]?.kept_dates ?? [];
  });
}

export async function rpcOwnerCancel(requestId: string, reason: string): Promise<void> {
  const supabase = await createServerSupabase();
  await withDeadlockRetry(async () => {
    const { error } = await supabase.rpc("leave_owner_cancel", { request_id: requestId, reason });
    if (error) throw error;
  });
}
