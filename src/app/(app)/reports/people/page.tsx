import type { Metadata } from "next";
import { Suspense } from "react";

import { startEarly } from "@/core/lib/start-early";
import { requirePermission } from "@/core/permissions/server";
import { systemClock, todayIST } from "@/core/time";
import { PageHeader } from "@/core/ui/composites/page-header";
import {
  PeriodControls,
  clippedWords,
  type DelayFact,
  delayPatterns,
  DelayReport,
  DelayReportSkeleton,
  listDelays,
  listPeopleTasks,
  OWNER_CUSTOM_MAX_DAYS,
  parsePeopleSort,
  parsePeriod,
  peopleBlocks,
  PeopleBlockView,
  type PeopleSort,
  PeopleSortControl,
  type PersonLook,
  type PersonTasks,
  ReportHeading,
  sortQuery,
} from "@/modules/reports";
import type { TeamMember } from "@/modules/team";

import { readDirectory } from "../../tasks/reads";
import { PEOPLE_DESCRIPTION } from "../copy";
import { CustomRange } from "../custom-range";
import { PeopleSkeleton } from "./people-skeleton";

export const metadata: Metadata = { title: "Tasks by person" };

const BASE = "/reports/people";

/**
 * Tasks by person (v3.11; the locked design, page 6): one row per person from `report_people_v2`,
 * every task counted once, for its primary owner; Employees and Freelancers apart, each with its
 * subtotal (the employees' equals the landing's Tasks card). Name order by default; Sort (Name ·
 * Open · Overdue) is a view control. Then the delay patterns (kickoff 9 decision 14). The header,
 * the period switch and Sort paint at once; each section streams in behind a skeleton of its shape.
 */
export default async function PeopleReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [, params] = await Promise.all([requirePermission("reports.all"), searchParams]);
  const today = todayIST();
  const period = parsePeriod(params, today, OWNER_CUSTOM_MAX_DAYS, "month");
  const sort = parsePeopleSort(params);
  const facts = listPeopleTasks(period.from, period.to);
  const delays = listDelays(period.from, period.to);
  const directory = readDirectory();
  startEarly(facts, delays, directory);
  return (
    <>
      <PageHeader
        back={{ href: "/reports", label: "Reports" }}
        title="Tasks by person"
        description={PEOPLE_DESCRIPTION}
        help={PEOPLE_DESCRIPTION}
      />
      <PeriodControls period={period} today={today} base={BASE} query={sortQuery(sort)} />
      {period.kind === "custom" ? (
        <div className="mb-4">
          <CustomRange
            from={period.from}
            to={period.to}
            today={today}
            base={BASE}
            query={sortQuery(sort)}
            note={clippedWords(period, OWNER_CUSTOM_MAX_DAYS)}
          />
        </div>
      ) : null}
      <div className="flex min-w-0 flex-col gap-6" data-slot="people-report">
        {/* As drawn (advisor 3 Dec 2026): no wrapper heading; the page is "Tasks by person" and the
            blocks' own "Employees" and "Freelancers" are the section's headings. */}
        <section aria-label="Tasks by person" className="flex min-w-0 flex-col gap-2">
          <PeopleSortControl period={period} sort={sort} />
          <Suspense fallback={<PeopleSkeleton />}>
            <PeopleSection facts={facts} directory={directory} sort={sort} />
          </Suspense>
        </section>
        <section aria-labelledby="delays-title" className="flex min-w-0 flex-col gap-2">
          <ReportHeading id="delays-title">Late and overdue tasks</ReportHeading>
          <Suspense fallback={<DelayReportSkeleton />}>
            <DelaysSection delays={delays} directory={directory} />
          </Suspense>
        </section>
      </div>
    </>
  );
}

async function PeopleSection({
  facts,
  directory,
  sort,
}: {
  facts: Promise<PersonTasks[]>;
  directory: Promise<TeamMember[]>;
  sort: PeopleSort;
}) {
  const [rows, members] = await Promise.all([facts, directory]);
  const looks = new Map<string, PersonLook>(
    members.map((member) => [
      member.id,
      { jobTitle: member.jobTitle, avatarFileId: member.avatarFileId },
    ]),
  );
  if (rows.length === 0) {
    return (
      <p className="text-muted-foreground text-sm" data-slot="people-empty">
        Nobody had task work in this period.
      </p>
    );
  }
  // Employees always (their subtotal is the landing's Tasks card); freelancers when there are any.
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {peopleBlocks(rows, sort)
        .filter(
          (block) => block.engagement === "permanent" || block.rows.length + block.quiet.length > 0,
        )
        .map((block) => (
          <PeopleBlockView key={block.engagement} block={block} looks={looks} />
        ))}
    </div>
  );
}

async function DelaysSection({
  delays,
  directory,
}: {
  delays: Promise<DelayFact[]>;
  directory: Promise<TeamMember[]>;
}) {
  const [facts, members] = await Promise.all([delays, directory]);
  if (facts.length === 0) {
    return (
      <p className="text-muted-foreground text-sm" data-slot="delays-empty">
        No task due in this period ran late.
      </p>
    );
  }
  const people = new Map(members.map((member) => [member.id, member.fullName]));
  const nameOf = (id: string) => people.get(id) ?? "Someone";
  return (
    <DelayReport
      patterns={delayPatterns(facts, nameOf)}
      facts={facts}
      nameOf={nameOf}
      now={systemClock()}
    />
  );
}
