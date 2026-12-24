import "server-only";

import { cache } from "react";

import { createServerSupabase } from "@/core/db/server";

import {
  type MonthTotalsRow,
  type RevenueMonth,
  toMonthTotalsRows,
  toRevenueMonth,
} from "../domain/revenue";

/**
 * The Revenue page's month in one read (9.2; DATA-MODEL §7, WORKFLOWS §6): the retainer cycles
 * and one-time projects of one IST month, the advances received and returned in it, and the
 * months that hold anything. The function refuses anyone without `finance.view` (the Owner alone
 * holds it); the page starts this only after its own permission check, so an Admin's request
 * never sends it. `month` is the month's first day, or null for this IST month (the database's
 * `app.today_ist()` decides which). `cache()`d per request.
 */
export const readRevenueMonth = cache(async (month: string | null): Promise<RevenueMonth> => {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("revenue_month_read", month ? { month } : {});
  if (error) throw error;
  return toRevenueMonth(data);
});

/**
 * v3.6: the six months ending at `month` (its first day; null: this IST month), each added up as
 * the page adds up one month (`revenue_months_summary`, Owner only). Started only after the page's
 * own `finance.view` check, like the month's read. `cache()`d per request.
 */
export const readRevenueMonths = cache(async (month: string | null): Promise<MonthTotalsRow[]> => {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc(
    "revenue_months_summary",
    month ? { last_month: month } : {},
  );
  if (error) throw error;
  return toMonthTotalsRows(data);
});

/**
 * v4.16 (the calm Clients): one client's lines of this IST month, in the Revenue page's own shape,
 * for the Owner's hidden line on that client (`revenue_client_month_read`). Read only when the Owner
 * taps Show, after the `finance.view` check; the function refuses anyone else too.
 */
export async function readClientRevenueMonth(clientId: string): Promise<RevenueMonth> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("revenue_client_month_read", { client_id: clientId });
  if (error) throw error;
  return toRevenueMonth(data);
}
