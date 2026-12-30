import "server-only";

import { cache } from "react";

import { withDeadlockRetry } from "@/core/db/retry";
import { createServerSupabase } from "@/core/db/server";

import type { CompBalance, CompCredit, CompDate } from "../domain/credits";

/**
 * Comp leave credits (CLAUDE.md rule 3; DATA-MODEL §3 `comp_leave_credits`). Reads go through
 * RLS (own rows, or everyone's for `attendance.view_all`) and the `comp_leave_balance()` read;
 * every write is a transition function.
 */

type BalanceRow = {
  available_days: number | string;
  use_by: string | null;
  /** The free days of each last day, the first to end first (v5.1.0). */
  parts?: unknown;
};

function balanceOf(row: BalanceRow | null | undefined): CompBalance {
  const parts = (row?.parts ?? []) as { days: number | string; use_by: string }[];
  return {
    availableDays: Number(row?.available_days ?? 0),
    useBy: row?.use_by ?? null,
    // With one last day the sum says it all.
    ...(parts.length > 1
      ? { parts: parts.map((part) => ({ days: Number(part.days), useBy: part.use_by })) }
      : {}),
  };
}

/**
 * The free days and the use-by date, for the caller or (the Owner) for a member. Once per request
 * and member (`cache()`, v2.0 X3): /leave's layout and its page both ask, and each asking sent its
 * own read in the same first wave.
 */
export const getCompBalance = cache(async (memberId?: string): Promise<CompBalance> => {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc(
    "comp_leave_balance",
    memberId ? { member_id: memberId } : {},
  );
  if (error) throw error;
  return balanceOf(data[0]);
});

/**
 * The caller's own dates for comp leave (`comp_leave_dates()`, 3b review): working days from
 * today to the latest use-by date, each with the free days valid on it.
 */
export async function listCompDates(): Promise<CompDate[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("comp_leave_dates");
  if (error) throw error;
  return data.map((row) => ({ date: row.work_date, availableDays: Number(row.available_days) }));
}

/**
 * The caller's own comp leave in one read (v2.0 X3, `own_comp_leave()`; ARCHITECTURE §19): the
 * balance exactly as `getCompBalance(own id)` reads it and the dates as `listCompDates` does, once
 * per request (/leave's layout and page share it). A refused balance throws the code
 * `comp_leave_balance` refused with, as that read did; refused dates are undefined, as the layout
 * took a failed `listCompDates`. A failed fold (an error other than a refusal) falls back to those
 * two reads.
 */
export const readOwnCompLeave = cache(
  async (): Promise<{ balance: CompBalance; dates: CompDate[] | undefined }> => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("own_comp_leave");
    if (error) {
      // An unexpected failure of one part (X6 review batch 4) must not take the balance with it:
      // the two reads the fold replaced, each as it was (failed dates are undefined, as before).
      const [balance, dates] = await Promise.all([
        getCompBalance(),
        listCompDates().catch(() => undefined),
      ]);
      return { balance, dates };
    }
    const own = data as {
      balance: BalanceRow | null;
      balance_refused: string | null;
      dates: { work_date: string; available_days: number | string }[] | null;
      dates_refused: string | null;
    };
    if (own.balance_refused) throw new Error(own.balance_refused);
    return {
      balance: balanceOf(own.balance),
      dates: own.dates?.map((row) => ({
        date: row.work_date,
        availableDays: Number(row.available_days),
      })),
    };
  },
);

const CREDIT_COLUMNS =
  "id, days, used_days, reserved_days, granted_on, expires_on, note, note_id, revoked_at, revoke_reason";

/** One member's credits, newest grant first: the history under the balance. */
export async function listCredits(memberId: string): Promise<CompCredit[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("comp_leave_credits")
    .select(CREDIT_COLUMNS)
    .eq("member_id", memberId)
    .order("granted_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(60);
  if (error) throw error;
  return data.map((row) => ({
    id: row.id,
    days: Number(row.days),
    usedDays: Number(row.used_days),
    reservedDays: Number(row.reserved_days),
    grantedOn: row.granted_on,
    expiresOn: row.expires_on,
    note: row.note,
    noteId: row.note_id,
    revokedAt: row.revoked_at,
    revokeReason: row.revoke_reason,
  }));
}

/** A standalone grant; the same `requestKey` returns the first grant's credit (3b review). */
export async function rpcGrant(grant: {
  memberId: string;
  days: number;
  note: string | null;
  useBy?: string | undefined;
  requestKey: string;
}): Promise<string> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("comp_leave_grant", {
    member_id: grant.memberId,
    days: grant.days,
    request_key: grant.requestKey,
    ...(grant.useBy ? { use_by: grant.useBy } : {}),
    ...(grant.note ? { note: grant.note } : {}),
  });
  if (error) throw error;
  return data;
}

export async function rpcRevoke(creditId: string, reason: string): Promise<void> {
  const supabase = await createServerSupabase();
  await withDeadlockRetry(async () => {
    const { error } = await supabase.rpc("comp_leave_revoke", { credit_id: creditId, reason });
    if (error) throw error;
  });
}
