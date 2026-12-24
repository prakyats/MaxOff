import "server-only";

import { assertPermission } from "@/core/permissions/server";

import * as repo from "../data/billing";
import { readClientRevenueMonth, readRevenueMonth } from "../data/revenue";
import type { HistoryEntry } from "../domain/history";
import { type MonthTotals, monthTotalsOf } from "../domain/today";
import { clientMonthSchema, historySchema } from "../domain/schemas";

/** A page of the Billing history: its lines, and how many rows the read answered. */
export type BillingHistoryPage = { rows: number; entries: HistoryEntry[] };

/**
 * A page of a project's **Billing history** (v2.5, kickoff 9 Q7): `GET /api/revenue/billing-history`,
 * a **background call** (ARCHITECTURE §4.4: the section's history reads as it opens and on "Show
 * older", never through a server action that could hold a navigation). zod →
 * `assertPermission("finance.view")` (the Owner alone) → the repository, whose function refuses
 * anyone else too. The newest `limit` rows (20, then 20 more, at most 200), worded.
 */
export async function readBillingHistoryPage(input: unknown): Promise<BillingHistoryPage> {
  const query = historySchema.parse(input);
  await assertPermission("finance.view");
  return repo.readBillingHistory(query);
}

/**
 * This IST month's totals for the Owner's Today line (v2.5 review: the figures load on tap):
 * `GET /api/revenue/month-totals`, sent by the line's tap, never with the page.
 * `assertPermission("finance.view")` (the Owner alone) → the Revenue page's own read of this month
 * (whose function refuses anyone else too) → the page's own totals (one truth: the line's On hold is
 * the page's).
 */
export async function readTodayRevenue(): Promise<MonthTotals> {
  await assertPermission("finance.view");
  return monthTotalsOf(await readRevenueMonth(null));
}

/**
 * One client's month for the Owner's hidden line on that client (v4.16, the calm Clients):
 * `GET /api/revenue/client-month?client=…`, sent by Show, never with the page. zod →
 * `assertPermission("finance.view")` (the Owner alone) → that client's lines of this month, added up
 * by the Revenue page's own totals (one truth: the line says what the page says for the client).
 */
export async function readClientRevenue(input: unknown): Promise<MonthTotals> {
  const { client } = clientMonthSchema.parse(input);
  await assertPermission("finance.view");
  return monthTotalsOf(await readClientRevenueMonth(client));
}
