import { ChevronRightIcon, ClockIcon } from "lucide-react";
import type { ReactNode } from "react";

import { ROLE_LABELS } from "@/core/lib/role-labels";
import { cn } from "@/core/lib/utils";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { EmptyState } from "@/core/ui/composites/empty-state";
import { GlanceBar, GlanceRing, RING_SIZE } from "@/core/ui/composites/glance";
import {
  CARD_ROW_MIN_H,
  CARD_ROW_PADDING,
  CARD_ROW_TITLE,
  CARD_ROW_TRAILING,
} from "@/core/ui/composites/row-metrics";
import { StatusDot } from "@/core/ui/composites/status-badge";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { type MonthHours, monthHoursCounts } from "../domain/hours";
import {
  dayFigure,
  type MonthSummary,
  pendingText,
  sumMonth,
  summaryLines,
  teamSoFar,
} from "../domain/summary";

/**
 * One person's month for the Owner (PRODUCT §4.18, 3b.4; `/people/[id]/month`): what is waiting
 * for review first (it changes the figures once decided), then PRODUCT's lines in its order,
 * additional leave marked as the one that can reduce pay. Live: it reads the days as they stand.
 */
export function MonthSummaryCard({ summary }: { summary: MonthSummary }) {
  const pending = pendingText(summary.pendingDays);
  return (
    <section
      aria-label="The month in figures"
      data-slot="month-summary"
      className="border-border bg-card rounded-lg border"
    >
      {pending ? (
        <div
          data-slot="month-pending"
          className="border-border flex min-h-11 items-center border-b px-4 py-2 text-sm"
        >
          <StatusDot status="pending_review" label={pending} />
        </div>
      ) : null}
      <dl className="divide-border divide-y">
        {summaryLines(summary).map((line) => (
          <div
            key={line.key}
            data-slot="month-line"
            data-line={line.key}
            className={cn(
              "flex min-h-12 flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-2",
              line.emphasis && "bg-muted/60",
            )}
          >
            <dt className={cn("flex flex-col", CARD_ROW_TITLE)}>
              <span className={cn("text-sm", line.emphasis && "font-medium")}>{line.label}</span>
              {line.detail ? (
                <span className="text-muted-foreground text-xs">{line.detail}</span>
              ) : null}
            </dt>
            <dd
              className={cn(
                "text-base tabular-nums",
                CARD_ROW_TRAILING,
                line.emphasis ? "font-semibold" : "font-medium",
              )}
            >
              {line.value}
            </dd>
          </div>
        ))}
        {summary.hours
          ? monthHoursCounts(summary.hours).map((count) => (
              <div
                key={count.key}
                data-slot="month-line"
                data-line={`hours-${count.key}`}
                className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-2"
              >
                <dt className={cn("flex flex-col", CARD_ROW_TITLE)}>
                  <span className="text-sm">{count.label}</span>
                  {count.detail ? (
                    <span className="text-muted-foreground text-xs">{count.detail}</span>
                  ) : null}
                </dt>
                <dd
                  data-tone={count.tone ?? undefined}
                  className={cn(
                    "text-base font-medium tabular-nums",
                    CARD_ROW_TRAILING,
                    count.tone === "attention" && "text-attention",
                  )}
                >
                  {count.value}
                </dd>
              </div>
            ))
          : null}
      </dl>
    </section>
  );
}

/**
 * The month counts on a row of the Month report (v1.9 W4; the screens sample §5; owner 2026-10-22):
 * Late, Left early (not answered), Early approved and Half days, each with its label, "—" for zero
 * and Late in amber. Four columns on a laptop, two rows of two on a phone. Plain figures: there is
 * no filtered list of days for a count to open yet; the row opens the person's month.
 */
function MonthHoursFigures({ hours }: { hours: MonthHours }) {
  return (
    <span
      data-slot="team-month-counts"
      className="order-last grid basis-full grid-cols-2 gap-x-4 gap-y-1 text-sm md:order-none md:basis-auto md:grid-cols-4 md:gap-x-3"
    >
      {monthHoursCounts(hours).map((count) => (
        <span
          key={count.key}
          data-slot="team-month-count"
          data-count={count.key}
          className="flex min-w-0 items-baseline justify-between gap-2 md:w-28 md:flex-col md:items-end md:justify-start md:gap-0 md:text-right"
        >
          <span className="text-muted-foreground text-xs leading-tight md:w-full">
            {count.short}
          </span>
          <span
            data-tone={count.tone ?? undefined}
            className={cn(
              "font-medium tabular-nums",
              count.tone === "attention" && "text-attention",
            )}
          >
            {count.value}
          </span>
        </span>
      ))}
    </span>
  );
}

const NO_HOURS: MonthHours = {
  lateDays: 0,
  lateMinutes: 0,
  leftUnanswered: 0,
  earlyLeavesApproved: 0,
  halfDaysMorning: 0,
  halfDaysAfternoon: 0,
};

/**
 * The four counts while they read (the Month report's loading screen): the same grid and cells,
 * each label's and figure's own words drawn unseen so they wrap and sit on the page's baseline
 * ("Left early, not answered" takes two lines in a laptop column).
 */
export function MonthHoursFiguresSkeleton() {
  return (
    <span
      aria-hidden
      className="order-last grid basis-full grid-cols-2 gap-x-4 gap-y-1 text-sm md:order-none md:basis-auto md:grid-cols-4 md:gap-x-3"
    >
      {monthHoursCounts(NO_HOURS).map((count) => (
        <span
          key={count.key}
          className="flex min-w-0 items-baseline justify-between gap-2 md:w-28 md:flex-col md:items-end md:justify-start md:gap-0 md:text-right"
        >
          <span className="text-xs leading-tight md:w-full">
            <span className="bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse">
              {count.short}
            </span>
          </span>
          <span className="font-medium tabular-nums">
            <span className="bg-muted rounded-md text-transparent select-none motion-safe:animate-pulse">
              {count.value}
            </span>
          </span>
        </span>
      ))}
    </span>
  );
}

/** Which of the ten lines carry a detail line under the label (`summaryLines`). */
const LINES_WITH_DETAIL = [false, true, false, false, false, false, true, false, true, true];
/** v1.9 W4: the four month counts under them (each detail line only above zero: not reserved). */
const COUNT_LINES = 4;

/**
 * The card's tracing for `loading.tsx`: the ten lines, label left and figure right, with the
 * detail line under the four that have one. The "waiting for your review" row is data (most
 * months have none), so it is not reserved.
 */
export function MonthSummarySkeleton() {
  return (
    <div
      aria-hidden
      data-slot="loading-month-summary"
      className="border-border bg-card divide-border divide-y rounded-lg border"
    >
      {[...LINES_WITH_DETAIL, ...Array.from({ length: COUNT_LINES }, () => false)].map(
        (detail, i) => (
          <div key={i} className="flex min-h-12 items-center gap-3 px-4 py-2">
            <span className="flex flex-1 flex-col gap-1">
              <Skeleton className="h-4 w-2/5" />
              {detail ? <Skeleton className="h-3 w-3/5" /> : null}
            </span>
            <Skeleton className="h-4 w-10" />
          </div>
        ),
      )}
    </div>
  );
}

/**
 * The team's month for the Owner (More → Reports → Month, kickoff 3b decision 30): one row per
 * person, days worked and additional leave at a glance, waiting days flagged, and `extra` (the
 * approved-unpaid expenses, handed in by the page from `modules/expenses`). A row opens that
 * person's month.
 */
export function TeamMonthList({
  summaries,
  month,
  extra,
  strips,
}: {
  summaries: MonthSummary[];
  month: string;
  extra?: Readonly<Record<string, ReactNode>>;
  /** v3.6: each person's day strip by member id, drawn by the page (`DayStrip`). */
  strips?: Readonly<Record<string, ReactNode>>;
}) {
  if (summaries.length === 0) {
    return (
      <EmptyState
        icon={ClockIcon}
        title="Nobody to show for this month"
        description={`Admins and ${ROLE_LABELS.staff} who had joined by then appear here.`}
      />
    );
  }
  return (
    <>
      <ul
        data-slot="team-month"
        className="border-border divide-border bg-card shadow-raised divide-y rounded-lg border"
      >
        {summaries.map((summary) => (
          <li key={summary.memberId} data-slot="team-month-row">
            <DrillLink
              href={`/people/${summary.memberId}/month?month=${month}`}
              className={cn(
                "active:bg-muted/60 focus-visible:ring-ring flex flex-wrap items-center gap-x-3 gap-y-1 outline-none focus-visible:ring-2 focus-visible:ring-inset",
                CARD_ROW_MIN_H,
                CARD_ROW_PADDING,
              )}
            >
              <span className={cn("flex flex-col gap-0.5", CARD_ROW_TITLE)}>
                <span className="truncate font-medium">{summary.fullName}</span>
                <span className="text-muted-foreground text-sm tabular-nums">
                  Worked {dayFigure(summary.daysWorked)} of {summary.workingDays} · additional leave{" "}
                  {dayFigure(summary.additionalLeave)}
                </span>
                {summary.pendingDays > 0 ? (
                  <StatusDot
                    status="pending_review"
                    label={pendingText(summary.pendingDays) ?? ""}
                    className="text-sm"
                  />
                ) : null}
              </span>
              {/* The trailing part may wrap (phase 4 review A-S3): at 130% / 200% text a long
                unpaid line ("₹1,200.50 to pay · 1 claim") takes a line of its own and wraps
                inside it instead of reaching past the phone's edge. */}
              {summary.hours ? <MonthHoursFigures hours={summary.hours} /> : null}
              <span
                className={cn(
                  "flex max-w-full min-w-0 items-center gap-2 text-sm",
                  CARD_ROW_TRAILING,
                  "shrink",
                )}
              >
                <span className="min-w-0 text-right">{extra?.[summary.memberId] ?? null}</span>
                <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
              </span>
              {/* v3.6 (locked design): their month day by day, across the row (the page's strip). */}
              {strips?.[summary.memberId] ? (
                <span className="basis-full pt-1" data-slot="team-month-strip">
                  {strips[summary.memberId]}
                </span>
              ) : null}
            </DrillLink>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The team bar's parts (locked Reports design): worked green, leave grey, absent red, not decided amber. */
const TEAM_FILLS = {
  worked: "bg-success",
  leave: "bg-neutral/40",
  absent: "bg-danger",
  waiting: "bg-attention",
} as const;
const TEAM_NAMES = {
  worked: "Worked",
  leave: "Leave",
  absent: "Absent",
  waiting: "Not decided",
} as const;

/** The card's frame, shared with its skeleton. */
const TEAM_CARD =
  "border-border bg-card shadow-raised flex flex-col gap-3 rounded-xl border px-4 py-4 sm:px-5";

function TeamCardHead({ title, sub }: { title: string; sub: ReactNode }) {
  return (
    <header className="flex flex-col gap-0.5">
      <h2 className="text-base leading-tight font-semibold">Team · {title}</h2>
      <div className="text-muted-foreground text-sm">{sub}</div>
    </header>
  );
}

/**
 * The team's month at a glance (v3.6; the locked Reports design, 3 Dec 2026): "Team · December so
 * far", the month's working days gone and how many people, the ring of days worked of the working
 * days so far (every person's, from the day strips), Leave, Absent, Not decided and Half days
 * beside it, and the bar of those parts. From `month_summary()` and the strips' tally.
 */
export function TeamMonthGlance({
  summaries,
  title,
  days,
}: {
  summaries: MonthSummary[];
  /** "December so far" (this month) or "November". */
  title: string;
  /** The month's working days, those gone, and every person's working days so far, summed. */
  days: { working: number; gone: number; soFarTotal: number };
}) {
  const team = sumMonth(summaries);
  const glance = teamSoFar(team, days.soFarTotal);
  const sub =
    days.gone < days.working
      ? `${days.gone} of ${days.working} working days gone · ${peopleWords(summaries.length)}`
      : `${days.working} working days · ${peopleWords(summaries.length)}`;
  const counts = [
    { part: "leave", label: "Leave", value: team.leaveDays, fill: TEAM_FILLS.leave, tone: "" },
    {
      part: "absent",
      label: "Absent",
      value: team.absentDays,
      fill: TEAM_FILLS.absent,
      tone: "text-danger",
    },
    {
      part: "waiting",
      label: "Not decided",
      value: team.pendingDays,
      fill: TEAM_FILLS.waiting,
      tone: "text-attention",
    },
    { part: "half", label: "Half days", value: team.halfDays, fill: "bg-neutral-soft", tone: "" },
  ] as const;
  return (
    <section aria-label="The team's month" data-slot="team-month-glance" className={TEAM_CARD}>
      <TeamCardHead title={title} sub={sub} />
      <div className="flex flex-wrap items-center gap-3 sm:gap-4">
        <GlanceRing
          value={glance.percent}
          slot="month-ring"
          label={`${dayFigure(team.daysWorked)} of ${days.soFarTotal} working days worked (${glance.percent}%)`}
        >
          <span className="text-xl leading-none font-semibold tabular-nums sm:text-2xl">
            {dayFigure(team.daysWorked)}
          </span>
          <span className="text-muted-foreground text-xs leading-none tabular-nums">
            of {days.soFarTotal}
          </span>
        </GlanceRing>
        <dl
          className="grid min-w-0 flex-1 basis-48 grid-cols-2 items-start gap-x-3 gap-y-1.5 text-sm"
          data-slot="team-month-counts"
        >
          {counts.map((count) => (
            <div
              key={count.part}
              className="flex min-w-0 flex-wrap items-baseline gap-x-2"
              data-part={count.part}
            >
              <span
                aria-hidden
                className={cn("size-2.5 shrink-0 self-center rounded-sm", count.fill)}
              />
              <dd
                className={cn("text-lg font-semibold tabular-nums", count.value > 0 && count.tone)}
              >
                {dayFigure(count.value)}
              </dd>
              <dt className="text-muted-foreground">{count.label}</dt>
            </div>
          ))}
        </dl>
      </div>
      <GlanceBar
        slot="month-bar"
        className="h-3"
        label={glance.parts
          .map((part) => `${TEAM_NAMES[part.part]} ${Math.round(part.share)}%`)
          .join(", ")}
        parts={glance.parts.map((part) => ({ ...part, fill: TEAM_FILLS[part.part] }))}
      />
    </section>
  );
}

function peopleWords(count: number): string {
  return `${count} ${count === 1 ? "person" : "people"}`;
}

/** The team's month card while it reads: its header (the words drawn unseen), the ring and counts, the bar. */
export function TeamMonthGlanceSkeleton({ title }: { title: string }) {
  return (
    <div aria-hidden data-slot="team-month-glance-loading" className={TEAM_CARD}>
      <TeamCardHead
        title={title}
        sub={
          <span className="flex h-5 items-center">
            <Skeleton className="h-3.5 w-56 max-w-full" />
          </span>
        }
      />
      <div className="flex flex-wrap items-center gap-3 sm:gap-4">
        <Skeleton className={cn("shrink-0 rounded-full", RING_SIZE)} />
        <div className="grid min-w-0 flex-1 basis-48 grid-cols-2 gap-x-3 gap-y-1.5">
          {[0, 1, 2, 3].map((line) => (
            <span key={line} className="flex h-7 items-center">
              <Skeleton className="h-4 w-24 max-w-full" />
            </span>
          ))}
        </div>
      </div>
      <Skeleton className="h-3 w-full rounded-full" />
    </div>
  );
}
