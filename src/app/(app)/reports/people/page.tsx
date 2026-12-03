import type { Metadata } from "next";
import { Suspense } from "react";

import { startEarly } from "@/core/lib/start-early";
import { requirePermission } from "@/core/permissions/server";
import { systemClock, todayIST } from "@/core/time";
import { PageHeader } from "@/core/ui/composites/page-header";
import {
  getMonthSummary,
  monthHoursCounts,
  type MonthSummary,
  monthOf,
} from "@/modules/attendance";
import {
  PeriodControls,
  clippedWords,
  AttendanceFacts,
  CARD_GRID_CLASS,
  type DelayFact,
  delayPatterns,
  DelayReport,
  DelayReportSkeleton,
  ENGAGEMENT_LABELS,
  ENGAGEMENTS,
  listDelays,
  listPeopleDays,
  listPeopleFacts,
  PeopleStrips,
  PeopleStripsSkeleton,
  showsStrip,
  STRIP_MAX_DAYS,
  stripsOf,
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
import { attendanceLines } from "./attendance-lines";
import { PeopleSkeleton } from "./people-skeleton";

export const metadata: Metadata = { title: "People" };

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
  const month =
    period.kind === "month"
      ? getMonthSummary(monthOf(period.from), undefined, { hours: true })
      : Promise.resolve(null);
  // v3.6: the day strips, their own read (Week, Month, and Custom up to 31 days).
  const strips = showsStrip(period) ? listPeopleDays(period.from, period.to) : null;
  startEarly(facts, delays, directory, month, ...(strips ? [strips] : []));
  return (
    <>
      <PageHeader
        back={{ href: "/reports", label: "Reports" }}
        title="People"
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
        <section aria-labelledby="people-title" className="flex min-w-0 flex-col gap-2">
          <ReportHeading id="people-title">Tasks by person</ReportHeading>
          <Suspense fallback={<PeopleSkeleton period={period} />}>
            <PeopleSection facts={facts} directory={directory} month={month} />
          </Suspense>
        </section>
        {/* v3.6: the day strips under the tasks: their height depends on how many people there
            are, so a section above would move when they arrive (advisor, 3 Dec). */}
        <section aria-labelledby="days-title" className="flex min-w-0 flex-col gap-2">
          <ReportHeading id="days-title">Days</ReportHeading>
          {strips ? (
            <Suspense
              fallback={
                // Its own marker: the route's loading screen draws the same skeleton (v3.6 trace).
                <div data-slot="people-strips-pending">
                  <PeopleStripsSkeleton />
                </div>
              }
            >
              <StripsSection strips={strips} directory={directory} facts={facts} />
            </Suspense>
          ) : (
            <p className="text-muted-foreground text-sm" data-slot="people-strips-note">
              The days show for a period of up to {STRIP_MAX_DAYS} days.
            </p>
          )}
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

/** The day strips (v3.6): the person's name from the directory, their tasks from the facts read. */
async function StripsSection({
  strips,
  directory,
  facts,
}: {
  strips: Promise<{ memberId: string; date: string; status: string }[]>;
  directory: Promise<TeamMember[]>;
  facts: Promise<PersonFacts[]>;
}) {
  const [rows, members, taskFacts] = await Promise.all([strips, directory, facts]);
  if (rows.length === 0) {
    return (
      <p className="text-muted-foreground text-sm" data-slot="people-strips-empty">
        Nobody marked attendance in this period.
      </p>
    );
  }
  return (
    <PeopleStrips
      strips={stripsOf(rows)}
      names={new Map(members.map((member) => [member.id, member.fullName]))}
      tasks={new Map(taskFacts.map((row) => [row.memberId, row]))}
    />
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
  month,
}: {
  facts: Promise<PersonFacts[]>;
  directory: Promise<TeamMember[]>;
  month: Promise<MonthSummary[] | null>;
}) {
  const [rows, members, summaries] = await Promise.all([facts, directory, month]);
  const { rows: active, quiet } = peopleRows(
    rows,
    members.map((member) => ({
      id: member.id,
      fullName: member.fullName,
      engagement: member.engagement,
    })),
  );
  const summaryOf = new Map((summaries ?? []).map((summary) => [summary.memberId, summary]));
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
            <h3 className="text-muted-foreground text-xs font-medium">
              {ENGAGEMENT_LABELS[engagement]}
            </h3>
            {active[engagement].length > 0 ? (
              <div className={CARD_GRID_CLASS}>
                {active[engagement].map((row) => {
                  const summary = summaryOf.get(row.memberId);
                  return (
                    <PersonCard
                      key={row.memberId}
                      row={row}
                      attendance={
                        summary ? (
                          <AttendanceFacts lines={attendanceLines(summary, monthHoursCounts)} />
                        ) : undefined
                      }
                    />
                  );
                })}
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
