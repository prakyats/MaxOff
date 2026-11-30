import type { Metadata } from "next";
import { Suspense } from "react";

import { startEarly } from "@/core/lib/start-early";
import { requirePermission } from "@/core/permissions/server";
import { todayIST } from "@/core/time";
import { PageHeader } from "@/core/ui/composites/page-header";
import {
  AdminWorkSkeleton,
  CompareBars,
  listClientPace,
  type Pace,
  PacedAdminCard,
  pacedByAdmin,
  periodShare,
  previousPeriod,
  previousWords,
  sumPaced,
  TeamStrip,
  withPace,
  type ClientAdminFacts,
  listClientWorkByAdmin,
  PeriodControls,
  clippedWords,
  clientWorkQuery,
  clientWorkView,
  ClientWorkViewSwitch,
  CARD_GRID_CLASS,
  ClientWorkCard,
  type ClientWorkFacts,
  clientTotals,
  listClientWork,
  OWNER_CUSTOM_MAX_DAYS,
  parsePeriod,
  ReportHeading,
} from "@/modules/reports";

import type { TeamMember } from "@/modules/team";

import { readDirectory } from "../../tasks/reads";
import { CLIENT_WORK_DESCRIPTION } from "../copy";
import { CustomRange } from "../custom-range";
import { ClientWorkSkeleton } from "./client-work-skeleton";

export const metadata: Metadata = { title: "Client work" };

const BASE = "/reports/client-work";

/**
 * The Owner's client-work report (v3.0, 9.3; PRODUCT §4.13 "client work completion · project
 * progress"): every client's deliverables for the period, the totals first. Counts only, one read
 * (`report_client_work()`), streamed behind its skeleton.
 *
 * **The money seam (v2.1, invariant 2):** each client card takes a `revenue` node. When v2.1's
 * money tables are on `main`, this page fills it, for `finance.view` only, from `modules/revenue`
 * in its own `<Suspense>` (never in this page's first wave, never in an Admin's payload, and never
 * through `modules/reports`, which holds no money). Until then the slot stays empty.
 */
export default async function ClientWorkReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [, params] = await Promise.all([requirePermission("reports.all"), searchParams]);
  const today = todayIST();
  const period = parsePeriod(params, today, OWNER_CUSTOM_MAX_DAYS, "month");
  // By client (the default) or By Admin (owner 29 Nov 2026): a view control, the period kept.
  const view = clientWorkView(params.view);
  const query = clientWorkQuery(view);
  const facts = view === "client" ? listClientWork(period.from, period.to) : null;
  const byAdminRows = view === "admin" ? listClientWorkByAdmin(period.from, period.to) : null;
  const before = previousPeriod(period);
  const pace =
    view === "admin" ? listClientPace(period.from, period.to, before.from, before.to) : null;
  const directory = view === "admin" ? readDirectory() : null;
  startEarly(...[facts, byAdminRows, pace, directory].filter((read) => read !== null));
  return (
    <>
      <PageHeader
        back={{ href: "/reports", label: "Reports" }}
        title="Client work"
        description={CLIENT_WORK_DESCRIPTION}
        help={CLIENT_WORK_DESCRIPTION}
      />
      <ClientWorkViewSwitch view={view} period={period} base={BASE} />
      <PeriodControls period={period} today={today} base={BASE} query={query} />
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
        <Suspense fallback={<ClientWorkSkeleton />}>
          <ClientWorkSection facts={facts} />
        </Suspense>
      ) : null}
      {byAdminRows && pace && directory ? (
        <Suspense fallback={<AdminWorkSkeleton />}>
          <ByAdminSection
            rows={byAdminRows}
            pace={pace}
            directory={directory}
            share={periodShare(period, today)}
            versus={previousWords(period, today)}
          />
        </Suspense>
      ) : null}
    </>
  );
}

async function ClientWorkSection({ facts }: { facts: Promise<ClientWorkFacts[]> }) {
  const rows = await facts;
  return (
    <div className="flex min-w-0 flex-col gap-6" data-slot="client-work-report">
      <section aria-labelledby="client-work-total-title" className="flex min-w-0 flex-col gap-2">
        <ReportHeading id="client-work-total-title">Totals</ReportHeading>
        <div className={CARD_GRID_CLASS}>
          <ClientWorkCard row={clientTotals(rows)} />
        </div>
      </section>
      <section aria-labelledby="client-work-list-title" className="flex min-w-0 flex-col gap-2">
        <ReportHeading id="client-work-list-title">By client</ReportHeading>
        {rows.length === 0 ? (
          <p className="text-muted-foreground text-sm" data-slot="client-work-empty">
            No client had deliverables in this period.
          </p>
        ) : (
          <div className={CARD_GRID_CLASS}>
            {rows.map((row) => (
              <ClientWorkCard key={row.clientId} row={row} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/**
 * By Admin (owner 29 Nov 2026; at a glance, owner 30 Nov): one card per Admin with clients in
 * the period, "Unassigned" for clients with none, most overdue first. An Admin with no client in
 * the period is not shown.
 */
async function ByAdminSection({
  rows,
  pace,
  directory,
  share,
  versus,
}: {
  rows: Promise<ClientAdminFacts[]>;
  pace: Promise<Map<string, Pace>>;
  directory: Promise<TeamMember[]>;
  share: number;
  versus: string;
}) {
  const [facts, paces, members] = await Promise.all([rows, pace, directory]);
  const names = new Map(members.map((member) => [member.id, member.fullName]));
  const clients = withPace(facts, paces);
  const groups = pacedByAdmin(clients, (id) => names.get(id) ?? "An Admin");
  return (
    <div className="flex min-w-0 flex-col gap-3" data-slot="client-work-by-admin">
      {groups.length === 0 ? (
        <p className="text-muted-foreground text-sm" data-slot="client-work-empty">
          No client had deliverables in this period.
        </p>
      ) : (
        <>
          <TeamStrip totals={sumPaced(clients)} versus={versus} />
          <CompareBars groups={groups} />
          {groups.map((group) => (
            <PacedAdminCard
              key={group.adminId ?? "unassigned"}
              group={group}
              share={share}
              versus={versus}
            />
          ))}
        </>
      )}
    </div>
  );
}
