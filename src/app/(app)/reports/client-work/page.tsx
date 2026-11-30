import type { Metadata } from "next";
import { Suspense } from "react";

import { startEarly } from "@/core/lib/start-early";
import { requirePermission } from "@/core/permissions/server";
import { todayIST } from "@/core/time";
import { cn } from "@/core/lib/utils";
import { PageHeader } from "@/core/ui/composites/page-header";
import { ViewLink } from "@/core/ui/composites/view-link";
import {
  AdminWorkCard,
  AdminWorkSkeleton,
  byAdmin,
  type ClientAdminFacts,
  listClientWorkByAdmin,
  type Period,
  periodHref,
  PeriodControls,
  clippedWords,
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
  const view =
    (Array.isArray(params.view) ? params.view[0] : params.view) === "admin" ? "admin" : "client";
  const query = view === "admin" ? "view=admin" : undefined;
  const facts = view === "client" ? listClientWork(period.from, period.to) : null;
  const byAdminRows = view === "admin" ? listClientWorkByAdmin(period.from, period.to) : null;
  const directory = view === "admin" ? readDirectory() : null;
  startEarly(...[facts, byAdminRows, directory].filter((read) => read !== null));
  return (
    <>
      <PageHeader
        back={{ href: "/reports", label: "Reports" }}
        title="Client work"
        description={CLIENT_WORK_DESCRIPTION}
        help={CLIENT_WORK_DESCRIPTION}
      />
      <ViewSwitch view={view} period={period} />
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
      {byAdminRows && directory ? (
        <Suspense fallback={<AdminWorkSkeleton />}>
          <ByAdminSection rows={byAdminRows} directory={directory} />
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

const VIEWS = [
  { view: "client", label: "By client" },
  { view: "admin", label: "By Admin" },
] as const;

/** By client · By Admin: a view control (replace, never history, §14.2 d), the period kept. */
function ViewSwitch({ view, period }: { view: "client" | "admin"; period: Period }) {
  return (
    <nav
      aria-label="Group by"
      data-slot="client-work-view"
      className="bg-muted mb-3 grid grid-cols-2 gap-1 rounded-lg p-1 md:inline-grid md:w-64"
    >
      {VIEWS.map((item) => (
        <ViewLink
          key={item.view}
          href={periodHref(period, BASE, item.view === "admin" ? "view=admin" : undefined)}
          scroll={false}
          aria-current={view === item.view ? "page" : undefined}
          className={cn(
            "focus-visible:ring-ring flex min-h-11 items-center justify-center rounded-md px-2 text-center text-sm font-medium outline-none select-none focus-visible:ring-2",
            view === item.view
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground active:bg-background/60",
          )}
        >
          {item.label}
        </ViewLink>
      ))}
    </nav>
  );
}

/**
 * By Admin (owner 29 Nov 2026; at a glance, owner 30 Nov): one card per Admin with clients in
 * the period, "Unassigned" for clients with none, most overdue first. An Admin with no client in
 * the period is not shown.
 */
async function ByAdminSection({
  rows,
  directory,
}: {
  rows: Promise<ClientAdminFacts[]>;
  directory: Promise<TeamMember[]>;
}) {
  const [facts, members] = await Promise.all([rows, directory]);
  const names = new Map(members.map((member) => [member.id, member.fullName]));
  const groups = byAdmin(facts, (id) => names.get(id) ?? "An Admin");
  return (
    <div className="flex min-w-0 flex-col gap-3" data-slot="client-work-by-admin">
      {groups.length === 0 ? (
        <p className="text-muted-foreground text-sm" data-slot="client-work-empty">
          No client had deliverables in this period.
        </p>
      ) : (
        groups.map((group) => <AdminWorkCard key={group.adminId ?? "unassigned"} group={group} />)
      )}
    </div>
  );
}
