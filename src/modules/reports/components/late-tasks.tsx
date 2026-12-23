import { ArrowRightIcon, ChevronRightIcon } from "lucide-react";
import Link from "next/link";

import { cn } from "@/core/lib/utils";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import {
  freelancersApartWords,
  isOverdue,
  LATE_LIST_FIRST,
  LATE_CHARTS_FROM,
  lateCharts,
  lateCounts,
  lateFoldWords,
  lateHeadingWords,
  lateRowWords,
  type LateSplit,
  seeAllWords,
  sortLate,
} from "../domain/late-tasks";
import type { DelayFact, DelayGroup } from "../domain/owner-reports";
import { CardFold, CardFoldSkeleton } from "./card-fold";

/**
 * "Late and overdue tasks" as drawn (v3.11; locked design page 6; owner 8 Dec 2026, answer E):
 * the heading with its employees' counts, the list (red dot: overdue now; amber: handed in late; the
 * late reason in quotes), its first three rows and "See all n", which opens the rest in place (no
 * history), then the two small bar charts (by task type, by client label) in one line that opens them
 * (owner 23 Dec 2026). v3.15 T2: under 3 late tasks, no charts; "See the overdue task" / "See both
 * tasks" for one or two.
 */

const CARD = "border-border bg-card min-w-0 rounded-lg border";
const CHARTS = "grid min-w-0 grid-cols-1 items-start gap-4 md:grid-cols-2";
const CHART_HEIGHT = "h-[120px]";

function Heading({ words }: { words: string | null }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
      <h2
        id={words === null ? undefined : "delays-title"}
        className="flex min-h-5 min-w-0 items-center text-sm font-semibold"
      >
        Late and overdue tasks
      </h2>
      {words === null ? (
        <Skeleton className="h-3 w-48 max-w-[50%]" />
      ) : (
        <small className="text-muted-foreground min-w-0 text-xs" data-slot="late-counts">
          {words}
        </small>
      )}
    </div>
  );
}

function Chart({
  title,
  bars,
  slot,
  folded = false,
}: {
  title: string;
  bars: DelayGroup[];
  slot: string;
  /** Opened under the charts' line: that card is its frame. */
  folded?: boolean;
}) {
  const max = Math.max(1, ...bars.map((bar) => bar.count));
  const columns = { gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` };
  return (
    <section className={folded ? "min-w-0" : cn(CARD, "p-4")} data-slot={slot} aria-label={title}>
      <div className="text-muted-foreground mb-2 text-xs">{title}</div>
      <div
        role="img"
        aria-label={`${title}: ${bars.map((bar) => `${bar.label} ${bar.count}`).join(", ")}`}
      >
        {/* The bars in a fixed 120 px band; the labels in their own row under it, wrapping, never
            cut (a label never squeezes a bar, at any text size). */}
        <div className={cn("grid items-end gap-2 px-1", CHART_HEIGHT)} style={columns}>
          {bars.map((bar) => (
            <div
              key={bar.key}
              className="flex h-full min-w-0 flex-col items-center justify-end gap-1"
            >
              <b className="text-sm font-semibold">{bar.count}</b>
              <i
                className="bg-neutral/45 block min-h-0.5 w-full max-w-14 rounded-t"
                style={{ height: `${(bar.count / max) * 75}%` }}
              />
            </div>
          ))}
        </div>
        <div className="text-muted-foreground mt-1 grid gap-2 px-1 text-xs" style={columns}>
          {bars.map((bar) => (
            <span
              key={bar.key}
              className="min-w-0 text-center [overflow-wrap:anywhere] break-words"
            >
              {bar.label}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

function LateRow({
  fact,
  nameOf,
  now,
}: {
  fact: DelayFact;
  nameOf: (memberId: string) => string;
  now: Date;
}) {
  return (
    <Link
      href={`/tasks/${fact.taskId}`}
      className="pressable-row focus-visible:ring-ring border-border flex min-h-14 items-center gap-3 border-t px-4 py-3 outline-none first:border-t-0 focus-visible:ring-2 focus-visible:ring-inset"
      data-slot="delay-row"
    >
      <i
        aria-hidden
        className={cn(
          "block size-2 shrink-0 rounded-full",
          isOverdue(fact) ? "bg-danger" : "bg-attention",
        )}
      />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <b className="truncate text-sm font-medium">{fact.title}</b>
        <span className="text-muted-foreground text-sm break-words">
          {lateRowWords(fact, nameOf(fact.primaryOwnerId), now)}
        </span>
      </span>
      <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
    </Link>
  );
}

export function LateTasks({
  split,
  nameOf,
  now,
  saved = false,
  all = false,
}: {
  split: LateSplit;
  nameOf: (memberId: string) => string;
  /** What an overdue task's days count to: now, or the moment a closed month was saved. */
  now: Date;
  /** A closed month's saved figures (owner 22 Dec 2026): "overdue at close", not "now". */
  saved?: boolean;
  /** "All numbers": the charts in full over the list, no line. */
  all?: boolean;
}) {
  const employees = sortLate(split.employees, now);
  const freelancers = sortLate(split.freelancers, now);
  const counts = lateCounts(employees);
  const apart = lateCounts(freelancers);
  const words = lateHeadingWords(counts, saved);
  const charts = lateCharts(employees);
  const first = employees.slice(0, LATE_LIST_FIRST);
  const rest = employees.slice(LATE_LIST_FIRST);
  if (employees.length === 0 && freelancers.length === 0) {
    return (
      <div className="flex min-w-0 flex-col gap-2">
        <Heading words={words} />
        <p className="text-muted-foreground text-sm" data-slot="delays-empty">
          No task due in this period ran late.
        </p>
      </div>
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-3" data-slot="delay-report">
      <Heading words={words} />
      {all && employees.length >= LATE_CHARTS_FROM ? (
        <div className={CHARTS}>
          <Chart title="By task type" bars={charts.byType} slot="delays-by-type" />
          <Chart title="By client label" bars={charts.byLabel} slot="delays-by-label" />
        </div>
      ) : null}
      <div className={cn(CARD, "overflow-hidden")} data-slot="delay-list">
        {first.map((fact) => (
          <LateRow key={fact.taskId} fact={fact} nameOf={nameOf} now={now} />
        ))}
        {/* "See all n" only when there is more than the rows above (owner's walk, 8 Dec 2026). */}
        {rest.length > 0 || freelancers.length > 0 ? (
          <details className="group border-border border-t first:border-t-0">
            <summary
              className="pressable-row focus-visible:ring-ring flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 outline-none focus-visible:ring-2 focus-visible:ring-inset [&::-webkit-details-marker]:hidden"
              data-slot="delay-see-all"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <b className="text-sm font-medium">{seeAllWords(employees, freelancers)}</b>
                <span className="text-muted-foreground text-sm">
                  {freelancersApartWords(apart)}
                </span>
              </span>
              <ArrowRightIcon
                className="text-muted-foreground size-4 shrink-0 transition-transform group-open:rotate-90"
                aria-hidden
              />
            </summary>
            {rest.map((fact) => (
              <LateRow key={fact.taskId} fact={fact} nameOf={nameOf} now={now} />
            ))}
            {freelancers.length > 0 ? (
              <>
                <div className="text-muted-foreground border-border border-t px-4 pt-3 pb-1 text-xs">
                  Freelancers
                </div>
                {freelancers.map((fact) => (
                  <LateRow key={fact.taskId} fact={fact} nameOf={nameOf} now={now} />
                ))}
              </>
            ) : null}
          </details>
        ) : null}
      </div>
      {/* The charts in one line under the list (owner 23 Dec 2026). v3.15 T2: under 3 late tasks they
          say nothing the list does not, so there is none. */}
      {!all && employees.length >= LATE_CHARTS_FROM ? (
        <div className={cn(CARD, "overflow-hidden")}>
          <CardFold
            slot="fold-late"
            name="By task type and client label"
            fact={lateFoldWords(charts.byLabel)}
          >
            <div className={cn(CHARTS, "px-4 pb-4")}>
              <Chart folded title="By task type" bars={charts.byType} slot="delays-by-type" />
              <Chart folded title="By client label" bars={charts.byLabel} slot="delays-by-label" />
            </div>
          </CardFold>
        </div>
      ) : null}
    </div>
  );
}

function ChartSkeleton() {
  return (
    <div className={cn(CARD, "p-4")}>
      <span className="mb-2 flex h-4 items-center">
        <Skeleton className="h-3 w-20" />
      </span>
      <div className={cn("grid grid-cols-4 items-end gap-2 px-1", CHART_HEIGHT)}>
        {["h-3/4", "h-1/2", "h-1/3", "h-1/4"].map((height) => (
          <Skeleton key={height} className={cn("w-full rounded-t", height)} />
        ))}
      </div>
      <div className="mt-1 grid h-4 grid-cols-4 items-center gap-2 px-1">
        {[0, 1, 2, 3].map((label) => (
          <Skeleton key={label} className="h-3 w-full" />
        ))}
      </div>
    </div>
  );
}

/**
 * The section while it reads: the heading (its counts pending), three rows, the charts' line; with
 * All numbers the two charts over the rows.
 */
export function LateTasksSkeleton({ all = false }: { all?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-3" aria-hidden data-slot="delay-report-skeleton">
      <Heading words={null} />
      {all ? (
        <div className={CHARTS}>
          <ChartSkeleton />
          <ChartSkeleton />
        </div>
      ) : null}
      <div className={cn(CARD, "overflow-hidden")}>
        {[0, 1, 2].map((row) => (
          <div
            key={row}
            className="border-border flex min-h-14 items-center gap-3 border-t px-4 py-3 first:border-t-0"
          >
            <Skeleton className="size-2 shrink-0 rounded-full" />
            <span className="flex min-w-0 flex-1 flex-col gap-1.5">
              <Skeleton className="h-3.5 w-40" />
              <Skeleton className="h-3 w-56 max-w-full" />
            </span>
          </div>
        ))}
      </div>
      {all ? null : (
        <div className={cn(CARD, "overflow-hidden")}>
          <CardFoldSkeleton />
        </div>
      )}
    </div>
  );
}
