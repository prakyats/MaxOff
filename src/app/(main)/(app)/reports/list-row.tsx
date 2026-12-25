/**
 * The Owner's Reports landing's shared shapes, used by the page and its loading screen
 * (ARCHITECTURE §14.1: a skeleton traces its own screen), so the two cannot drift apart: the cards'
 * grid, the "More reports" heading and list, and each row's height and padding around its label and
 * description (descriptions wrap to two or three lines on a phone; the skeleton wraps the same
 * words).
 */

import { can, type MemberRole, type PermissionKey } from "@/core/permissions";

/** One row of the list; `permission` is asked on top of the list's own (the Owner's branch). */
type OwnerReport = {
  key: string;
  label: string;
  href: string;
  description: string;
  permission?: PermissionKey;
};

/**
 * "More reports" under the landing's cards (v3.7, owner-approved 3 Dec 2026): only what no card
 * opens. Revenue, Month, Tasks by person, Where work is stuck and Client work are each a card's own link now;
 * later reports are appended here.
 */
export const MORE_REPORTS: readonly OwnerReport[] = Object.freeze([
  {
    key: "end-of-day",
    label: "End of day",
    href: "/reports/end-of-day",
    // The locked design's words (3 Dec 2026).
    description: "Today live, every day before saved",
  },
  {
    key: "exports",
    label: "Exports",
    href: "/reports/exports",
    // The master export (advisor-approved plan, 3 Dec 2026; the locked design's appended row): Owner only.
    description: "Everything, for your AI assistant",
    permission: "reports.all",
  },
  {
    key: "speed",
    label: "App speed",
    href: "/reports/speed",
    // Approved with the page (owner 23 Dec 2026).
    description: "How fast screens open on the team’s phones and laptops",
    permission: "reports.all",
  },
]);

/** The landing's cards: one column on a phone (Work, Tasks, Team, Money), 2 × 2 on a laptop. */
export const LANDING_GRID_CLASS =
  "mb-6 grid min-w-0 grid-cols-1 items-stretch gap-4 lg:grid-cols-2";

/**
 * Whether a viewer's list shows a report: the page and its loading screen both ask, so a row
 * that needs its own permission (Revenue) is in neither for anyone without it.
 */
export function showsReport(role: MemberRole, report: OwnerReport): boolean {
  return report.permission === undefined || can(role, report.permission);
}

export const REPORTS_LIST_CLASS =
  "border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border";

export const REPORT_ROW_CLASS = "flex min-h-14 items-center gap-3 px-4 py-3";

/** The label's line over the description's own lines. */
export const REPORT_LINES_CLASS = "flex min-w-0 flex-1 flex-col gap-0.5";

/** "More reports": the heading over the list (the page's and the loading screen's). */
export function MoreReportsHeading() {
  return (
    <h2 id="more-reports-title" className="text-sm font-semibold">
      More reports
    </h2>
  );
}
