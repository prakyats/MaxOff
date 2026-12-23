import type { Metadata } from "next";
import { Suspense } from "react";

import { checkThenRead, startEarly } from "@/core/lib/start-early";
import { requirePermission } from "@/core/permissions/server";
import { istDayStart, todayIST, toISTDate } from "@/core/time";
import { PageHeader } from "@/core/ui/composites/page-header";
import {
  AdminCard,
  AdminJumpList,
  type AdminFacts,
  AdminWorkSkeleton,
  boardByAdmin,
  clockWords,
  daysLeftIn,
  listAdminFacts,
  type Period,
  periodPhrase,
  periodShare,
  previousPeriod,
  previousWords,
  periodClockCaption,
  comparedPeriod,
  comparedWords,
  workingShare,
  byNeed,
  ByClientRows,
  type ClientRow,
  listClientRows,
  sumBoard,
  TeamStrip,
  TeamStripSkeleton,
  type BoardClient,
  listClientBoard,
  PeriodControls,
  clippedWords,
  CLIENT_WORK_CONTROLS,
  clientWorkQuery,
  clientWorkView,
  ClientWorkViewSwitch,
  OWNER_CUSTOM_MAX_DAYS,
  parsePeriod,
  savedClientWork,
} from "@/modules/reports";

import { ScrollToHashCard } from "@/modules/reports/components/scroll-to-hash-card";
import { readSavedReport } from "@/modules/revenue";
import { getSettings, listHolidays } from "@/modules/settings";
import type { TeamMember } from "@/modules/team";

import { readDirectory } from "../../tasks/reads";
import { FROM_TODAY } from "../../today/back";
import { ClosedMonthLink, savedOr } from "../closed-month";
import { CLIENT_WORK_CLOSED_DESCRIPTION, CLIENT_WORK_DESCRIPTION } from "../copy";
import { CustomRange } from "../custom-range";
import { ClientWorkSkeleton } from "./client-work-skeleton";

export const metadata: Metadata = { title: "Client work" };

const BASE = "/reports/client-work";

/**
 * The Owner's client-work report (v3.0, 9.3; PRODUCT §4.13 "client work completion · project
 * progress"), By client as locked on 3 Dec 2026 (v3.9): the four tiles, then one row per client,
 * most in need first, from one read (`report_client_board_v3`), streamed behind its skeleton. By
 * Admin is v3.4's. Counts only: money stays Owner-only in `modules/revenue` (invariant 2), never in
 * this page's reads.
 *
 * **A closed month stays as it was closed** (owner 22 Dec 2026): both views are the clients it saved,
 * and the line with its name says so. A week and a custom range are always live.
 */
export default async function ClientWorkReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const today = todayIST();
  const period = parsePeriod(params, today, OWNER_CUSTOM_MAX_DAYS, "month");
  // Owner, 10 Dec 2026: while the period runs, the tiles compare with the same working day of the
  // month before and the By Admin clock counts working days, so the business calendar (weekly off
  // and holidays: two small reads) is read beside the permission check, never after it.
  const running = today >= period.from && today <= period.to;
  const [me, [calendar, closed]] = await checkThenRead(
    requirePermission("reports.all"),
    Promise.all([
      running
        ? Promise.all([getSettings(), listHolidays()]).then(([settings, holidays]) => ({
            weeklyOffDays: settings.weeklyOffDays,
            holidays: holidays.map((holiday) => holiday.date),
          }))
        : null,
      period.kind === "month" && period.to < today
        ? readSavedReport(period.from, "client_work")
        : null,
    ]),
  );
  const saved = closed && closed.report !== null ? savedClientWork(closed.report) : null;
  // By client (the default) or By Admin (owner 29 Nov 2026): a view control, the period kept.
  const view = clientWorkView(params.view);
  const query = clientWorkQuery(view);
  const compared = calendar
    ? comparedPeriod(period, today, calendar)
    : { before: previousPeriod(period), workingDay: null };
  const before = compared.before;
  const share = calendar ? workingShare(period, today, calendar) : null;
  const comparedLine = comparedWords(period, today, compared.workingDay);
  // By client (v3.9): one read, report_client_board_v3 (the rows, their stuck and nothing planned).
  const facts =
    view === "client"
      ? savedOr(saved?.rows, () => listClientRows(period.from, period.to, before.from, before.to))
      : null;
  const board =
    view === "admin"
      ? savedOr(saved?.board, () => listClientBoard(period.from, period.to, before.from, before.to))
      : null;
  const directory = view === "admin" ? readDirectory() : null;
  // The cards' facts row (owner 1 Dec 2026): its own read, side by side with the board's.
  const adminFacts =
    view === "admin" ? savedOr(saved?.facts, () => listAdminFacts(period.from, period.to)) : null;
  startEarly(...[facts, board, directory, adminFacts].filter((read) => read !== null));
  const strip = <TeamStripSkeleton prior={previousWords(period, today)} />;
  const description = saved ? CLIENT_WORK_CLOSED_DESCRIPTION : CLIENT_WORK_DESCRIPTION;
  return (
    <>
      <PageHeader
        back={{ href: "/reports", label: "Reports", from: FROM_TODAY }}
        title="Client work"
        description={description}
        help={description}
      />
      <div className={CLIENT_WORK_CONTROLS}>
        <ClientWorkViewSwitch view={view} period={period} base={BASE} />
        <PeriodControls
          period={period}
          today={today}
          base={BASE}
          query={query}
          line={closed ? <ClosedMonthLink month={period.from} saved={closed} /> : null}
        />
      </div>
      {period.kind === "custom" ? (
        <div className="mb-4">
          <CustomRange
            from={period.from}
            to={period.to}
            today={today}
            base={BASE}
            query={query}
            note={clippedWords(period, OWNER_CUSTOM_MAX_DAYS)}
          />
        </div>
      ) : null}
      {facts ? (
        <Suspense fallback={<ClientWorkSkeleton strip={strip} />}>
          <ClientWorkSection
            facts={facts}
            ownerId={me.id}
            prior={previousWords(period, today)}
            compared={comparedLine}
          />
        </Suspense>
      ) : null}
      {board && directory && adminFacts ? (
        <Suspense fallback={<AdminWorkSkeleton strip={strip} />}>
          <ByAdminSection
            rows={board}
            directory={directory}
            adminNames={saved?.adminNames}
            adminFacts={adminFacts}
            ownerId={me.id}
            period={period}
            today={today}
            share={share}
            compared={comparedLine}
          />
        </Suspense>
      ) : null}
    </>
  );
}

/**
 * By client (v3.9, locked 3 Dec 2026): the four tiles By Admin already has (the totals: the sum of
 * the rows below, so the two views agree and the landing's ring is their sum), then one row per
 * client, most in need first. The ring stays on the landing: this page holds the split.
 */
async function ClientWorkSection({
  facts,
  ownerId,
  prior,
  compared,
}: {
  facts: Promise<ClientRow[]>;
  ownerId: string;
  /** The period before, named ("Nov"): the tiles' words. */
  prior: string;
  /** The line under the tiles ("Compared with the same point in November (working day 16)."). */
  compared: string;
}) {
  const rows = await facts;
  const runnerOf = (row: ClientRow) =>
    row.adminId === null || row.adminId === ownerId
      ? "Your client"
      : row.adminName
        ? `Admin ${row.adminName}`
        : "An Admin";
  return (
    <div className="flex min-w-0 flex-col gap-4" data-slot="client-work-report">
      <TeamStrip totals={sumBoard(rows)} prior={prior} compared={compared} />
      <ByClientRows rows={byNeed(rows)} runnerOf={runnerOf} />
    </div>
  );
}

/**
 * By Admin (owner 29 Nov 2026; the card approved 1 Dec): the team strip, then one card per Admin
 * with clients in the period in name order, and one "Yours" card for the Owner's own (no Admin, or
 * run by him; v3.0.1) last. An Admin with no client in the period is not shown.
 */
async function ByAdminSection({
  rows,
  directory,
  adminNames,
  adminFacts,
  ownerId,
  period,
  today,
  share,
  compared,
}: {
  rows: Promise<BoardClient[]>;
  directory: Promise<TeamMember[]>;
  /** A closed month's Admins by the names they had then; without them, today's directory. */
  adminNames?: ReadonlyMap<string, string> | undefined;
  adminFacts: Promise<AdminFacts[]>;
  /** The Owner (the viewer: `reports.all`): a client he runs joins "Yours". */
  ownerId: string;
  period: Period;
  today: string;
  /** Working days gone (0–100) while the period runs; null once it has ended. */
  share: number | null;
  compared: string;
}) {
  const [clients, members, factRows] = await Promise.all([rows, directory, adminFacts]);
  const people = new Map(members.map((member) => [member.id, member]));
  const nameOf = (id: string) => adminNames?.get(id) ?? people.get(id)?.fullName ?? "An Admin";
  const groups = boardByAdmin(clients, nameOf, ownerId);
  const factsOf = new Map(factRows.map((row) => [row.adminId, row]));
  const prior = previousWords(period, today);
  const daysAgo = (at: string) =>
    Math.round((istDayStart(today).getTime() - istDayStart(toISTDate(at)).getTime()) / 86_400_000);
  return (
    <div className="flex min-w-0 flex-col gap-3" data-slot="client-work-by-admin">
      {groups.length === 0 ? (
        <p className="text-muted-foreground text-sm" data-slot="client-work-empty">
          No client had deliverables in this period.
        </p>
      ) : (
        <>
          <TeamStrip totals={sumBoard(clients)} prior={prior} compared={compared} />
          {/* v3.10: Where work is stuck's "Lata 3" lands on that Admin's card. */}
          <ScrollToHashCard />
          <AdminJumpList groups={groups} />
          {/* Two Admin cards per row on a laptop (locked drawing, owner 8 Dec 2026), one below. */}
          <div
            className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2"
            data-slot="admin-cards"
          >
            {groups.map((group) => {
              const member = people.get(group.adminId ?? ownerId);
              const facts = factsOf.get(group.adminId) ?? null;
              return (
                <AdminCard
                  key={group.adminId ?? "yours"}
                  group={group}
                  person={
                    member
                      ? { id: member.id, name: member.fullName, avatarFileId: member.avatarFileId }
                      : null
                  }
                  facts={facts}
                  share={share ?? periodShare(period, today)}
                  daysLeft={daysLeftIn(period, today)}
                  clockWords={clockWords(period, today)}
                  clockCaption={periodClockCaption(share, group.totals)}
                  periodWords={periodPhrase(period, today)}
                  prior={prior}
                  toldDays={facts?.toldAt ? daysAgo(facts.toldAt) : null}
                  today={today}
                />
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
