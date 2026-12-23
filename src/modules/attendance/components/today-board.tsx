import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";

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
  boardDetail,
  boardStatus,
  cardLineWords,
  todayBucket,
  TODAY_BUCKET_LABELS,
  TODAY_BUCKETS,
  TODAY_CARD_LABELS,
  TODAY_CARD_LINES,
  TODAY_CARD_TONES,
  type BoardBucket,
  type CountTone,
  type TodayPerson,
  type TodaySummary,
} from "../domain/review";
import {
  afterEndLineWords,
  boardHoursDetail,
  canSetStayUntil,
  type HoursToday,
  lateLineWords,
} from "../domain/hours";

import { StayUntilButton } from "./stay-until-button";

/** The dot follows the bucket, so the board reads at a glance and matches the card. */
const BUCKET_DOT: Record<BoardBucket, string> = {
  waiting: "pending_review",
  not_chosen: "awaiting_choice",
  present: "present",
  on_leave: "leave",
  absent: "absent",
};

/** A count's colour (decision 24): the number and its dot together, never the number alone. */
const COUNT_NUMBER: Record<CountTone | "zero", string> = {
  attention: "text-attention",
  danger: "text-danger",
  neutral: "text-foreground",
  zero: "text-muted-foreground",
};
const COUNT_DOT: Record<CountTone | "zero", string> = {
  attention: "bg-attention",
  danger: "bg-danger",
  neutral: "bg-neutral",
  zero: "bg-muted-foreground/40",
};

/**
 * v3.2.1: the Owner's three big counts (In, Not started, On leave) in equal columns, inside the
 * card. Under 15rem (200 % text on a phone, §14.2 i) as many columns as hold a whole label, so
 * "Not started" and "On leave" never print over each other (fix-taps-text, 22 Dec 2026).
 */
const TODAY_GRID =
  "grid grid-cols-3 gap-1 p-1 @max-[15rem]:grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))]";
/** One count: the dot and the number (20 px, one step up: PP-today-3) on a 28px line, the label
 * under it; 44px tall at least. */
const COUNT_CELL =
  "focus-visible:ring-ring flex min-h-11 min-w-0 flex-col justify-center rounded-md px-1 py-1 outline-none focus-visible:ring-2";

/**
 * "Today's attendance" on the Owner's /today (task 2.4; 6.2; kickoff 6 decision 24): the counts
 * for the IST day, each coloured by urgency with its dot and label, each a tap target (the full
 * board on its group; In the whole board). On a day off it says so and counts only who came in.
 *
 * **v3.2.1 (owner-approved sample, 2 Dec): one card.** "Attendance" with "Everyone ›" on its right;
 * inside the card the three big numbers (In · Not started · On leave), then the card's footer rows,
 * each 48 px with ›, each only above zero: "‹k› await your OK" (amber, Approvals), "‹n› started
 * late" (amber), "‹n› stayed past end time" (neutral), and the red "‹n› are absent today", "‹n›
 * didn't end their day yesterday" (the board on that group). Nothing floats under the card.
 */
export function TodayAttendanceCard({
  summary,
  hours,
}: {
  summary: TodaySummary;
  /**
   * v1.9 W4 (the working-hours sample §3): who started Late today and who stayed past their end
   * time, each hidden at zero, each opening the board, whose rows say it. Absent with the working
   * hours off.
   */
  hours?: { late: number; afterEnd: number } | undefined;
}) {
  const lines = TODAY_CARD_LINES.flatMap((line) => {
    const words = cardLineWords(line, summary.counts[line]);
    return words ? [{ line, words }] : [];
  });
  const late = hours ? lateLineWords(hours.late) : null;
  const afterEnd = hours ? afterEndLineWords(hours.afterEnd) : null;
  const awaiting = summary.in.awaiting;
  const footer = awaiting > 0 || lines.length > 0 || late !== null || afterEnd !== null;
  return (
    <section
      aria-labelledby="today-attendance-title"
      data-slot="today-attendance-card"
      className="@container flex min-w-0 flex-col gap-2"
    >
      <div className="flex min-h-5 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id="today-attendance-title" className="text-sm font-semibold">
          Attendance{summary.isDayOff ? " · Day off" : ""}
        </h2>
        <DrillLink
          href="/today/people"
          data-slot="today-see-all-people"
          aria-label="Today's attendance: everyone today"
          className="focus-visible:ring-ring text-muted-foreground hover:text-foreground -my-3 inline-flex min-h-11 items-center gap-1 rounded-md px-1 text-sm font-medium outline-none focus-visible:ring-2"
        >
          Everyone
          <ChevronRightIcon className="size-4 shrink-0" aria-hidden />
        </DrillLink>
      </div>
      <div className="border-border bg-card shadow-raised overflow-hidden rounded-lg border">
        {/* v3.2 (one truth spec §A): "In · Not started · On leave"; a started day waiting for the
            Owner counts as In, never "Waiting 2 · Present 0". */}
        <span className={TODAY_GRID} data-slot="today-strip">
          <DrillLink
            href="/today/people"
            data-slot="today-count"
            data-bucket="in"
            className={COUNT_CELL}
          >
            <span className="flex h-8 items-center gap-1.5">
              <span
                aria-hidden
                className={cn(
                  "size-2 shrink-0 rounded-full",
                  COUNT_DOT[summary.in.count > 0 ? "neutral" : "zero"],
                )}
              />
              <span
                className={cn(
                  "text-2xl font-semibold tabular-nums",
                  COUNT_NUMBER[summary.in.count > 0 ? "neutral" : "zero"],
                )}
              >
                {summary.in.count}
              </span>
            </span>
            <span
              data-slot="today-count-label"
              className="text-muted-foreground text-sm whitespace-nowrap"
            >
              In
            </span>
          </DrillLink>
          {(["not_chosen", "on_leave"] as const).map((count) => {
            const value = summary.counts[count];
            const tone = value > 0 ? TODAY_CARD_TONES[count] : "zero";
            return (
              <DrillLink
                key={count}
                href={`/today/people?group=${count}`}
                data-slot="today-count"
                data-bucket={count}
                className={COUNT_CELL}
              >
                <span className="flex h-8 items-center gap-1.5">
                  <span
                    aria-hidden
                    className={cn("size-2 shrink-0 rounded-full", COUNT_DOT[tone])}
                  />
                  <span
                    className={cn("text-2xl font-semibold tabular-nums", COUNT_NUMBER[tone])}
                    data-tone={tone}
                  >
                    {value}
                  </span>
                </span>
                <span
                  data-slot="today-count-label"
                  className="text-muted-foreground text-sm whitespace-nowrap"
                >
                  {TODAY_CARD_LABELS[count]}
                </span>
              </DrillLink>
            );
          })}
        </span>
        {footer ? (
          <ul
            aria-label="Attendance to look at"
            className="border-border divide-border divide-y border-t"
          >
            {awaiting > 0 ? (
              <li>
                <Link
                  href="/approvals"
                  data-slot="today-in-awaiting"
                  data-tone="attention"
                  className={cn("pressable-row", FOOTER_ROW, "text-attention")}
                >
                  <span aria-hidden className="bg-attention size-2 shrink-0 rounded-full" />
                  <span className="min-w-0 flex-1 break-words">{awaiting} await your OK</span>
                  <ChevronRightIcon className="size-4 shrink-0" aria-hidden />
                </Link>
              </li>
            ) : null}
            {lines.map(({ line, words }) => (
              <li key={line}>
                <DrillLink
                  href={`/today/people?group=${line}`}
                  data-slot="today-attendance-line"
                  data-bucket={line}
                  data-tone="danger"
                  className={cn(FOOTER_ROW, "text-danger")}
                >
                  <span aria-hidden className="bg-danger size-2 shrink-0 rounded-full" />
                  <span className="min-w-0 flex-1 break-words">{words}</span>
                  <ChevronRightIcon className="size-4 shrink-0" aria-hidden />
                </DrillLink>
              </li>
            ))}
            {late ? (
              <li>
                <DrillLink
                  href="/today/people"
                  data-slot="today-hours-line"
                  data-line="late"
                  data-tone="attention"
                  className={cn("pressable-row", FOOTER_ROW, "text-attention")}
                >
                  <span aria-hidden className="bg-attention size-2 shrink-0 rounded-full" />
                  <span className="min-w-0 flex-1 break-words">{late}</span>
                  <ChevronRightIcon className="size-4 shrink-0" aria-hidden />
                </DrillLink>
              </li>
            ) : null}
            {afterEnd ? (
              <li>
                <DrillLink
                  href="/today/people"
                  data-slot="today-hours-line"
                  data-line="after_end"
                  data-tone="neutral"
                  className={cn(FOOTER_ROW, "text-muted-foreground")}
                >
                  <span aria-hidden className="bg-neutral size-2 shrink-0 rounded-full" />
                  <span className="min-w-0 flex-1 break-words">{afterEnd}</span>
                  <ChevronRightIcon className="size-4 shrink-0" aria-hidden />
                </DrillLink>
              </li>
            ) : null}
          </ul>
        ) : null}
      </div>
    </section>
  );
}

/** One footer row inside the attendance card: 48 px, a dot, the words, ›. */
const FOOTER_ROW =
  "pressable-row focus-visible:ring-ring flex min-h-12 min-w-0 items-center gap-2 px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset";

/**
 * The people board under the card: everyone expected today, each exactly once, in the order the
 * Owner acts on them (waiting, not chosen yet, present, on leave, then absent), by name within
 * each. A row opens that person's
 * leave requests (`/people/[id]/leave`, with Attendance a tab away, 3.4), a real drill-down
 * (ARCHITECTURE §14.2 b).
 */
export function PeopleBoard({
  summary,
  empty,
  hours,
  workEnd,
}: {
  summary: TodaySummary;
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
  if (summary.board.length === 0) {
    return (
      <p data-slot="people-board-empty" className="text-muted-foreground mb-4 text-sm">
        {empty ??
          (summary.isDayOff ? "Nobody has come in on this day off." : "Nobody to show yet.")}
      </p>
    );
  }
  return (
    <div data-slot="people-board" className="mb-4 flex flex-col gap-4">
      {summary.board.map(({ bucket, people }) => (
        <section key={bucket} aria-labelledby={`board-${bucket}`}>
          <h2 id={`board-${bucket}`} className="text-muted-foreground mb-2 text-sm font-medium">
            {TODAY_BUCKET_LABELS[bucket]} <span className="tabular-nums">{people.length}</span>
          </h2>
          <ul className="border-border divide-border bg-card shadow-raised divide-y rounded-lg border">
            {people.map((person) => {
              const own = hours?.[person.memberId];
              const extra = boardHoursDetail(own);
              const detail = boardDetail(person);
              return (
                <li key={person.memberId} className="flex items-center">
                  <DrillLink
                    href={`/people/${person.memberId}/leave`}
                    data-slot="board-row"
                    className={cn(
                      "focus-visible:ring-ring active:bg-muted/60 flex min-w-0 flex-1 flex-wrap items-center gap-3 outline-none focus-visible:ring-2",
                      CARD_ROW_MIN_H,
                      CARD_ROW_PADDING,
                    )}
                  >
                    <span className={cn("flex flex-col gap-0.5", CARD_ROW_TITLE)}>
                      <span className="truncate font-medium">{person.name}</span>
                      <span className="text-muted-foreground truncate text-xs">
                        {extra ? (detail ? `${detail} · ${extra}` : extra) : detail}
                      </span>
                    </span>
                    <StatusDot
                      status={BUCKET_DOT[bucket]}
                      label={boardStatus(person, bucket)}
                      className={CARD_ROW_TRAILING}
                    />
                    <ChevronRightIcon
                      className="text-muted-foreground size-4 shrink-0"
                      aria-hidden
                    />
                  </DrillLink>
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
          </ul>
        </section>
      ))}
    </div>
  );
}

/**
 * The Owner's attendance card while Today loads (v3.2.1, §14.1): the heading with "Everyone ›",
 * then the card with the three big numbers (`TODAY_GRID`: a dot and number over a label), the
 * same heights as the card. Its footer rows show only above zero, so none is traced.
 */
export function TodayCardSkeleton() {
  return (
    <div
      aria-hidden
      data-slot="loading-today-card"
      className="@container flex min-w-0 flex-col gap-2"
    >
      <div className="flex min-h-5 items-center justify-between">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-4 w-20" />
      </div>
      <div className="border-border bg-card shadow-raised overflow-hidden rounded-lg border">
        <div className={TODAY_GRID}>
          {[0, 1, 2].map((cell) => (
            <div key={cell} className={COUNT_CELL}>
              <div className="flex h-8 items-center gap-1.5">
                <Skeleton className="size-2 rounded-full" />
                <Skeleton className="h-7 w-7" />
              </div>
              <div className="flex h-5 items-center">
                <Skeleton className="h-3.5 w-16 max-w-full" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * The card and the board while `/today` loads: the same boxes, rows and counts. Each bar sits in
 * the line box of the text it stands for (the card's title and a bucket heading `text-sm`, 20px;
 * a count `text-2xl`, 32px, over its `text-xs` label, 16px), so nothing moves when they arrive.
 */
export function TodayBoardSkeleton() {
  return (
    <div aria-hidden data-slot="loading-today-board">
      <div className="border-border bg-card mb-4 flex flex-col gap-3 rounded-lg border p-4">
        <div className="flex h-5 items-center">
          <Skeleton className="h-4 w-36" />
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {TODAY_BUCKETS.map((bucket) => (
            <div key={bucket} className="flex flex-col">
              <div className="flex h-8 items-center">
                <Skeleton className="h-7 w-8" />
              </div>
              <div className="flex h-4 items-center">
                <Skeleton className="h-3 w-24" />
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="mb-2 flex h-5 items-center">
        <Skeleton className="h-3.5 w-36" />
      </div>
      <ul className="border-border divide-border bg-card mb-4 divide-y rounded-lg border">
        {[0, 1, 2].map((i) => (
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
    </div>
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
