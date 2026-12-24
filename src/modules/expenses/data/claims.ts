import "server-only";

import { cache } from "react";

import { createServerSupabase } from "@/core/db/server";
import { displayName } from "@/core/lib/display-name";

import {
  type ClaimSetup,
  type ClaimState,
  type ExpenseClaim,
  isClaimState,
} from "../domain/claims";

/**
 * Expense claims (CLAUDE.md rule 3; DATA-MODEL §7a `expense_claims`). The one place in `src/`
 * that names the table (lint, ADR-0007 amendment). Reads go through RLS: the claimant's own rows,
 * everyone's for `expenses.decide` (the Owner); an Admin reads nobody else's. Every write is a
 * transition function.
 */

const CLAIM_COLUMNS =
  "id, member_id, expense_date, amount, note, receipt_file_id, state, decision_reason, paid_on, created_at, category:list_items!category_id(name)";

type ClaimRow = {
  id: string;
  member_id: string;
  expense_date: string;
  amount: number | string;
  note: string;
  receipt_file_id: string | null;
  state: string;
  decision_reason: string | null;
  paid_on: string | null;
  created_at: string;
  category: { name: string } | { name: string }[] | null;
};

function toState(value: string): ClaimState {
  if (isClaimState(value)) return value;
  throw new Error(`Unknown claim state: ${value}`);
}

function toClaim(row: ClaimRow): ExpenseClaim {
  const category = Array.isArray(row.category) ? (row.category[0] ?? null) : row.category;
  return {
    id: row.id,
    memberId: row.member_id,
    expenseDate: row.expense_date,
    amount: Number(row.amount),
    categoryName: category?.name ?? "Other",
    note: row.note,
    receiptFileId: row.receipt_file_id,
    state: toState(row.state),
    decisionReason: row.decision_reason,
    paidOn: row.paid_on,
    createdAt: row.created_at,
  };
}

/** A member's own list holds the newest hundred: months of claims. */
const OWN_LIMIT = 100;

/**
 * One member's claims (their Expenses tab), the newest expense first: the newest hundred. Only somebody with
 * more is asked for a second time, for the ones behind them that still wait or are still to be paid, so the
 * sum under "To be paid" can't miss an old claim (23 Dec 2026). Nothing else goes past the hundred.
 */
export async function listOwnClaims(memberId: string): Promise<ExpenseClaim[]> {
  const supabase = await createServerSupabase();
  const newest = () =>
    supabase
      .from("expense_claims")
      .select(CLAIM_COLUMNS)
      .eq("member_id", memberId)
      .order("expense_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(OWN_LIMIT);
  const first = await newest();
  if (first.error) throw first.error;
  const claims = (first.data as unknown as ClaimRow[]).map(toClaim);
  if (claims.length < OWN_LIMIT) return claims;
  const unpaid = await newest().in("state", ["submitted", "approved"]);
  if (unpaid.error) throw unpaid.error;
  const listed = new Set(claims.map((claim) => claim.id));
  const behind = (unpaid.data as unknown as ClaimRow[])
    .map(toClaim)
    .filter((claim) => !listed.has(claim.id));
  return [...claims, ...behind];
}

/** At most this many waiting claims are listed; nobody decides more in one sitting. */
const PENDING_LIMIT = 200;

/** Every claim waiting for the Owner, oldest first, with the person's name. */
export async function listPendingClaims(): Promise<
  (ExpenseClaim & { memberName: string; memberAvatarFileId: string | null })[]
> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("expense_claims")
    .select(`${CLAIM_COLUMNS}, member:members!member_id(full_name, avatar_file_id)`)
    .eq("state", "submitted")
    .order("created_at", { ascending: true })
    .limit(PENDING_LIMIT);
  if (error) throw error;
  return (
    data as unknown as (ClaimRow & {
      member: { full_name: string; avatar_file_id: string | null } | null;
    })[]
  ).map((row) => ({
    ...toClaim(row),
    memberName: displayName(row.member?.full_name),
    memberAvatarFileId: row.member?.avatar_file_id ?? null,
  }));
}

/** How many claims wait for the Owner: part of the Approvals badge. */
export async function countPendingClaims(): Promise<number> {
  const supabase = await createServerSupabase();
  const { count, error } = await supabase
    .from("expense_claims")
    .select("id", { count: "exact", head: true })
    .eq("state", "submitted");
  if (error) throw error;
  return count ?? 0;
}

/** One member's claims dated in a month (the Owner's view of their month), oldest first. */
export async function listMemberMonthClaims(
  memberId: string,
  range: { first: string; last: string },
): Promise<ExpenseClaim[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("expense_claims")
    .select(CLAIM_COLUMNS)
    .eq("member_id", memberId)
    .gte("expense_date", range.first)
    .lte("expense_date", range.last)
    .order("expense_date", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data as unknown as ClaimRow[]).map(toClaim);
}

/**
 * v3.12 (owner, 8 Dec): one member's approved, unpaid claims, whatever month they are dated in, so
 * the person's month shows and pays every claim still owed (a September claim is not lost on the
 * December page). Oldest first. The Owner's only (`expenses.decide`; the table's policy decides).
 */
export async function listMemberUnpaidClaims(memberId: string): Promise<ExpenseClaim[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("expense_claims")
    .select(CLAIM_COLUMNS)
    .eq("member_id", memberId)
    .eq("state", "approved")
    .order("expense_date", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data as unknown as ClaimRow[]).map(toClaim);
}

/**
 * The approved, unpaid claims dated in a month, per member (the team month report's expense
 * column). Read under RLS: only `expenses.decide` sees anyone else's.
 */
export async function listApprovedInMonth(range: {
  first: string;
  last: string;
}): Promise<{ memberId: string; amount: number }[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("expense_claims")
    .select("member_id, amount")
    .eq("state", "approved")
    .gte("expense_date", range.first)
    .lte("expense_date", range.last);
  if (error) throw error;
  return data.map((row) => ({ memberId: row.member_id, amount: Number(row.amount) }));
}

/**
 * v3.7 the Reports landing's expenses row (owner-approved 3 Dec 2026): every claim approved and not
 * yet paid, whatever month it is dated in (one read, no date bound), with its date so the row can
 * say how many are from earlier months. The Owner's (`expenses.decide`; the table's policy decides).
 * The master export lists them by person (`memberId`).
 */
export async function listApprovedUnpaid(): Promise<
  { memberId: string; amount: number; expenseDate: string }[]
> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("expense_claims")
    .select("member_id, amount, expense_date")
    .eq("state", "approved");
  if (error) throw error;
  return data.map((row) => ({
    memberId: row.member_id,
    amount: Number(row.amount),
    expenseDate: row.expense_date,
  }));
}

/**
 * v3.12 Month's "Expenses to pay" card: every approved claim not yet paid, whatever month it is
 * dated in, with what the confirm sheet lists (date, category, amount). Read under RLS: only
 * `expenses.decide` (the Owner) sees anyone else's; an Admin is never sent this (the page asks
 * for it only with `expenses.decide`). The Month rows' "To pay" is this list's part dated in the
 * month shown, so the page makes no second expenses read.
 */
export async function listApprovedUnpaidClaims(): Promise<
  (ExpenseClaim & { memberName: string })[]
> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("expense_claims")
    .select(`${CLAIM_COLUMNS}, member:members!member_id(full_name)`)
    .eq("state", "approved")
    .order("expense_date", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data as unknown as (ClaimRow & { member: { full_name: string } | null })[]).map(
    (row) => ({ ...toClaim(row), memberName: displayName(row.member?.full_name) }),
  );
}

/**
 * The claim form's setup: the active categories in the Owner's order, and the receipt amount.
 * Once per request (`cache()`): My Day and Today start it beside reads they already wait for
 * (never in the first wave), and its promise goes to End day's claim form.
 */
export const getClaimSetup = cache(async (): Promise<ClaimSetup> => {
  const supabase = await createServerSupabase();
  const [categories, settings] = await Promise.all([
    supabase
      .from("list_items")
      .select("id, name")
      .eq("list_key", "expense_category")
      .is("archived_at", null)
      .order("position", { ascending: true }),
    supabase.from("org_settings").select("expense_receipt_above").limit(1).maybeSingle(),
  ]);
  if (categories.error) throw categories.error;
  if (settings.error) throw settings.error;
  return {
    categories: categories.data,
    receiptAbove: Number(settings.data?.expense_receipt_above ?? 500),
  };
});

/** The receipt amount alone (Settings → Expenses). */
export async function getReceiptAbove(): Promise<number> {
  return (await getClaimSetup()).receiptAbove;
}

export async function updateReceiptAbove(amount: number): Promise<void> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("org_settings")
    .update({ expense_receipt_above: amount })
    .not("org_id", "is", null)
    .select("org_id");
  if (error) throw error;
  // RLS answers an update it refuses with no rows, not an error.
  if (data.length === 0) throw new Error("The receipt amount was not saved.");
}

/** v3.13 the pay day (Settings → Expenses): the day of the month the Owner reimburses claims. */
export async function getPayDay(): Promise<number> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("org_settings")
    .select("expense_pay_day")
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data?.expense_pay_day ?? 1;
}

export async function updatePayDay(day: number): Promise<void> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("org_settings")
    .update({ expense_pay_day: day })
    .not("org_id", "is", null)
    .select("org_id");
  if (error) throw error;
  // RLS answers an update it refuses with no rows, not an error.
  if (data.length === 0) throw new Error("The pay day was not saved.");
}

export async function rpcSubmitClaim(input: {
  expenseDate: string;
  amount: number;
  categoryId: string;
  note: string;
  receiptFileId: string | null;
  /** v7.0 unit 2: a repeat with the same key returns the first claim (`_once`). */
  requestKey?: string | undefined;
}): Promise<string> {
  const supabase = await createServerSupabase();
  const args = {
    expense_date: input.expenseDate,
    amount: input.amount,
    category_id: input.categoryId,
    note: input.note,
    ...(input.receiptFileId ? { receipt_file_id: input.receiptFileId } : {}),
  };
  const { data, error } = input.requestKey
    ? await supabase.rpc("expense_claim_submit_once", { request_key: input.requestKey, ...args })
    : await supabase.rpc("expense_claim_submit", args);
  if (error) throw error;
  return data;
}

export async function rpcWithdrawClaim(claimId: string): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("expense_claim_withdraw", { claim_id: claimId });
  if (error) throw error;
}

export async function rpcDecideClaim(input: {
  claimId: string;
  decision: "approve" | "reject";
  reason: string | null;
}): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("expense_claim_decide", {
    claim_id: input.claimId,
    decision: input.decision,
    ...(input.reason ? { reason: input.reason } : {}),
  });
  if (error) throw error;
}

export async function rpcMarkPaid(claimId: string, paidOn: string | null): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("expense_claim_mark_paid", {
    claim_id: claimId,
    ...(paidOn ? { paid_on: paidOn } : {}),
  });
  if (error) throw error;
}
