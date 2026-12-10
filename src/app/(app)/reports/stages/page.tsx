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
  listWorkWaiting,
  OpenByStage,
  WaitingByAge,
  WAITING_GRID_CLASS,
  type WaitingStage,
  NoTicksCards,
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

import type { TeamMember } from "@/modules/team";

import { readDirectory } from "../../tasks/reads";
import { STAGES_DESCRIPTION, STAGES_TITLE } from "../copy";
import { CustomRange } from "../custom-range";
import { StagesSkeleton } from "./stages-skeleton";

export const metadata: Metadata = { title: STAGES_TITLE };

const BASE = "/reports/stages";

/**
 * Where work is stuck (v3.3, owner 1–2 Dec 2026; replaces Stage durations, same address): Stuck
 * now (open deliverables whose next stage has waited more than 3 days; with none, one quiet line
 * in the same card), the period's Slowest steps (done 3+ times, a day or more) with the rest folded into two
 * lines, and one row per project with its slowest stage, which unfolds into the project's full stage
 * list (the old per-project card's rows). v3.10 (locked 3 Dec 2026): Stuck now names who to ask,
 * and Waiting by age and Open work by stage show every open deliverable now. Three reads
 * (`report_work_stuck()`, `report_work_waiting()`, the directory for the Admins' names), side by side, streamed behind one skeleton. The
 * Owner's (`reports.all`).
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
  // v3.10: Waiting by age and Open work by stage, one read beside it (`report_work_waiting`).
  const waiting = listWorkWaiting();
  // v3.10 (advisor, 7 Dec 2026): every active Admin, so Stuck now names those with none too.
  const directory = readDirectory();
  startEarly(facts, waiting, directory);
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
        <StuckSection
          facts={facts}
          waiting={waiting}
          directory={directory}
          label={periodLabel(period, today)}
          viewerId={member.id}
        />
      </Suspense>
    </>
  );
}

async function StuckSection({
  facts,
  waiting,
  directory,
  label,
  viewerId,
}: {
  facts: Promise<{ stuck: StuckItem[]; stages: StageFact[] }>;
  waiting: Promise<WaitingStage[]>;
  directory: Promise<TeamMember[]>;
  label: string;
  viewerId: string;
}) {
  const [{ stuck, stages }, open, members] = await Promise.all([facts, waiting, directory]);
  const admins = members
    .filter((member) => member.role === "admin" && member.status === "active")
    .map((member) => ({ id: member.id, name: member.fullName }));
  const { overall, projects } = stageReport(stages);
  const steps = splitSteps(overall);
  const rows = projectRows(projects);
  return (
    <div className="flex min-w-0 flex-col gap-4" data-slot="stages-report">
      <StuckNow items={sortStuck(stuck)} viewerId={viewerId} admins={admins} />
      <div className={WAITING_GRID_CLASS}>
        <WaitingByAge stages={open} />
        <OpenByStage stages={open} />
      </div>
      {overall.length === 0 ? (
        <NoTicksCards periodLabel={label} />
      ) : (
        <>
          <SlowestSteps periodLabel={label} {...steps} />
          <ProjectStages periodLabel={label} rows={rows} />
        </>
      )}
    </div>
  );
}
