import type { Metadata } from "next";
import { Suspense } from "react";

import { startEarly } from "@/core/lib/start-early";
import { ROLE_LABELS } from "@/core/lib/role-labels";
import { requirePermission } from "@/core/permissions/server";
import { systemClock, todayIST } from "@/core/time";
import { PageHeader } from "@/core/ui/composites/page-header";
import {
  PeriodControls,
  clippedWords,
  type DelayFact,
  LateTasks,
  LateTasksSkeleton,
  listDelays,
  listPeopleTasks,
  OWNER_CUSTOM_MAX_DAYS,
  parsePeopleSort,
  parsePeriod,
  type Period,
  peopleBlocks,
  PeopleBlockView,
  type PeopleSort,
  PeopleSortControl,
  type PersonLook,
  type PersonTasks,
  sortQuery,
  lateForRows,
} from "@/modules/reports";
import { ScrollToHashCard } from "@/modules/reports/components/scroll-to-hash-card";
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
          <Suspense fallback={<PeopleSkeleton />}>
            <PeopleSection facts={facts} directory={directory} sort={sort} period={period} />
          </Suspense>
        </section>
        <section aria-labelledby="delays-title" className="flex min-w-0 flex-col gap-2">
          <Suspense fallback={<LateTasksSkeleton />}>
            <DelaysSection delays={delays} facts={facts} />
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
  period,
}: {
  facts: Promise<PersonTasks[]>;
  directory: Promise<TeamMember[]>;
  sort: PeopleSort;
  period: Period;
}) {
  const [rows, members] = await Promise.all([facts, directory]);
  const looks = new Map<string, PersonLook>(
    members.map((member) => [
      member.id,
      {
        roleLine: member.engagement === "freelance" ? "Freelancer" : ROLE_LABELS[member.role],
        avatarFileId: member.avatarFileId,
      },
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
      {/* v3.12: Month's "‹Name›'s tasks" lands on that person's row (#person-‹id›), no history. */}
      <ScrollToHashCard prefix="person-" />
      {peopleBlocks(rows, sort)
        .filter((block) => block.engagement === "permanent" || block.rows.length > 0)
        .map((block) => (
          <PeopleBlockView
            key={block.engagement}
            block={block}
            looks={looks}
            aside={<PeopleSortControl period={period} sort={sort} />}
          />
        ))}
    </div>
  );
}

async function DelaysSection({
  delays,
  facts,
}: {
  delays: Promise<DelayFact[]>;
  facts: Promise<PersonTasks[]>;
}) {
  const [late, rows] = await Promise.all([delays, facts]);
  const people = new Map(rows.map((row) => [row.memberId, row]));
  return (
    <LateTasks
      split={lateForRows(late, rows)}
      nameOf={(id) => people.get(id)?.fullName ?? "Someone"}
      now={systemClock()}
    />
  );
}
