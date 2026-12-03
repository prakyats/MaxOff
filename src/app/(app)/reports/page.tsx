import { ArrowRightIcon } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { startEarly } from "@/core/lib/start-early";
import { cn } from "@/core/lib/utils";
import { captureException } from "@/core/observability/capture";
import { can } from "@/core/permissions";
import { requirePermission } from "@/core/permissions/server";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { PageHeader } from "@/core/ui/composites/page-header";

import {
  type BoardClient,
  clientWorkKey,
  daysLeftIn,
  listClientBoard,
  getWorkStuckCount,
  monthKey,
  monthOf as periodMonthOf,
  parsePeriod,
  periodShare,
  previousPeriod,
  ReportRowKey,
  ReportRowKeySkeleton,
  ReportsBrief,
  ReportsBriefSkeleton,
  stuckKey,
  sumBoard,
} from "@/modules/reports";
import { formatIST, istDayStart, todayIST } from "@/core/time";
import { getMonthSummary, monthLabel, monthOf, monthRange } from "@/modules/attendance";
import { TodayRevenueLine } from "@/modules/revenue";
import { formatRupees } from "@/core/lib/rupees";
import { listApprovedInMonth } from "@/modules/expenses";
import { type MonthCloseLine as CloseLineRead, readMonthCloseLine } from "@/modules/revenue";
import type { MonthSummary } from "@/modules/attendance";

import { AdminReport } from "./admin-report";
import { REPORTS_DESCRIPTION } from "./copy";
import { monthStrip } from "./month-strip";
import { MonthCloseLine, MonthCloseLineSkeleton } from "./month-close-line";
import { MonthStripSkeleton, MonthStripView } from "./month-strip-view";
import {
  OWNER_REPORTS,
  REPORT_LINES_CLASS,
  REPORT_ROW_CLASS,
  REPORTS_LIST_CLASS,
  showsReport,
} from "./list-row";

export const metadata: Metadata = { title: "Reports" };

/**
 * Owner reports (task 9.3) and the Admin's scoped operational reports share this route. Since
 * 3b.4 the Owner's first real report is here: **Month** (the team's month summary,
 * `attendance.view_all`), a row that drills into it, in the shape of the Settings list. Since 6.3
 * an Admin reads their **work report** (`reports.scoped`, `AdminReport`).
 */
export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [viewer, params] = await Promise.all([
    requirePermission(["reports.all", "reports.scoped"]),
    searchParams,
  ]);
  if (!can(viewer.role, "attendance.view_all")) {
    return <AdminReport viewer={viewer} period={parsePeriod(params, todayIST())} />;
  }
  // Major change 7 (PP-reports-1): this month at a glance, from the Month report's own reads
  // (month_summary(), and with expenses.decide the approved claims not yet paid; never money
  // anywhere else, invariant 2). Started here and streamed into the strip (v1.8 speed fix 1): the
  // header and the list don't wait for them. They start after the permission check, not with the
  // session read (`startEarly`): the role picks this branch and is not in the JWT, so an early
  // start would add two reads (one of them money) to every Admin's request (ARCHITECTURE §19).
  const month = monthOf(todayIST());
  const summaries = getMonthSummary(month);
  const approved = can(viewer.role, "expenses.decide")
    ? listApprovedInMonth(monthRange(month))
    : Promise.resolve(null);
  // v3.4 the brief (Reports at a glance): this month's deliverables for every client (the By Admin
  // board's own read, summed) and how many are stuck over 3 days (`report_work_stuck_count`, the
  // stuck half of Where work is stuck's read without its stage durations: A/B 3 Dec). Both
  // after the permission check, both counts only, streamed behind the brief's skeleton.
  const today = todayIST();
  const period = periodMonthOf(today);
  const before = previousPeriod(period);
  const board = listClientBoard(period.from, period.to, before.from, before.to);
  const stuck = getWorkStuckCount();
  // v3.5 U6: "September isn't closed yet" (WORKFLOWS §7.3), only with `finance.view` (the Owner):
  // one light read of months (never money), started here beside the others and streamed into the
  // Revenue row's footer, so the page waits for nothing; an Admin's branch above never sends it.
  const reminder = can(viewer.role, "finance.view") ? readMonthCloseLine() : Promise.resolve(null);
  startEarly(summaries, approved, board, stuck, reminder);
  const monthName = formatIST(istDayStart(period.from), "MMMM");
  return (
    <>
      <PageHeader title="Reports" description={REPORTS_DESCRIPTION} help={REPORTS_DESCRIPTION} />
      <div className="mb-4">
        <Suspense
          fallback={
            // The page's own wait for the brief (loading-screens holds its board read here).
            <div data-slot="reports-brief-pending">
              <ReportsBriefSkeleton month={monthName} daysLeft={daysLeftIn(period, today)} />
            </div>
          }
        >
          <BriefSection
            board={board}
            stuck={stuck}
            month={monthName}
            share={periodShare(period, today)}
            daysLeft={daysLeftIn(period, today)}
          />
        </Suspense>
      </div>
      <Suspense fallback={<MonthStripSkeleton />}>
        <MonthStripSection summaries={summaries} approved={approved} month={monthLabel(month)} />
      </Suspense>
      <ul data-slot="reports-list" className={REPORTS_LIST_CLASS}>
        {OWNER_REPORTS.filter((report) => showsReport(viewer.role, report)).map((report) =>
          report.glance === "revenue" ? (
            // v3.4: the masked Today line (v2.5), its own Show and Open Revenue; no money read.
            // v3.5: the month close reminder is this item's footer, where the locked landing
            // (v3.7) puts it in the Money card that replaces this row.
            <li key={report.key} data-slot="reports-money">
              <TodayRevenueLine today={today} variant="row" />
              <Suspense fallback={<MonthCloseLineSkeleton />}>
                <MonthCloseSection reminder={reminder} />
              </Suspense>
            </li>
          ) : (
            <li key={report.key}>
              <DrillLink
                href={report.href}
                data-slot="report-link"
                className={cn(
                  REPORT_ROW_CLASS,
                  "active:bg-muted/60 focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset",
                )}
              >
                <span className={REPORT_LINES_CLASS}>
                  <span className="text-sm font-medium">{report.label}</span>
                  {report.glance ? (
                    <Suspense fallback={<ReportRowKeySkeleton />}>
                      <RowKeySection
                        glance={report.glance}
                        board={board}
                        stuck={stuck}
                        summaries={summaries}
                      />
                    </Suspense>
                  ) : null}
                  <span className="text-muted-foreground text-sm">{report.description}</span>
                </span>
                <ArrowRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
              </DrillLink>
            </li>
          ),
        )}
      </ul>
    </>
  );
}

/** The brief (v3.4), streamed: its two reads together, then the ring, the bar and the stuck row. */
async function BriefSection({
  board,
  stuck,
  month,
  share,
  daysLeft,
}: {
  board: Promise<BoardClient[]>;
  stuck: Promise<{ total: number; red: number }>;
  month: string;
  share: number;
  daysLeft: number | null;
}) {
  const [clients, waiting] = await Promise.all([board, stuck]);
  return (
    <ReportsBrief
      totals={sumBoard(clients)}
      stuck={waiting.total}
      month={month}
      share={share}
      daysLeft={daysLeft}
    />
  );
}

/**
 * The strip, streamed: it awaits the page's reads inside the page's `<Suspense>`, whose fallback
 * is the strip's own skeleton (the one `loading.tsx` draws), so nothing moves when it arrives.
 * `approved` is null unless the viewer decides expenses (the Owner): no money otherwise.
 */
async function MonthStripSection({
  summaries,
  approved,
  month,
}: {
  summaries: Promise<MonthSummary[]>;
  approved: Promise<{ memberId: string; amount: number }[] | null>;
  month: string;
}) {
  const [people, claims] = await Promise.all([summaries, approved]);
  // Paise as integers, so the total adds up exactly (as the Month report).
  const paise = (claims ?? []).reduce((sum, claim) => sum + Math.round(claim.amount * 100), 0);
  const strip = monthStrip(
    people,
    claims === null ? null : { paise, count: claims.length, words: formatRupees(paise / 100) },
  );
  return <MonthStripView strip={strip} month={month} />;
}

/**
 * A report row's key number and mini bar (v3.4), streamed from the reads the page already makes:
 * the board (Client work), the stuck list (Where work is stuck), the month summary (Month).
 */
async function RowKeySection({
  glance,
  board,
  stuck,
  summaries,
}: {
  glance: "month" | "stuck" | "client-work";
  board: Promise<BoardClient[]>;
  stuck: Promise<{ total: number; red: number }>;
  summaries: Promise<MonthSummary[]>;
}) {
  const rowKey =
    glance === "client-work"
      ? clientWorkKey(sumBoard(await board))
      : glance === "stuck"
        ? stuckKey(await stuck)
        : monthKey(await summaries);
  return <ReportRowKey rowKey={rowKey} />;
}

/**
 * The month close line (v3.5 U6), streamed into its fixed box: due, the oldest month not closed;
 * otherwise, or when its read fails, the quiet line (a reminder never takes the page down; the
 * Revenue page's month header still links to the close screen).
 */
async function MonthCloseSection({ reminder }: { reminder: Promise<CloseLineRead | null> }) {
  const due = await reminder.catch((error: unknown) => {
    captureException(error);
    return null;
  });
  return <MonthCloseLine line={due} today={todayIST()} />;
}
