import type { Metadata } from "next";
import { Suspense } from "react";

import { startEarly } from "@/core/lib/start-early";
import { requirePermission } from "@/core/permissions/server";
import { systemClock, todayIST } from "@/core/time";
import { PageHeader } from "@/core/ui/composites/page-header";
import {
  PeriodControls,
  clippedWords,
  CARD_GRID_CLASS,
  type DelayFact,
  delayPatterns,
  DelayReport,
  DelayReportSkeleton,
  ENGAGEMENT_LABELS,
  ENGAGEMENTS,
  listDelays,
  listPeopleFacts,
  OWNER_CUSTOM_MAX_DAYS,
  parsePeriod,
  PersonCard,
  type PersonFacts,
  peopleRows,
  ReportHeading,
} from "@/modules/reports";
import type { TeamMember } from "@/modules/team";

import { readDirectory } from "../../tasks/reads";
import { PEOPLE_DESCRIPTION } from "../copy";
import { CustomRange } from "../custom-range";
import { PeopleSkeleton } from "./people-skeleton";

export const metadata: Metadata = { title: "Tasks by person" };

const BASE = "/reports/people";

/**
 * The Owner's people report (v3.0, 9.3; PRODUCT §4.13 "raw employee metrics"; kickoff 9 decision
 * 13): per person, freelancers in their own block, sorted by name, nothing ranked, scored or
 * coloured. The task facts come from `report_people()`; in the **Month** view each employee's card
 * also carries their attendance lines and working-hours counts (decision 13, the refresh's Q5),
 * from the Month report's own summary. Then the delay patterns (decision 14): the tasks due in the
 * period that ran late, by person, type and client label, each with its late reason. The header and
 * the period switch paint at once; each section streams in behind a skeleton of its own shape.
 */
export default async function PeopleReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [, params] = await Promise.all([requirePermission("reports.all"), searchParams]);
  const today = todayIST();
  const period = parsePeriod(params, today, OWNER_CUSTOM_MAX_DAYS, "month");
  const facts = listPeopleFacts(period.from, period.to);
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
      <div className="flex min-w-0 flex-col gap-6" data-slot="people-report">
        {/* As drawn (advisor 3 Dec 2026): no wrapper heading; the page is "Tasks by person" and the
            blocks' own "Employees" and "Freelancers" are the section's headings. */}
        <section aria-label="Tasks by person" className="flex min-w-0 flex-col gap-2">
          <Suspense fallback={<PeopleSkeleton />}>
            <PeopleSection facts={facts} directory={directory} />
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

function names(rows: readonly { fullName: string }[]): string {
  const all = rows.map((row) => row.fullName);
  if (all.length <= 1) return all[0] ?? "";
  return `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`;
}

async function PeopleSection({
  facts,
  directory,
}: {
  facts: Promise<PersonFacts[]>;
  directory: Promise<TeamMember[]>;
}) {
  const [rows, members] = await Promise.all([facts, directory]);
  const { rows: active, quiet } = peopleRows(
    rows,
    members.map((member) => ({
      id: member.id,
      fullName: member.fullName,
      engagement: member.engagement,
    })),
  );
  // Nobody at all (no active member, no facts): the quiet line alone. Otherwise every block shows,
  // its cards and its quiet line, so the employees' label is always where the skeleton drew it.
  const nobody = ENGAGEMENTS.every(
    (engagement) => active[engagement].length === 0 && quiet[engagement].length === 0,
  );
  if (nobody) {
    return (
      <p className="text-muted-foreground text-sm" data-slot="people-empty">
        Nobody had task work in this period.
      </p>
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {ENGAGEMENTS.map((engagement) =>
        active[engagement].length === 0 && quiet[engagement].length === 0 ? null : (
          <div
            key={engagement}
            className="flex min-w-0 flex-col gap-2"
            data-slot="people-block"
            data-engagement={engagement}
          >
            <ReportHeading id={`people-${engagement}`}>
              {ENGAGEMENT_LABELS[engagement]}
            </ReportHeading>
            {active[engagement].length > 0 ? (
              <div className={CARD_GRID_CLASS}>
                {active[engagement].map((row) => (
                  <PersonCard key={row.memberId} row={row} />
                ))}
              </div>
            ) : null}
            {quiet[engagement].length > 0 ? (
              <p className="text-muted-foreground text-sm" data-slot="people-quiet">
                No tasks in this period: {names(quiet[engagement])}.
              </p>
            ) : null}
          </div>
        ),
      )}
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
