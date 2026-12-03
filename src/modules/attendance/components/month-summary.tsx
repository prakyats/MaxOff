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
  type MonthGlancePart,
  monthGlance,
  type MonthSummary,
  pendingText,
  sumMonth,
  summaryLines,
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
}: {
  summaries: MonthSummary[];
  month: string;
  extra?: Readonly<Record<string, ReactNode>>;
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
                {/* v3.6: their month as the team's bar, small (worked, leave, absent, waiting). */}
                <MonthBar month={summary} className="mt-1 h-1.5 max-w-48" />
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
            </DrillLink>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The month's parts in order (v3.6): green worked, grey leave, red absent, amber waiting. */
const MONTH_FILLS: Record<MonthGlancePart, string> = {
  worked: "bg-success",
  leave: "bg-neutral/40",
  absent: "bg-danger",
  waiting: "bg-attention",
  ahead: "bg-transparent",
};
const MONTH_NAMES: Record<MonthGlancePart, string> = {
  worked: "Worked",
  leave: "Leave",
  absent: "Absent",
  waiting: "Waiting for you",
  ahead: "Still ahead",
};

function MonthBar({
  month,
  className,
  label,
}: {
  month: Parameters<typeof monthGlance>[0];
  className: string;
  label?: string;
}) {
  return (
    <GlanceBar
      slot="month-bar"
      className={className}
      label={label}
      parts={monthGlance(month).parts.map((part) => ({ ...part, fill: MONTH_FILLS[part.part] }))}
    />
  );
}

/**
 * The team's month at a glance (v3.6 "Reports at a glance" part 2): the ring of days worked of the
 * working days, the leave, absent and waiting counts beside it, and the bar that adds up to the
 * working days, with its key. From `month_summary()`, the read the page already makes.
 */
export function TeamMonthGlance({ summaries }: { summaries: MonthSummary[] }) {
  const team = sumMonth(summaries);
  const glance = monthGlance(team);
  const counts: [MonthGlancePart, number][] = [
    ["leave", team.leaveDays],
    ["absent", team.absentDays],
    ["waiting", team.pendingDays],
  ];
  return (
    <section
      aria-label="The team's month"
      data-slot="team-month-glance"
      className="border-border bg-card shadow-raised flex flex-col gap-3 rounded-lg border px-4 py-4"
    >
      <div className="flex flex-wrap items-center gap-3 sm:gap-4">
        <GlanceRing
          value={glance.percent}
          slot="month-ring"
          label={`${dayFigure(team.daysWorked)} of ${team.workingDays} working days worked (${glance.percent}%)`}
        >
          <span className="text-xl leading-none font-semibold tabular-nums sm:text-2xl">
            {dayFigure(team.daysWorked)}
          </span>
          <span className="text-muted-foreground text-xs leading-none tabular-nums">
            of {team.workingDays}
          </span>
        </GlanceRing>
        <dl
          className="grid min-w-0 flex-1 basis-40 grid-cols-1 gap-1.5 text-sm"
          data-slot="team-month-counts"
        >
          {counts.map(([part, days]) => (
            <div key={part} className="flex items-baseline gap-2" data-part={part}>
              <span
                aria-hidden
                className={cn("size-2.5 shrink-0 self-center rounded-sm", MONTH_FILLS[part])}
              />
              <dd
                className={cn(
                  "min-w-[1.4em] text-right text-lg font-semibold tabular-nums",
                  days > 0 && part === "absent" && "text-danger",
                  days > 0 && part === "waiting" && "text-attention",
                )}
              >
                {dayFigure(days)}
              </dd>
              <dt className="text-muted-foreground">{MONTH_NAMES[part]}</dt>
            </div>
          ))}
        </dl>
      </div>
      <MonthBar
        month={team}
        className="h-3"
        label={glance.parts
          .map((part) => `${MONTH_NAMES[part.part]} ${Math.round(part.share)}%`)
          .join(", ")}
      />
      <ul
        className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs"
        data-slot="month-key"
      >
        {glance.parts
          .filter((part) => part.part !== "ahead")
          .map((part) => (
            <li key={part.part} className="flex items-center gap-1.5" data-part={part.part}>
              <span aria-hidden className={cn("size-2.5 rounded-sm", MONTH_FILLS[part.part])} />
              {MONTH_NAMES[part.part]}
            </li>
          ))}
      </ul>
    </section>
  );
}

/** The team's month card while it reads: the ring beside its lines, the bar and the key. */
export function TeamMonthGlanceSkeleton() {
  return (
    <div
      aria-hidden
      data-slot="team-month-glance-loading"
      className="border-border bg-card shadow-raised flex flex-col gap-3 rounded-lg border px-4 py-4"
    >
      <div className="flex flex-wrap items-center gap-3 sm:gap-4">
        <Skeleton className={cn("shrink-0 rounded-full", RING_SIZE)} />
        <div className="grid min-w-0 flex-1 basis-40 grid-cols-1 gap-1.5">
          {[0, 1, 2].map((line) => (
            <span key={line} className="flex h-7 items-center">
              <Skeleton className="h-4 w-32 max-w-full" />
            </span>
          ))}
        </div>
      </div>
      <Skeleton className="h-3 w-full rounded-full" />
      <div className="flex h-4 items-center gap-4">
        <Skeleton className="h-3 w-14" />
        <Skeleton className="h-3 w-14" />
      </div>
    </div>
  );
}
