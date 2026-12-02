import type { Metadata } from "next";
import { Suspense } from "react";

import { startEarly } from "@/core/lib/start-early";
import { requirePermission } from "@/core/permissions/server";
import { todayIST } from "@/core/time";
import { PageHeader } from "@/core/ui/composites/page-header";
import {
  PeriodControls,
  clippedWords,
  listWorkStuck,
  OWNER_CUSTOM_MAX_DAYS,
  parsePeriod,
  periodLabel,
  projectRows,
  ProjectStages,
  SlowestSteps,
  sortStuck,
  splitSteps,
  type StageFact,
  stageReport,
  type StuckItem,
  StuckNow,
} from "@/modules/reports";

import { STAGES_DESCRIPTION, STAGES_TITLE } from "../copy";
import { CustomRange } from "../custom-range";
import { StagesSkeleton } from "./stages-skeleton";

export const metadata: Metadata = { title: STAGES_TITLE };

const BASE = "/reports/stages";

/**
 * Where work is stuck (v3.3, owner 1–2 Dec 2026; replaces Stage durations, same address): Stuck
 * now (open deliverables whose next stage has waited more than 3 days, shown only when there are
 * any), the period's Slowest steps (done 3+ times, a day or more) with the rest folded into two
 * lines, and one row per project with its slowest stage, which unfolds into the project's full stage
 * list (the old per-project card's rows). One read
 * (`report_work_stuck()`), streamed behind its skeleton. The Owner's (`reports.all`).
 */
export default async function StagesReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [member, params] = await Promise.all([requirePermission("reports.all"), searchParams]);
  const today = todayIST();
  const period = parsePeriod(params, today, OWNER_CUSTOM_MAX_DAYS, "month");
  const facts = listWorkStuck(period.from, period.to);
  startEarly(facts);
  return (
    <>
      <PageHeader
        back={{ href: "/reports", label: "Reports" }}
        title={STAGES_TITLE}
        description={STAGES_DESCRIPTION}
        help={STAGES_DESCRIPTION}
      />
      <PeriodControls period={period} today={today} base={BASE} />
      {period.kind === "custom" ? (
        <div className="mb-4">
          <CustomRange
            from={period.from}
            to={period.to}
            today={today}
            base={BASE}
            note={clippedWords(period, OWNER_CUSTOM_MAX_DAYS)}
          />
        </div>
      ) : null}
      <Suspense fallback={<StagesSkeleton />}>
        <StuckSection facts={facts} label={periodLabel(period, today)} viewerId={member.id} />
      </Suspense>
    </>
  );
}

async function StuckSection({
  facts,
  label,
  viewerId,
}: {
  facts: Promise<{ stuck: StuckItem[]; stages: StageFact[] }>;
  label: string;
  viewerId: string;
}) {
  const { stuck, stages } = await facts;
  const { overall, projects } = stageReport(stages);
  const steps = splitSteps(overall);
  const rows = projectRows(projects);
  return (
    <div className="flex min-w-0 flex-col gap-4" data-slot="stages-report">
      {stuck.length > 0 ? <StuckNow items={sortStuck(stuck)} viewerId={viewerId} /> : null}
      {overall.length === 0 ? (
        <p className="text-muted-foreground text-sm" data-slot="stages-empty">
          No deliverable stage was ticked in this period.
        </p>
      ) : (
        <>
          <SlowestSteps periodLabel={label} {...steps} />
          <ProjectStages periodLabel={label} rows={rows} />
        </>
      )}
    </div>
  );
}
