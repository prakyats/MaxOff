/**
 * modules/revenue: the public API (ARCHITECTURE §3.1: `app → modules (index.ts only) → core`).
 * Business money (DATA-MODEL §7, WORKFLOWS §6, ADR-0007): **Owner only**. The money tables, views
 * and functions are named nowhere else in `src/` (lint: `MONEY_NAMES` in `eslint.config.mjs`
 * lists each table, view and function; only `core/db`'s generated types are exempt), and nothing read here is ever in an
 * Admin's or a Crew member's payload, a notification's text, search or Realtime (invariant 2).
 * A page starts a read from here only after it knows the viewer holds `finance.view`.
 *
 * Client components are not exported here: a route imports them one file at a time from
 * `components/` (ADR-0011 amendment, task 2.8), because a barrel is not tree-shaken per route.
 * `BillingRow` is a server component (its panel and the section's sheets are client code loaded on
 * the first tap), and so are the Revenue page's `RevenueReport` and
 * `RevenueSkeleton` (its month and category controls are `ViewLink`s), and the Owner's Today
 * line `TodayRevenueLine` (v2.5 review: it reads nothing; its tap is client code loaded after the
 * page, which asks `GET /api/revenue/month-totals` → `readTodayRevenue`). `ClientRevenueLine`, the
 * Owner's line on one client (v4.16), is the same: `GET /api/revenue/client-month` →
 * `readClientRevenue`.
 */
export { BillingRow } from "./components/billing-row";
export { readProjectBilling } from "./data/billing";
export type { BillingRecurrence, ProjectBilling } from "./domain/billing";
export { RevenueReport } from "./components/revenue-report";
export { RevenueSkeleton } from "./components/revenue-skeleton";
export { readRevenueMonth, readRevenueMonths } from "./data/revenue";
export { RevenueMonths, RevenueMonthsSkeleton } from "./components/revenue-months";
export { parseCategory, parseMonth } from "./domain/revenue";
export { MoneyCard, MoneyCardSkeleton } from "./components/money-card";
export { MoneyCloseRow, MoneyCloseRowSkeleton } from "./components/money-close-row";
// The month close (v3.5 U3): the one read and its shape, for the close screen (U4) and a closed month
// on the Revenue page (U5). The close and the correction are this module's actions, reached only
// through the close screen's own client components (U4). `MonthCloseScreen` and
// `MonthCloseSkeleton` are server components; `readMonthSnapshots` is the Revenue page's light read
// for its month header's "Close month" / "Closed 3 Oct · v1" and a closed month's figures (U5);
// `readClosedMonths` is the project page's, for the money sheets' "September is closed." line (U5).
// `readSavedReport` is a closed month's Month, Tasks by person or Client work as it was saved
// (22 Dec 2026), for those three pages: never an amount.
export { MonthCloseScreen } from "./components/month-close-screen";
export { MonthCloseSkeleton } from "./components/month-close-skeleton";
export {
  readClosedMonths,
  readMonthClose,
  readMonthCloseStates,
  readMonthCloseLine,
  readMonthSnapshots,
  readSavedReport,
} from "./data/month-close";
export {
  closeHref,
  parseCloseMonth,
  revenueMonthHref,
  savedReportLine,
} from "./domain/month-close-view";
// The reminder (v3.5 U6): the Reports line's words; `readMonthCloseLine` above is its read.
export { monthClosedLine, monthReminderAction, monthReminderLine } from "./domain/month-reminder";
export type { MonthCloseLine, MonthReminder } from "./domain/month-reminder";
export { CORRECTION_NOTE_MAX_LENGTH, CORRECTION_NOTE_MIN_LENGTH } from "./domain/month-close";
export type {
  ChangedSinceClose,
  LineChange,
  MonthCloseRead,
  SavedReport,
  SnapshotData,
  SnapshotVersion,
  TotalChange,
  WaitingList,
} from "./domain/month-close";
export { TodayRevenueLine } from "./components/today-revenue-line";
export { TodayRevenueLineSkeleton } from "./components/today-revenue-parts";
export { ClientRevenueLine } from "./components/client-revenue-line";
export {
  readBillingHistoryPage,
  readClientRevenue,
  readTodayRevenue,
  type BillingHistoryPage,
} from "./actions/background";
