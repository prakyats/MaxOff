import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import Link from "next/link";

import { type StageFact, stageWords } from "../domain/owner-reports";
import {
  AGE_LABELS,
  ageBuckets,
  barShare,
  otherWords,
  stageStuck,
  stuckByAdmin,
  tomorrowWords,
  type WaitingStage,
  type ProjectRow,
  projectWords,
  quickWords,
  shortDays,
  stepWords,
  type StuckItem,
  stuckCount,
  stuckHref,
  stuckTone,
  stuckWhere,
  waitingWords,
} from "../domain/stuck";
import { GhostWords } from "./glance";
import { CARD_CLASS } from "./owner-reports";

/**
 * Where work is stuck (v3.3): three cards of rows, each row a name over a muted line, a mini bar
 * and a value (the visual language of the Reports samples). Red and amber only on Stuck now, where
 * they mean "waiting too long" (ADR-0015: red never decorative); every other bar is neutral. Server
 * components; each card has a skeleton built from the same classes, so nothing moves on arrival.
 */

/**
 * A row (locked drawing, owner 8 Dec 2026): on a laptop the words, a wide bar in the middle and
 * the value on the right; on a phone the words and the value, the bar under them across the row.
 * 44 px tall at least (§14.1). The bar and the value place themselves (`BAR_CELL`, `VALUE_CELL`).
 */
const ROW_CLASS =
  "grid min-h-12 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-1 py-2 text-sm md:grid-cols-[minmax(0,16.25rem)_minmax(0,1fr)_6.875rem]";
/** Two cards side by side on a laptop (Open work by stage): a narrower name column. */
const HALF_ROW_CLASS =
  "grid min-h-12 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-1 py-2 text-sm md:grid-cols-[minmax(0,9.375rem)_minmax(0,1fr)_auto]";
const BAR_CELL = "col-span-2 row-start-2 md:col-span-1 md:col-start-2 md:row-start-1";
const VALUE_CELL = "col-start-2 row-start-1 text-right md:col-start-3";
const LINK_ROW_CLASS = `${ROW_CLASS} focus-visible:ring-ring rounded-sm outline-none focus-visible:ring-2`;
const LIST_CLASS = "divide-border flex flex-col divide-y";
const NOTE_CLASS = "text-muted-foreground text-xs";

const BAR_TONE = {
  red: "bg-danger",
  amber: "bg-attention",
  calm: "bg-muted-foreground/40",
} as const;
const VALUE_TONE = {
  red: "text-danger font-semibold",
  amber: "text-attention font-semibold",
  calm: "",
} as const;

function Bar({
  share,
  tone,
  mark,
}: {
  share: number;
  tone: keyof typeof BAR_TONE;
  /** v3.10: the longest time as a mark on the same scale (Slowest steps). */
  mark?: number;
}) {
  return (
    <span aria-hidden className={cn("bg-muted relative flex h-1.5 rounded-full", BAR_CELL)}>
      <span className={cn("h-full rounded-full", BAR_TONE[tone])} style={{ width: `${share}%` }} />
      {mark !== undefined ? (
        <span
          className="bg-foreground absolute -top-1 h-3.5 w-0.5 rounded-full"
          style={{ left: `calc(${mark}% - 1px)` }}
          data-slot="longest-mark"
        />
      ) : null}
    </span>
  );
}

function Words({ title, line }: { title: string; line: string }) {
  return (
    <span className="flex min-w-0 flex-col">
      {/* `title`: a long name truncates on a phone; the whole line stays reachable. */}
      <span className="truncate font-medium" title={title}>
        {title}
      </span>
      <span className="text-muted-foreground truncate text-xs" title={line}>
        {line}
      </span>
    </span>
  );
}

function CardHeading({
  id,
  title,
  aside,
  oneLine = false,
}: {
  id: string;
  title: string;
  aside?: ReactNode;
  /** Stuck now: from `md` the aside (Who to ask) shares the title's line and never wraps below it. */
  oneLine?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1",
        oneLine && "md:flex-nowrap",
      )}
    >
      <h2
        id={id}
        className={cn("flex h-5 items-center text-sm font-semibold", oneLine && "md:shrink-0")}
      >
        {title}
      </h2>
      {aside ? (
        <div
          className={cn(NOTE_CLASS, oneLine && "hidden min-w-0 md:flex md:flex-1 md:justify-end")}
        >
          {aside}
        </div>
      ) : null}
    </div>
  );
}

// Stuck now ---------------------------------------------------------------------------------------

/** Stuck now's rows on a phone before "+ n more" (owner decision, 8 Dec 2026). */
const PHONE_ROWS = 4;

/**
 * A card's one quiet line in place of its rows (nothing waits, nothing was ticked): a row's height,
 * so the card is the size of its skeleton's (a heading and one row) and nothing moves on arrival.
 */
function QuietLine({ children, slot }: { children: ReactNode; slot: string }) {
  return (
    <p
      className="text-muted-foreground flex min-h-12 items-center px-1 py-1.5 text-sm"
      data-slot={slot}
    >
      {children}
    </p>
  );
}

/**
 * Open deliverables waiting more than 3 days at their next stage, oldest first; tap opens one.
 * With none, a neutral card (no coloured edge) says so in one quiet line, the size of the
 * skeleton's first card.
 */
export function StuckNow({
  items,
  viewerId,
  admins = [],
}: {
  items: readonly StuckItem[];
  viewerId: string;
  /** Every active Admin, so the header names those with nothing stuck too ("Kiran 0"). */
  admins?: readonly { id: string; name: string }[];
}) {
  if (items.length === 0) {
    return (
      <section
        aria-labelledby="stuck-now-title"
        className={CARD_CLASS}
        data-tone="none"
        data-slot="stuck-now"
      >
        <CardHeading
          id="stuck-now-title"
          title="Stuck now"
          oneLine
          aside={<StuckSplit items={items} viewerId={viewerId} admins={admins} place="header" />}
        />
        <QuietLine slot="stuck-none">Nothing waiting more than 3 days.</QuietLine>
        <StuckSplit items={items} viewerId={viewerId} admins={admins} place="rows" />
      </section>
    );
  }
  const longest = items[0]?.waitingDays ?? 0;
  const more = Math.max(0, items.length - PHONE_ROWS);
  // The edge takes the worst row's tone: red only when something has waited 5 days or more.
  const edge = stuckTone(longest) === "red" ? "border-l-danger" : "border-l-attention";
  return (
    <section
      aria-labelledby="stuck-now-title"
      className={cn(CARD_CLASS, "group/stuck border-l-4", edge)}
      data-tone={stuckTone(longest)}
      data-slot="stuck-now"
    >
      <CardHeading
        id="stuck-now-title"
        title={`Stuck now · ${stuckCount(items.length)}`}
        oneLine
        aside={<StuckSplit items={items} viewerId={viewerId} admins={admins} place="header" />}
      />
      {/* Owner decision (8 Dec 2026): on a phone the 4 oldest, then "+ n more ›", which shows the
          rest in place (a checkbox: a view control, no history, no script); a laptop shows all. */}
      {more > 0 ? (
        <input
          type="checkbox"
          id="stuck-more"
          data-more=""
          className="peer sr-only md:hidden"
          aria-label={`Show ${more} more`}
        />
      ) : null}
      <ul className={LIST_CLASS}>
        {items.map((item, index) => {
          const tone = stuckTone(item.waitingDays);
          return (
            <li
              key={item.itemId}
              data-slot="stuck-row"
              data-tone={tone}
              className={
                index >= PHONE_ROWS
                  ? "max-md:hidden max-md:group-has-[input[data-more]:checked]/stuck:block"
                  : undefined
              }
            >
              <DrillLink href={stuckHref(item)} className={LINK_ROW_CLASS}>
                <Words
                  title={`${item.clientName} · ${item.itemTitle}`}
                  line={stuckWhere(item, viewerId)}
                />
                <Bar share={barShare(item.waitingDays, longest)} tone={tone} />
                <span
                  className={cn(
                    VALUE_CELL,
                    "text-sm font-medium whitespace-nowrap tabular-nums",
                    VALUE_TONE[tone],
                  )}
                >
                  {waitingWords(item.waitingDays)}
                </span>
              </DrillLink>
            </li>
          );
        })}
      </ul>
      {more > 0 ? (
        <label
          htmlFor="stuck-more"
          data-slot="stuck-more"
          className="pressable text-foreground border-border peer-focus-visible:ring-ring flex min-h-11 cursor-pointer items-center gap-1 border-t px-1 text-sm font-medium group-has-[input[data-more]:checked]/stuck:hidden peer-focus-visible:ring-2 md:hidden"
        >
          + {more} more
          <span aria-hidden>›</span>
        </label>
      ) : null}
      <StuckSplit items={items} viewerId={viewerId} admins={admins} place="rows" />
      <p className={NOTE_CLASS}>
        Open deliverables whose next stage has waited more than 3 days. Amber over 3 days, red from
        5.
      </p>
    </section>
  );
}

/**
 * "Who to ask: Lata 3 · Yours 1 · Kiran 0", each opening that Admin's card on Client work · By
 * Admin. A line of its own under the rows: it wraps with many Admins, and nothing above it moves.
 */
function StuckSplit({
  items,
  viewerId,
  admins,
  place,
}: {
  items: readonly StuckItem[];
  viewerId: string;
  admins: readonly { id: string; name: string }[];
  /**
   * Owner, 10 Dec 2026: in the card's header on a laptop (as drawn, no label), under the rows on a
   * phone (the header has no room for 44 px targets there).
   */
  place: "header" | "rows";
}) {
  const groups = stuckByAdmin(items, viewerId, admins);
  return (
    <p
      className={cn(
        // No gap between entries: each name's own 4 px padding sits either side of the "·", so
        // the dot is evenly spaced (owner's laptop walk, 10 Dec 2026).
        "text-muted-foreground flex flex-wrap items-center text-xs",
        place === "rows"
          ? "border-border border-t pt-1 md:hidden"
          : // One line in the header whatever the number of Admins (it scrolls sideways when they
            // do not fit), so the rows under it never move: 44 px tall for the targets, the -my-3
            // keeping the heading's own 20 px line. Right-aligned by the first entry's auto margin,
            // not justify-end, which would push an overflow off the left edge, out of reach.
            "-my-3 hidden h-11 [scrollbar-width:none] flex-nowrap overflow-x-auto overscroll-x-contain whitespace-nowrap md:flex [&::-webkit-scrollbar]:hidden",
      )}
      data-slot="stuck-by-admin"
      data-place={place}
      // The header line scrolls sideways when its names overflow: the app's sideways-scroll strip
      // (ARCHITECTURE §14.1, the task page's views), which must fit and clip itself.
      data-scroll-x={place === "header" ? "" : undefined}
    >
      {place === "rows" ? (
        <span className="text-foreground mr-1 font-medium">Who to ask</span>
      ) : null}
      {groups.map((group, index) => (
        <span
          key={group.key}
          className={cn("inline-flex items-center", place === "header" && index === 0 && "ml-auto")}
        >
          {index > 0 ? <span aria-hidden>·</span> : null}
          <Link
            href={group.href}
            className="pressable focus-visible:ring-ring hover:text-foreground inline-flex h-11 items-center rounded-sm px-1 underline-offset-2 outline-none hover:underline focus-visible:ring-2"
            data-slot="stuck-admin"
          >
            {group.label} {group.count}
          </Link>
        </span>
      ))}
    </p>
  );
}

// Waiting by age · Open work by stage (v3.10) -----------------------------------------------------

const AGE_TONE = ["calm", "calm", "calm", "amber", "red"] as const;
const AGE_FILL = {
  calm: "bg-muted-foreground/40",
  amber: "bg-attention",
  red: "bg-danger",
} as const;
const AGE_VALUE = { calm: "", amber: "text-attention", red: "text-danger" } as const;

/** The two v3.10 cards' row: side by side on a laptop, one under the other on a phone. */
export const WAITING_GRID_CLASS = "grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2";

/**
 * Every open deliverable waiting at a stage now, in five half-open buckets: under 1 day, 1 to under
 * 2, 2 to 3, over 3 to under 5 (stuck, amber) and 5 or more (stuck, red). The two stuck buckets add
 * up to Stuck now's count and the landing's. Under it, how many reach 3 days tomorrow.
 */
export function WaitingByAge({ stages }: { stages: readonly WaitingStage[] }) {
  const { buckets, open } = ageBuckets(stages);
  const highest = Math.max(1, ...buckets);
  const next = tomorrowWords(buckets);
  return (
    <section aria-labelledby="waiting-age-title" className={CARD_CLASS} data-slot="waiting-by-age">
      <CardHeading
        id="waiting-age-title"
        title="Waiting by age"
        aside={`${open} open ${open === 1 ? "deliverable" : "deliverables"}`}
      />
      <ol
        className="grid h-36 grid-cols-5 items-end gap-2"
        aria-label={AGE_LABELS.map((label, index) => `${label}: ${buckets[index]}`).join(", ")}
      >
        {buckets.map((count, index) => {
          const tone = AGE_TONE[index] ?? "calm";
          return (
            <li
              key={AGE_LABELS[index]}
              className="flex h-full min-w-0 flex-col items-center justify-end gap-1"
              data-slot="age-bucket"
              data-count={count}
            >
              <span className={cn("text-sm font-semibold tabular-nums", AGE_VALUE[tone])}>
                {count}
              </span>
              <span
                aria-hidden
                className={cn("w-full max-w-10 rounded-t-sm", AGE_FILL[tone])}
                style={{ height: `${Math.max(count > 0 ? 4 : 1, (count / highest) * 100)}%` }}
              />
              <span className="text-muted-foreground text-center text-xs leading-tight">
                {AGE_LABELS[index]}
              </span>
            </li>
          );
        })}
      </ol>
      <p className={cn(NOTE_CLASS, !next.quiet && "text-foreground")} data-slot="waiting-tomorrow">
        {next.text}
      </p>
    </section>
  );
}

/** How many open deliverables sit at each stage now, the most first, with the stuck share. */
export function OpenByStage({ stages }: { stages: readonly WaitingStage[] }) {
  const most = stages[0]?.open ?? 0;
  return (
    <section aria-labelledby="open-stage-title" className={CARD_CLASS} data-slot="open-by-stage">
      <CardHeading id="open-stage-title" title="Open work by stage" aside="now" />
      {stages.length === 0 ? (
        <QuietLine slot="open-stage-none">No open deliverable is waiting at a stage.</QuietLine>
      ) : (
        <ul className={LIST_CLASS}>
          {stages.map((stage) => {
            const stuck = stageStuck(stage);
            return (
              <li
                key={stage.stageName}
                className={HALF_ROW_CLASS}
                data-slot="open-stage"
                data-stuck={stuck}
              >
                <span className="truncate font-medium" title={stage.stageName}>
                  {stage.stageName}
                </span>
                <Bar share={barShare(stage.open, most)} tone="calm" />
                <span
                  className={cn(VALUE_CELL, "text-sm font-medium whitespace-nowrap tabular-nums")}
                >
                  {stage.open}
                  {stuck > 0 ? <span className="text-attention"> · {stuck} stuck</span> : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** The two cards while they load, traced: headings, the five bars' box and the note; four rows. */
export function WaitingCardsSkeleton() {
  return (
    <div className={WAITING_GRID_CLASS} aria-hidden data-slot="waiting-skeleton">
      <div className={CARD_CLASS}>
        <span className="flex h-5 items-center">
          <Skeleton className="h-4 w-32" />
        </span>
        <span className="grid h-36 grid-cols-5 items-end gap-2">
          {[40, 70, 55, 25, 10].map((height, index) => (
            <span key={index} className="flex h-full flex-col items-center justify-end gap-1">
              <Skeleton className="h-5 w-5" />
              <Skeleton className="w-full max-w-10" style={{ height: `${height}%` }} />
              <Skeleton className="h-3 w-8" />
            </span>
          ))}
        </span>
        <span className="flex h-4 items-center">
          <Skeleton className="h-3 w-52 max-w-full" />
        </span>
      </div>
      <div className={CARD_CLASS}>
        <span className="flex h-5 items-center">
          <Skeleton className="h-4 w-36" />
        </span>
        <span className={LIST_CLASS}>
          {[0, 1, 2, 3].map((row) => (
            <span key={row} className={HALF_ROW_CLASS}>
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className={cn("h-1.5 w-full", BAR_CELL)} />
              <Skeleton className={cn("ml-auto h-3.5 w-10", VALUE_CELL)} />
            </span>
          ))}
        </span>
      </div>
    </div>
  );
}

// Slowest steps -----------------------------------------------------------------------------------

function StepRow({ fact, longest }: { fact: StageFact; longest: number }) {
  // v3.10: one scale for the list (its longest time): the bar is the typical time, the mark the
  // longest.
  return (
    <li className={ROW_CLASS} data-slot="slow-step" data-stage={fact.stageKey}>
      <Words title={fact.stageName} line={stepWords(fact)} />
      <Bar
        share={barShare(fact.medianDays, longest)}
        tone="calm"
        mark={barShare(fact.longestDays, longest)}
      />
      <span className={cn(VALUE_CELL, "text-sm font-medium whitespace-nowrap tabular-nums")}>
        {shortDays(fact.medianDays)}
      </span>
    </li>
  );
}

/** A folded line ("2 slow steps done only once ›") over the steps it stands for. */
function Folded({
  label,
  steps,
  slot,
}: {
  label: string;
  steps: readonly StageFact[];
  slot: string;
}) {
  if (steps.length === 0) return null;
  const longest = Math.max(0, ...steps.map((fact) => fact.longestDays));
  return (
    <details className="group border-border border-t" data-slot={slot}>
      <summary className="focus-visible:ring-ring flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-sm px-1 text-sm font-semibold outline-none focus-visible:ring-2 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">{label}</span>
        <span aria-hidden className="transition-transform group-open:rotate-90">
          ›
        </span>
      </summary>
      <ul className={LIST_CLASS}>
        {steps.map((fact) => (
          <StepRow key={fact.stageKey} fact={fact} longest={longest} />
        ))}
      </ul>
    </details>
  );
}

/** The period's slow steps (done 3+ times, a day or more), then the two folded lines. */
export function SlowestSteps({
  periodLabel,
  slowest,
  other,
  quick,
}: {
  periodLabel: string;
  slowest: readonly StageFact[];
  other: readonly StageFact[];
  quick: readonly StageFact[];
}) {
  const longest = Math.max(0, ...slowest.map((fact) => fact.longestDays));
  return (
    <section aria-labelledby="slowest-steps-title" className={CARD_CLASS} data-slot="slowest-steps">
      <CardHeading
        id="slowest-steps-title"
        title={`Slowest steps · ${periodLabel}`}
        aside="bar = typical · mark = longest"
      />
      {slowest.length > 0 ? (
        <ul className={LIST_CLASS}>
          {slowest.map((fact) => (
            <StepRow key={fact.stageKey} fact={fact} longest={longest} />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm" data-slot="slowest-steps-none">
          No step was done 3 or more times with a typical time of a day or more.
        </p>
      )}
      <div className="flex flex-col">
        <Folded label={otherWords(other)} steps={other} slot="steps-other" />
        <Folded label={quickWords(quick)} steps={quick} slot="steps-quick" />
      </div>
    </section>
  );
}

// Projects ----------------------------------------------------------------------------------------

/**
 * One row per project with its slowest stage; a tap unfolds the project's full stage list (each
 * stage's median, longest and count, slowest first: the old per-project card). In place, so the
 * period's one read serves it and no history entry is added (ARCHITECTURE §14.2: a disclosure is
 * not a layer).
 */
export function ProjectStages({
  periodLabel,
  rows,
}: {
  periodLabel: string;
  rows: readonly ProjectRow[];
}) {
  const longest = rows[0]?.slowest.medianDays ?? 0;
  return (
    <section
      aria-labelledby="project-stages-title"
      className={CARD_CLASS}
      data-slot="project-stages"
    >
      <CardHeading
        id="project-stages-title"
        title={`Projects · ${periodLabel}`}
        aside="each project's slowest stage"
      />
      <ul className={LIST_CLASS}>
        {rows.map((row) => (
          <li key={row.project.projectId} data-slot="project-stage-row">
            <details className="group">
              <summary
                className={cn(
                  LINK_ROW_CLASS,
                  "cursor-pointer list-none [&::-webkit-details-marker]:hidden",
                )}
              >
                <Words
                  title={`${row.project.clientName} · ${row.project.projectName}`}
                  line={projectWords(row)}
                />
                <Bar share={barShare(row.slowest.medianDays, longest)} tone="calm" />
                <span
                  className={cn(VALUE_CELL, "text-sm font-medium whitespace-nowrap tabular-nums")}
                >
                  {shortDays(row.slowest.medianDays)}
                </span>
              </summary>
              <ul className="flex flex-col gap-2 px-1 pt-1 pb-3" data-slot="project-stage-list">
                {row.project.stages.map((stage) => (
                  <li
                    key={stage.stageKey}
                    className="flex min-w-0 flex-col"
                    data-slot="stage-row"
                    data-stage={stage.stageKey}
                  >
                    <span className="truncate text-sm font-medium">{stage.stageName}</span>
                    <span className="text-muted-foreground text-sm tabular-nums">
                      {stageWords(stage)}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * A period with no stage ticked: the Slowest steps and Projects cards keep their place, each with
 * its heading and one quiet line, so the screen has the shape its skeleton promised.
 */
export function NoTicksCards({ periodLabel }: { periodLabel: string }) {
  return (
    <>
      <section
        aria-labelledby="slowest-steps-title"
        className={CARD_CLASS}
        data-slot="slowest-steps"
      >
        <CardHeading id="slowest-steps-title" title={`Slowest steps · ${periodLabel}`} />
        <QuietLine slot="stages-empty">No deliverable stage was ticked in this period.</QuietLine>
      </section>
      <section
        aria-labelledby="project-stages-title"
        className={CARD_CLASS}
        data-slot="project-stages"
      >
        <CardHeading id="project-stages-title" title={`Projects · ${periodLabel}`} />
        <QuietLine slot="projects-empty">No project has a stage ticked in this period.</QuietLine>
      </section>
    </>
  );
}

// Skeletons ---------------------------------------------------------------------------------------

/** A card of rows while it loads: its heading, then rows of the same height and columns. */
export function StuckCardSkeleton({
  rows,
  note = false,
  folded = 0,
  tall = false,
  aside,
}: {
  rows: number;
  note?: boolean;
  folded?: number;
  /** Stuck now's "Who to ask" line under its rows (v3.10). */
  tall?: boolean;
  /** The heading's right-hand words, traced unseen (they wrap under the title on a phone). */
  aside?: string;
}) {
  return (
    <div className={CARD_CLASS} aria-hidden data-slot="stuck-card-skeleton">
      <span className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="flex h-5 items-center">
          <Skeleton className="h-4 w-36" />
        </span>
        {aside ? (
          <span className={NOTE_CLASS}>
            <GhostWords text={aside} />
          </span>
        ) : null}
      </span>
      <span className={LIST_CLASS}>
        {Array.from({ length: rows }, (_, index) => (
          <span key={index} className={ROW_CLASS} data-slot="stuck-skeleton-row">
            <span className="flex min-w-0 flex-col">
              <span className="flex h-5 items-center">
                <Skeleton className="h-3.5 w-40 max-w-full" />
              </span>
              <span className="flex h-4 items-center">
                <Skeleton className="h-3 w-28 max-w-full" />
              </span>
            </span>
            <Skeleton className={cn("h-1.5 w-full max-w-full rounded-full", BAR_CELL)} />
            <Skeleton className={cn("ml-auto h-3.5 w-14", VALUE_CELL)} />
          </span>
        ))}
      </span>
      {tall ? (
        // Who to ask: under the rows on a phone; in the header (its own line height) on a laptop.
        <span className="border-border flex h-12 items-center gap-2 border-t pt-1 md:hidden">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-3 w-40 max-w-full" />
        </span>
      ) : null}
      {folded > 0 ? (
        <span className="flex flex-col">
          {Array.from({ length: folded }, (_, index) => (
            <span key={index} className="border-border flex min-h-11 items-center border-t px-1">
              <Skeleton className="h-3.5 w-56 max-w-full" />
            </span>
          ))}
        </span>
      ) : null}
      {note ? (
        <span className="flex h-4 items-center">
          <Skeleton className="h-3 w-64 max-w-full" />
        </span>
      ) : null}
    </div>
  );
}
