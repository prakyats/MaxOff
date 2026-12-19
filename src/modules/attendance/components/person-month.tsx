import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { GlanceRing, RING_SIZE } from "@/core/ui/composites/glance";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { additionalLeaveWords, dayFigure, type MonthSummary } from "../domain/summary";

const CARD =
  "border-border bg-card shadow-raised flex flex-col gap-4 rounded-xl border px-4 py-4 sm:px-5";
const COUNTS = "grid min-w-0 flex-1 basis-48 grid-cols-2 items-start gap-x-3 gap-y-1.5 text-sm";
const BOXES = "grid grid-cols-3 gap-2";
// Three lines tall (the figure, its word, Days away's parts), so every box and its skeleton keep
// one height whether or not the parts line shows.
const BOX = "bg-muted/60 text-muted-foreground min-h-17 min-w-0 rounded-lg px-2.5 py-2 text-xs";

/**
 * One person's month for the Owner (v3.12; the locked Reports design, "A person's month"): the ring
 * of days worked of the working days so far, Leave, Absent (red), Late starts and Not decided
 * (amber) beside it, then the month as a calendar (the page's `calendar`), then three small boxes:
 * Days away with its parts, comp leave with the days earned, overtime notes. Live: it reads
 * the days as they stand. A server component.
 */
export function PersonMonthGlance({
  summary,
  workingSoFar,
  calendar,
}: {
  summary: MonthSummary;
  /** Their working days so far this month (the whole month's for an earlier month). */
  workingSoFar: number;
  calendar: ReactNode;
}) {
  const share = workingSoFar > 0 ? (summary.daysWorked / workingSoFar) * 100 : 0;
  const late = summary.hours?.lateDays ?? 0;
  const counts = [
    { key: "leave", label: "Leave", value: summary.leaveDays, fill: "bg-neutral/40", tone: "" },
    {
      key: "absent",
      label: "Absent",
      value: summary.absentDays,
      fill: "bg-danger",
      tone: "text-danger",
    },
    {
      key: "late",
      label: "Late starts",
      value: late,
      fill: "bg-attention",
      tone: "text-attention",
    },
    {
      key: "waiting",
      label: "Not decided",
      value: summary.pendingDays,
      fill: "bg-attention",
      tone: "text-attention",
    },
  ] as const;
  return (
    <section aria-label="Their month" data-slot="person-month" className={CARD}>
      <div className="flex flex-wrap items-center gap-3 sm:gap-4">
        <GlanceRing
          value={share}
          slot="person-month-ring"
          label={`${dayFigure(summary.daysWorked)} of ${workingSoFar} days worked`}
        >
          <span className="text-xl leading-none font-semibold tabular-nums sm:text-2xl">
            {dayFigure(summary.daysWorked)}
          </span>
          <span className="text-muted-foreground text-xs leading-none tabular-nums">
            of {workingSoFar}
          </span>
        </GlanceRing>
        <dl className={COUNTS} data-slot="person-month-counts">
          {counts.map((count) => (
            <div
              key={count.key}
              // v3.15 M2: the number stays beside its word, never over it; the word itself wraps
              // when even its own line is too narrow (large text), so it never widens the page.
              className="flex min-w-0 items-baseline gap-x-2"
              data-part={count.key}
            >
              <span
                aria-hidden
                className={cn("size-2.5 shrink-0 self-center rounded-sm", count.fill)}
              />
              <dd
                className={cn(
                  "shrink-0 text-lg font-semibold tabular-nums",
                  count.value > 0 ? count.tone : "text-muted-foreground",
                )}
              >
                {dayFigure(count.value)}
              </dd>
              <dt className="text-muted-foreground min-w-0 break-words">{count.label}</dt>
            </div>
          ))}
        </dl>
      </div>
      {calendar}
      <div className={BOXES} data-slot="person-month-facts">
        <Box
          slot="person-month-additional"
          value={dayFigure(summary.additionalLeave)}
          // v3.15 M2 (owner, 17 Dec 2026): "Days away", its parts on a line of their own ("1 leave
          // + 1 absent", half days when there are some); the figure is not repeated.
          label="Days away"
          detail={additionalLeaveWords(summary)}
        />
        <Box
          slot="person-month-comp"
          value={dayFigure(summary.compLeaveDays)}
          // v3.15 M2: comp leave earned, in days.
          label={`Comp leave · ${dayFigure(summary.creditsGranted)} ${summary.creditsGranted === 1 ? "day" : "days"}`}
        />
        <Box slot="person-month-overtime" value={summary.overtimeNotes} label="Late finish notes" />
      </div>
    </section>
  );
}

function Box({
  value,
  label,
  detail = null,
  slot,
}: {
  value: ReactNode;
  label: string;
  detail?: string | null;
  slot: string;
}) {
  return (
    <div className={BOX} data-slot={slot}>
      <b className="text-foreground block text-base leading-tight font-semibold tabular-nums">
        {value}
      </b>
      <span className="block break-words">{label}</span>
      {detail ? (
        <span className="block break-words" data-part="detail">
          {detail}
        </span>
      ) : null}
    </div>
  );
}

/** The card while it reads: the ring and four counts, the calendar's place, the three boxes. */
export function PersonMonthGlanceSkeleton({ calendar }: { calendar: ReactNode }) {
  return (
    <div aria-hidden className={CARD} data-slot="loading-person-month">
      <div className="flex flex-wrap items-center gap-3 sm:gap-4">
        <Skeleton className={cn("shrink-0 rounded-full", RING_SIZE)} />
        <div className={COUNTS}>
          {[0, 1, 2, 3].map((line) => (
            <span key={line} className="flex h-7 items-center">
              <Skeleton className="h-4 w-24 max-w-full" />
            </span>
          ))}
        </div>
      </div>
      {calendar}
      <div className={BOXES}>
        {[0, 1, 2].map((box) => (
          <div key={box} className={BOX}>
            <span className="flex h-5 items-center">
              <Skeleton className="h-4 w-6" />
            </span>
            <span className="flex h-4 items-center">
              <Skeleton className="h-3 w-20 max-w-full" />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
