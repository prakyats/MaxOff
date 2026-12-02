import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { type StageFact, stageWords } from "../domain/owner-reports";
import {
  barShare,
  otherWords,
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
import { CARD_CLASS } from "./owner-reports";

/**
 * Where work is stuck (v3.3): three cards of rows, each row a name over a muted line, a mini bar
 * and a value (the visual language of the Reports samples). Red and amber only on Stuck now, where
 * they mean "waiting too long" (ADR-0015: red never decorative); every other bar is neutral. Server
 * components; each card has a skeleton built from the same classes, so nothing moves on arrival.
 */

/** A row's three columns: the words, the bar, the value (44 px tall at least, §14.1). */
const ROW_CLASS =
  "grid min-h-12 grid-cols-[minmax(0,1fr)_minmax(0,3.5rem)_auto] items-center gap-3 px-1 py-1.5 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,6rem)_auto]";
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

function Bar({ share, tone }: { share: number; tone: keyof typeof BAR_TONE }) {
  return (
    <span aria-hidden className="bg-muted flex h-1.5 overflow-hidden rounded-full">
      <span className={cn("h-full rounded-full", BAR_TONE[tone])} style={{ width: `${share}%` }} />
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

function CardHeading({ id, title, aside }: { id: string; title: string; aside?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2 id={id} className="flex h-5 items-center text-sm font-semibold">
        {title}
      </h2>
      {aside ? <span className={NOTE_CLASS}>{aside}</span> : null}
    </div>
  );
}

// Stuck now ---------------------------------------------------------------------------------------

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
export function StuckNow({ items, viewerId }: { items: readonly StuckItem[]; viewerId: string }) {
  if (items.length === 0) {
    return (
      <section
        aria-labelledby="stuck-now-title"
        className={CARD_CLASS}
        data-tone="none"
        data-slot="stuck-now"
      >
        <CardHeading id="stuck-now-title" title="Stuck now" />
        <QuietLine slot="stuck-none">Nothing waiting more than 3 days.</QuietLine>
      </section>
    );
  }
  const longest = items[0]?.waitingDays ?? 0;
  // The edge takes the worst row's tone: red only when something has waited 5 days or more.
  const edge = stuckTone(longest) === "red" ? "border-l-danger" : "border-l-attention";
  return (
    <section
      aria-labelledby="stuck-now-title"
      className={cn(CARD_CLASS, "border-l-4", edge)}
      data-tone={stuckTone(longest)}
      data-slot="stuck-now"
    >
      <CardHeading id="stuck-now-title" title={`Stuck now · ${stuckCount(items.length)}`} />
      <ul className={LIST_CLASS}>
        {items.map((item) => {
          const tone = stuckTone(item.waitingDays);
          return (
            <li key={item.itemId} data-slot="stuck-row" data-tone={tone}>
              <DrillLink href={stuckHref(item)} className={LINK_ROW_CLASS}>
                <Words
                  title={`${item.clientName} · ${item.itemTitle}`}
                  line={stuckWhere(item, viewerId)}
                />
                <Bar share={barShare(item.waitingDays, longest)} tone={tone} />
                <span
                  className={cn(
                    "text-right text-xs whitespace-nowrap tabular-nums",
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
      <p className={NOTE_CLASS}>
        Open deliverables whose next stage has waited more than 3 days. Amber from 3 days, red from
        5.
      </p>
    </section>
  );
}

// Slowest steps -----------------------------------------------------------------------------------

function StepRow({ fact, longest }: { fact: StageFact; longest: number }) {
  return (
    <li className={ROW_CLASS} data-slot="slow-step" data-stage={fact.stageKey}>
      <Words title={fact.stageName} line={stepWords(fact)} />
      <Bar share={barShare(fact.medianDays, longest)} tone="calm" />
      <span className="text-right text-xs whitespace-nowrap tabular-nums">
        {shortDays(fact.medianDays)} typical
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
  const longest = steps[0]?.medianDays ?? 0;
  return (
    <details className="group border-border border-t" data-slot={slot}>
      <summary className="focus-visible:ring-ring text-muted-foreground flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-sm px-1 text-sm outline-none focus-visible:ring-2 [&::-webkit-details-marker]:hidden">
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
  const longest = slowest[0]?.medianDays ?? 0;
  return (
    <section aria-labelledby="slowest-steps-title" className={CARD_CLASS} data-slot="slowest-steps">
      <CardHeading
        id="slowest-steps-title"
        title={`Slowest steps · ${periodLabel}`}
        aside="done 3+ times"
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
      <CardHeading id="project-stages-title" title={`Projects · ${periodLabel}`} />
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
                <Words title={row.project.projectName} line={projectWords(row)} />
                <Bar share={barShare(row.slowest.medianDays, longest)} tone="calm" />
                <span className="text-right text-xs whitespace-nowrap tabular-nums">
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
      <p className={NOTE_CLASS}>
        Each project&apos;s slowest stage. Tap a project for all its stages.
      </p>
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
}: {
  rows: number;
  note?: boolean;
  folded?: number;
}) {
  return (
    <div className={CARD_CLASS} aria-hidden data-slot="stuck-card-skeleton">
      <span className="flex h-5 items-center">
        <Skeleton className="h-4 w-36" />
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
            <Skeleton className="h-1.5 w-full max-w-full rounded-full" />
            <Skeleton className="ml-auto h-3 w-14" />
          </span>
        ))}
      </span>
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
