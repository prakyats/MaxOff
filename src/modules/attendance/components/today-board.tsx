import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { toISTTime } from "@/core/time";
import { DrillLink } from "@/core/ui/composites/drill-link";
import {
  CARD_ROW_MIN_H,
  CARD_ROW_PADDING,
  CARD_ROW_TITLE,
  CARD_ROW_TRAILING,
} from "@/core/ui/composites/row-metrics";
import { StatusDot } from "@/core/ui/composites/status-badge";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import {
  attendanceFacts,
  boardDetail,
  boardStatus,
  todayBucket,
  TODAY_BUCKET_LABELS,
  type BoardBucket,
  type CountTone,
  type TodayPerson,
  type TodaySummary,
} from "../domain/review";
import { boardHoursDetail, canSetStayUntil, type HoursToday } from "../domain/hours";

import { StayUntilButton } from "./stay-until-button";

/** The dot follows the bucket, so the board reads at a glance. */
const BUCKET_DOT: Record<BoardBucket, string> = {
  waiting: "pending_review",
  not_chosen: "awaiting_choice",
  present: "present",
  on_leave: "leave",
  absent: "absent",
};

/** A fact's dot by its tone; a neutral one has none (quiet by default). */
const FACT_DOT: Record<Exclude<CountTone, "neutral">, string> = {
  attention: "bg-attention",
  danger: "bg-danger",
};

/** The line's box, shared with its skeleton: 48 px, the label left and the facts right. */
const TODAY_LINE = "flex min-h-12 items-center gap-3 px-4 py-2 text-sm";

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
          <span className="font-medium">Attendance</span>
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
 * The people board, one tap in from Today: everyone expected today, each exactly once, in the order the
 * Owner acts on them (waiting, not chosen yet, present, on leave, then absent), by name within
 * each. **Who didn't end yesterday comes first** when someone didn't, under its own heading: Today's
 * line counts them, so the names are one tap in (owner 22 Dec 2026). A row opens that person's
 * attendance (`/people/[id]/attendance`: the day it is about), someone on leave their leave
 * (`/people/[id]/leave`), a real drill-down (ARCHITECTURE §14.2 b).
 */
export function PeopleBoard({
  summary,
  yesterday = [],
  empty,
  hours,
  workEnd,
}: {
  summary: TodaySummary;
  /** Yesterday's days with no End day, not decided yet (`getUnendedYesterday`), on "Everyone". */
  yesterday?: readonly TodayPerson[];
  empty?: string | undefined;
  /**
   * v1.9 W4 (the working-hours sample §3): each person's working hours today, by member id. A row
   * then says Late, Stay until and an early leave, and an open day carries the ⋯ for **Stay until**
   * (the Owner's only). Absent: the rows are as before.
   */
  hours?: Readonly<Record<string, HoursToday>> | undefined;
  /** `org_settings.work_end_time` (`HH:MM`): Stay until must be after it. */
  workEnd?: string | undefined;
}) {
  const nobody = (
    <p data-slot="people-board-empty" className="text-muted-foreground mb-4 text-sm">
      {empty ?? (summary.isDayOff ? "Nobody has come in on this day off." : "Nobody to show yet.")}
    </p>
  );
  if (summary.board.length === 0 && yesterday.length === 0) return nobody;
  return (
    <div data-slot="people-board" className="mb-4 flex flex-col gap-4">
      {yesterday.length > 0 ? (
        <BoardSection id="yesterday" title="Didn't end yesterday" count={yesterday.length}>
          {yesterday.map((person) => (
            <li key={person.memberId} className="flex items-center">
              <BoardRow
                slot="board-yesterday-row"
                person={person}
                bucket={todayBucket(person) ?? "waiting"}
                // The heading says the End day is missing.
                detail={boardDetail({ ...person, endNotRecorded: false })}
              />
            </li>
          ))}
        </BoardSection>
      ) : null}
      {summary.board.length === 0 ? nobody : null}
      {summary.board.map(({ bucket, people }) => (
        <BoardSection
          key={bucket}
          id={bucket}
          title={TODAY_BUCKET_LABELS[bucket]}
          count={people.length}
        >
          {people.map((person) => {
            const own = hours?.[person.memberId];
            const detail = [boardDetail(person), boardHoursDetail(own)].filter(Boolean).join(" · ");
            return (
              <li key={person.memberId} className="flex items-center">
                <BoardRow slot="board-row" person={person} bucket={bucket} detail={detail} />
                {own && workEnd && canSetStayUntil(own) ? (
                  <StayUntilButton
                    target={{
                      memberId: person.memberId,
                      name: person.name,
                      workEnd,
                      current: own.stayUntil ? toISTTime(own.stayUntil) : null,
                    }}
                  />
                ) : null}
              </li>
            );
          })}
        </BoardSection>
      ))}
    </div>
  );
}

/** One group of the board: its heading with how many, over their rows in one card. */
function BoardSection({
  id,
  title,
  count,
  children,
}: {
  id: string;
  title: string;
  count: number;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={`board-${id}`}>
      <h2 id={`board-${id}`} className="text-muted-foreground mb-2 text-sm font-medium">
        {title} <span className="tabular-nums">{count}</span>
      </h2>
      <ul className="border-border divide-border bg-card shadow-raised divide-y rounded-lg border">
        {children}
      </ul>
    </section>
  );
}

/** A person on the board: the name over their day's times, and where they stand. */
function BoardRow({
  slot,
  person,
  bucket,
  detail,
}: {
  slot: string;
  person: TodayPerson;
  bucket: BoardBucket;
  detail: string;
}) {
  return (
    <DrillLink
      href={`/people/${person.memberId}/${bucket === "on_leave" ? "leave" : "attendance"}`}
      data-slot={slot}
      className={cn(
        "focus-visible:ring-ring active:bg-muted/60 flex min-w-0 flex-1 flex-wrap items-center gap-3 outline-none focus-visible:ring-2",
        CARD_ROW_MIN_H,
        CARD_ROW_PADDING,
      )}
    >
      <span className={cn("flex flex-col gap-0.5", CARD_ROW_TITLE)}>
        <span className="truncate font-medium">{person.name}</span>
        <span className="text-muted-foreground truncate text-xs">{detail}</span>
      </span>
      <StatusDot
        status={BUCKET_DOT[bucket]}
        label={boardStatus(person, bucket)}
        className={CARD_ROW_TRAILING}
      />
      <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
    </DrillLink>
  );
}

/** `rows` person rows, as the board draws them. */
export function PersonRowsSkeleton({ rows }: { rows: number }) {
  return (
    <ul
      aria-hidden
      className="border-border divide-border bg-card shadow-raised divide-y rounded-lg border"
    >
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className={cn("flex items-center gap-3", CARD_ROW_MIN_H, CARD_ROW_PADDING)}>
          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </span>
          <Skeleton className="h-3 w-16" />
          <Skeleton className="size-4 rounded-sm" />
        </li>
      ))}
    </ul>
  );
}

/**
 * A person's today in one line above their tabs on `/people/[id]` (6.2, ROADMAP; Kickoff 6
 * decision 7: the Owner's only, `attendance.view_all`): the state as a dot and a word, the start
 * and end times, overtime. Nothing when they are not expected today.
 */
export function PersonTodayLine({ person }: { person: TodayPerson | null }) {
  const bucket = person ? todayBucket(person) : null;
  if (!person || bucket === null) {
    return (
      <p
        data-slot="person-today"
        className="text-muted-foreground mb-4 flex min-h-6 items-center text-sm"
      >
        Not expected today
      </p>
    );
  }
  const detail = boardDetail(person);
  return (
    <p
      data-slot="person-today"
      data-bucket={bucket}
      className="mb-4 flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1 text-sm"
    >
      <span className="text-muted-foreground">Today</span>
      <StatusDot status={BUCKET_DOT[bucket]} label={boardStatus(person, bucket)} />
      {detail && detail !== person.jobTitle ? (
        <span className="text-muted-foreground">· {detail}</span>
      ) : null}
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
