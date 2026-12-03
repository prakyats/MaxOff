import { ArrowRightIcon } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { startEarly } from "@/core/lib/start-early";
import { cn } from "@/core/lib/utils";
import { can } from "@/core/permissions";
import { requirePermission } from "@/core/permissions/server";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { PageHeader } from "@/core/ui/composites/page-header";
import { formatIST, istDayStart, todayIST } from "@/core/time";
import {
  type BoardClient,
  daysLeftIn,
  getLandingWork,
  getTasksMonth,
  listClientBoard,
  monthOf as periodMonthOf,
  parsePeriod,
  periodShare,
  previousPeriod,
  sumBoard,
  TasksCard,
  TasksCardSkeleton,
  WorkCard,
  WorkCardSkeleton,
} from "@/modules/reports";
import {
  getMonthSummary,
  monthOf,
  type MonthSummary,
  TeamCard,
  TeamCardSkeleton,
} from "@/modules/attendance";
import { ExpensesToPayRow, listApprovedUnpaid } from "@/modules/expenses";
import { MoneyCard } from "@/modules/revenue";

import { AdminReport } from "./admin-report";
import { REPORTS_DESCRIPTION } from "./copy";
import {
  LANDING_GRID_CLASS,
  MORE_REPORTS,
  MoreReportsHeading,
  REPORT_LINES_CLASS,
  REPORT_ROW_CLASS,
  REPORTS_LIST_CLASS,
  showsReport,
} from "./list-row";

export const metadata: Metadata = { title: "Reports" };

/**
 * Owner reports (task 9.3) and the Admin's scoped operational reports share this route. The
 * Owner's Reports is the **landing** (v3.7 "Reports landing, final", owner-approved 3 Dec 2026;
 * the owner's principle: "make the best use of all the data we have, so the owner can hold people
 * accountable and see where work is pending and where it is stuck, tasks or client work, for the
 * overall improvement of the workflow"): four cards, each a glance that opens one page and names
 * it (Work → Client work, Tasks → People, Team → Month, Money → Revenue), then "More reports".
 * Nothing repeats. Since 6.3 an Admin reads their **work report** (`reports.scoped`, `AdminReport`).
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
  // The landing's reads (six, the page's limit): every one after the permission check, not with
  // the session read (`startEarly`): the role picks this branch and is not in the JWT, so an early
  // start would add them (one of them money) to every Admin's request (ARCHITECTURE §19). Each card
  // streams behind its own skeleton; Money reads nothing until its Show.
  const today = todayIST();
  const period = periodMonthOf(today);
  const before = previousPeriod(period);
  const board = listClientBoard(period.from, period.to, before.from, before.to);
  const work = getLandingWork();
  const tasks = getTasksMonth(period.from);
  const summaries = getMonthSummary(monthOf(today), undefined, { hours: true });
  // Expenses to pay: money, so only with `expenses.decide` (the Owner), through modules/expenses.
  const claims = can(viewer.role, "expenses.decide") ? listApprovedUnpaid() : Promise.resolve(null);
  startEarly(board, work, tasks, summaries, claims);
  const monthName = formatIST(istDayStart(period.from), "MMMM");
  const lastMonthName = formatIST(istDayStart(before.from), "MMMM");
  return (
    <>
      <PageHeader title="Reports" description={REPORTS_DESCRIPTION} help={REPORTS_DESCRIPTION} />
      <div data-slot="reports-landing" className={LANDING_GRID_CLASS}>
        <Suspense
          fallback={
            // The page's own wait for the Work card (loading-screens holds its board read here).
            <div data-slot="reports-brief-pending" className="grid min-w-0">
              <WorkCardSkeleton month={monthName} daysLeft={daysLeftIn(period, today)} />
            </div>
          }
        >
          <WorkSection
            board={board}
            work={work}
            month={monthName}
            share={periodShare(period, today)}
            daysLeft={daysLeftIn(period, today)}
          />
        </Suspense>
        <Suspense
          fallback={
            <div data-slot="landing-tasks-pending" className="grid min-w-0">
              <TasksCardSkeleton />
            </div>
          }
        >
          <TasksSection tasks={tasks} lastMonthName={lastMonthName} />
        </Suspense>
        <Suspense
          fallback={
            <div data-slot="landing-team-pending" className="grid min-w-0">
              <TeamCardSkeleton />
            </div>
          }
        >
          <TeamSection summaries={summaries} claims={claims} monthFirst={period.from} />
        </Suspense>
        {can(viewer.role, "finance.view") ? <MoneyCard month={monthName} /> : null}
      </div>
      <section aria-labelledby="more-reports-title" className="flex min-w-0 flex-col gap-2">
        <MoreReportsHeading />
        <ul data-slot="reports-list" className={REPORTS_LIST_CLASS}>
          {MORE_REPORTS.filter((report) => showsReport(viewer.role, report)).map((report) => (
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
                  <span className="text-muted-foreground text-sm">{report.description}</span>
                </span>
                <ArrowRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
              </DrillLink>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

/** The Work card, streamed: the board and the landing's work counts together. */
async function WorkSection({
  board,
  work,
  month,
  share,
  daysLeft,
}: {
  board: Promise<BoardClient[]>;
  work: Promise<{ total: number; red: number; unplanned: number }>;
  month: string;
  share: number;
  daysLeft: number | null;
}) {
  const [clients, counts] = await Promise.all([board, work]);
  return (
    <WorkCard
      totals={sumBoard(clients)}
      stuck={counts.total}
      unplanned={counts.unplanned}
      month={month}
      share={share}
      daysLeft={daysLeft}
    />
  );
}

/** The Tasks card, streamed from its one read. */
async function TasksSection({
  tasks,
  lastMonthName,
}: {
  tasks: ReturnType<typeof getTasksMonth>;
  lastMonthName: string;
}) {
  return <TasksCard month={await tasks} lastMonthName={lastMonthName} />;
}

/**
 * The Team card, streamed: the month's people with their counts, and (the Owner's) the claims to
 * pay for its footer row, drawn by modules/expenses.
 */
async function TeamSection({
  summaries,
  claims,
  monthFirst,
}: {
  summaries: Promise<MonthSummary[]>;
  claims: Promise<{ amount: number; expenseDate: string }[] | null>;
  monthFirst: string;
}) {
  const [people, unpaid] = await Promise.all([summaries, claims]);
  return (
    <TeamCard
      summaries={people}
      footer={unpaid === null ? null : <ExpensesToPayRow claims={unpaid} monthFirst={monthFirst} />}
    />
  );
}
