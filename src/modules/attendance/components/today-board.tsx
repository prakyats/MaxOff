import { ChevronRightIcon } from "lucide-react";

import { cn } from "@/core/lib/utils";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { WaitingSign } from "@/core/ui/composites/plain-list";
import { StatusDot } from "@/core/ui/composites/status-badge";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { todayWords } from "../domain/board";
import {
  attendanceFacts,
  type CountTone,
  type TodayPerson,
  type TodaySummary,
} from "../domain/review";

/** A fact's dot by its tone; a neutral one has none (quiet by default). */
const FACT_DOT: Record<Exclude<CountTone, "neutral">, string> = {
  attention: "bg-attention",
  danger: "bg-danger",
};

/** The line's box, shared with its skeleton: 48 px, the label left and the facts right. */
const TODAY_LINE = "flex min-h-(--row-h) items-center gap-3 px-4 py-2 text-sm";

/**
 * Attendance on the Owner's Today as **one line** (owner 22 Dec 2026, the calm Today; it replaces the
 * card of three counts): who is in, then only what is out of the ordinary (`attendanceFacts`). It
 * opens the whole board, where each group is.
 */
export function TodayAttendanceRow({ summary, late }: { summary: TodaySummary; late: number }) {
  return (
    <li data-slot="today-attendance-row">
      <DrillLink
        href="/today/people"
        className={cn(
          "focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset",
          TODAY_LINE,
        )}
      >
        <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4">
          <span className="text-name">Attendance</span>
          <span className="text-muted-foreground flex flex-wrap items-center gap-x-3">
            {attendanceFacts(summary, late).map(({ key, words, tone }) => (
              <span
                key={key}
                data-slot="today-attendance-fact"
                data-fact={key}
                data-tone={tone}
                className={cn(
                  // Whole on a line of its own first; at very large text its words wrap.
                  "inline-flex items-center gap-1.5",
                  tone !== "neutral" && "text-foreground",
                )}
              >
                {tone === "neutral" ? null : (
                  <span
                    aria-hidden
                    className={cn("size-2 shrink-0 rounded-full", FACT_DOT[tone])}
                  />
                )}
                {words}
              </span>
            ))}
          </span>
        </span>
        <ChevronRightIcon className="text-faint size-4 shrink-0" aria-hidden />
      </DrillLink>
    </li>
  );
}

/** The line while Today loads (§14.1): the label and one fact, in the same box. */
export function TodayAttendanceRowSkeleton() {
  return (
    <li aria-hidden data-slot="loading-today-attendance-row" className={TODAY_LINE}>
      <span className="flex min-w-0 flex-1 items-center justify-between gap-x-4">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-4 w-28" />
      </span>
      <Skeleton className="size-4 shrink-0 rounded-sm" />
    </li>
  );
}

/**
 * A person's today in one line above their tabs on `/people/[id]` (6.2, ROADMAP; Kickoff 6
 * decision 7: the Owner's only, `attendance.view_all`): "Today: In since 9:52 am", then what is not
 * ordinary. A dot only for somebody who has not started (amber) or is absent (red).
 */
export function PersonTodayLine({ person }: { person: TodayPerson | null }) {
  const today = todayWords(person);
  if (!today) {
    return (
      <p
        data-slot="person-today"
        className="text-muted-foreground mb-4 flex min-h-6 items-center text-sm"
      >
        Not expected today
      </p>
    );
  }
  return (
    <p
      data-slot="person-today"
      className="mb-4 flex min-h-6 flex-wrap items-center gap-x-1 gap-y-1 text-sm"
    >
      <span className="text-muted-foreground">Today:</span>{" "}
      {today.tone ? (
        <StatusDot status="none" tone={today.tone} label={today.words} className="text-sm" />
      ) : (
        <span>{today.words}</span>
      )}
      {today.waiting ? <WaitingSign className="ms-1" /> : null}
    </p>
  );
}

export function PersonTodayLineSkeleton() {
  return (
    <div
      aria-hidden
      data-slot="loading-person-today"
      className="mb-4 flex min-h-6 items-center gap-2"
    >
      <Skeleton className="h-3.5 w-12" />
      <Skeleton className="h-3.5 w-40" />
    </div>
  );
}
