import "server-only";

import type { Database } from "@/core/db/database.types";
import { createServerSupabase } from "@/core/db/server";

import {
  LEAVE_SOURCES,
  type LeaveHalf,
  type LeaveSource,
  type LeaveType,
  type OwnLeaveRequest,
  toHalf,
} from "../domain/requests";

/**
 * The leave repository (CLAUDE.md rule 3). Reads go through RLS as the signed-in member (own
 * rows only, DATA-MODEL §3); every write is a transition function (ADR-0006).
 */

/** Requests per page, on the member's own list and on a person's page: every list is paginated. */
export const LEAVE_PAGE_SIZE = 20;

/**
 * The check constraint allows exactly these three. An unknown one fails loudly: guessing
 * "form" could offer an action the functions refuse for a new source.
 */
function toSource(value: string): LeaveSource {
  if ((LEAVE_SOURCES as readonly string[]).includes(value)) return value as LeaveSource;
  throw new Error(`Unknown leave source: ${value}`);
}

/**
 * One page of the caller's own requests by their dates (`own_leave_page()`, the calm Leave requests, 23 Dec
 * 2026): coming, the nearest first; then past, the latest first. After them, with every page, all the ones
 * they took back, for the list's last line; `total` counts the others, which are the ones that are paged. Each
 * row brings the leave it changes and whether a change of it waits, in one call.
 */
export async function listOwnLeave(page: number): Promise<LeavePage> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("own_leave_page", pageOf(page));
  if (error) throw error;
  return toLeavePage(data);
}

/**
 * The same page of one member's leave as the Owner reads it on that person's page (`member_leave_page()`): what
 * waits for his decision is not in it, because it stands above the list (`readPersonWaiting`); leave chosen at
 * the start of a day is, since it is decided with that day. Every page ends with all they took back; `total`
 * counts the others. RLS decides whose: anyone's for
 * `attendance.view_all`, otherwise the caller's own.
 */
export async function listMemberLeave(memberId: string, page: number): Promise<LeavePage> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("member_leave_page", {
    p_member: memberId,
    ...pageOf(page),
  });
  if (error) throw error;
  return toLeavePage(data);
}

export type LeavePage = { requests: OwnLeaveRequest[]; total: number };

const pageOf = (page: number) => ({
  p_limit: LEAVE_PAGE_SIZE,
  p_offset: (page - 1) * LEAVE_PAGE_SIZE,
});

type LeaveRow = Database["public"]["Functions"]["own_leave_page"]["Returns"][number];

function toLeavePage(rows: LeaveRow[]): LeavePage {
  const requests = rows.map((row): OwnLeaveRequest => {
    // A function's columns are typed not-null; these may be null.
    const originalType = row.original_type as LeaveType | null;
    const creditDays = row.credit_days as number | null;
    return {
      id: row.id,
      type: row.type,
      startDate: row.start_date,
      endDate: row.end_date,
      reason: row.reason as string | null,
      state: row.state,
      source: toSource(row.source),
      supersedesId: row.supersedes_id as string | null,
      requestsCancellation: row.requests_cancellation,
      decisionReason: row.decision_reason as string | null,
      createdAt: row.created_at,
      original: originalType
        ? { type: originalType, startDate: row.original_start, endDate: row.original_end }
        : null,
      hasOpenChange: row.has_open_change,
      creditDays: creditDays === null ? null : Number(creditDays),
      half: toHalf(row.half),
      pairId: row.pair_id as string | null,
    };
  });
  return { requests, total: rows[0]?.total ?? 0 };
}

/** A comp leave request for one date (`leave_submit_comp`, 3b.2): the credit is reserved with it. */
export async function rpcSubmitComp(input: {
  date: string;
  halfDay: boolean;
  reason: string | null;
  half?: "morning" | "afternoon" | null;
}): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("leave_submit_comp", {
    start_date: input.date,
    half_day: input.halfDay,
    ...(input.reason ? { reason: input.reason } : {}),
    ...(input.halfDay && input.half ? { half: input.half } : {}),
  });
  if (error) throw error;
}

/**
 * v2.0.1 "Full day: ½ comp + ½ leave" (`leave_submit_split`): both halves of one date at once, the
 * comp half's ½ credit reserved with it. Returns the pair's id.
 */
export async function rpcSubmitSplit(input: {
  date: string;
  compHalf: LeaveHalf;
  reason: string | null;
}): Promise<string> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("leave_submit_split", {
    work_date: input.date,
    comp_half: input.compHalf,
    ...(input.reason ? { reason: input.reason } : {}),
  });
  if (error) throw error;
  return data;
}

export async function rpcSubmit(input: {
  type: LeaveType;
  startDate: string;
  endDate: string;
  reason: string | null;
  half?: "morning" | "afternoon" | null;
}): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("leave_submit", {
    type: input.type,
    start_date: input.startDate,
    end_date: input.endDate,
    ...(input.reason ? { reason: input.reason } : {}),
    // v1.9 W4: which half of a half day (WORKFLOWS §1).
    ...(input.type === "half_day" && input.half ? { half: input.half } : {}),
  });
  if (error) throw error;
}

export async function rpcWithdraw(requestId: string): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("leave_withdraw", { request_id: requestId });
  if (error) throw error;
}

export async function rpcRequestChange(
  requestId: string,
  change:
    | { cancel: true; reason: string | null }
    | {
        cancel: false;
        type: LeaveType;
        startDate: string;
        endDate: string;
        reason: string | null;
        half?: LeaveHalf | null;
      },
): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc(
    "leave_request_change",
    change.cancel
      ? { request_id: requestId, cancel: true, ...(change.reason ? { reason: change.reason } : {}) }
      : {
          request_id: requestId,
          type: change.type,
          start_date: change.startDate,
          end_date: change.endDate,
          ...(change.reason ? { reason: change.reason } : {}),
          // v2.0.1: the chosen half of a half-day change (the function keeps the original's
          // otherwise).
          ...(change.type === "half_day" && change.half ? { half: change.half } : {}),
        },
  );
  if (error) throw error;
}

/**
 * A member's **approved** leave touching the IST days `from` to `to` (My Day's quiet line, 6.1,
 * Kickoff 6 decision 2): the type and the dates, nothing else. RLS: their own rows.
 */
export async function listApprovedLeaveBetween(
  memberId: string,
  from: string,
  to: string,
): Promise<{ type: LeaveType; startDate: string; endDate: string }[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("leave_requests")
    .select("type, start_date, end_date")
    .eq("member_id", memberId)
    .eq("state", "approved")
    .lte("start_date", to)
    .gte("end_date", from)
    .order("start_date", { ascending: true });
  if (error) throw error;
  return data.map((row) => ({ type: row.type, startDate: row.start_date, endDate: row.end_date }));
}

/** A leave request on the calendar (6.4): approved, or still waiting ("requested"). */
export type LeaveSpan = {
  id: string;
  memberId: string;
  type: LeaveType;
  startDate: string;
  endDate: string;
  /** `submitted`: a pending request, marked as requested on the calendar. */
  state: "approved" | "submitted";
  /** Which half of a half day is off ("morning" / "afternoon"; null for a full day or an old half). */
  half: "morning" | "afternoon" | null;
};

/**
 * The approved and pending leave touching the IST days `from` to `to` (the calendar, 6.4,
 * Kickoff 6 decision 13): a member's own (`memberId`), or everyone's for the Owner (`null`; RLS
 * returns own rows to anyone else, so an Admin never reads another person's request here: their
 * view of others comes from `member_availability()`). A pending cancellation of approved leave is
 * not a request for leave, so it is left out; the approved row it would cancel still shows.
 */
export async function listLeaveBetween(
  from: string,
  to: string,
  memberId: string | null,
): Promise<LeaveSpan[]> {
  const supabase = await createServerSupabase();
  let query = supabase
    .from("leave_requests")
    .select("id, member_id, type, start_date, end_date, state, requests_cancellation, half")
    .in("state", ["approved", "submitted"])
    .lte("start_date", to)
    .gte("end_date", from)
    .order("start_date", { ascending: true });
  if (memberId) query = query.eq("member_id", memberId);
  const { data, error } = await query;
  if (error) throw error;
  return data.flatMap((row) =>
    row.state === "submitted" && row.requests_cancellation
      ? []
      : [
          {
            id: row.id,
            memberId: row.member_id,
            type: row.type,
            startDate: row.start_date,
            endDate: row.end_date,
            state: row.state === "approved" ? ("approved" as const) : ("submitted" as const),
            half: row.half === "morning" || row.half === "afternoon" ? row.half : null,
          },
        ],
  );
}
