"use client";

import { ChevronRight } from "lucide-react";
import { useState, useTransition } from "react";

import { cn } from "@/core/lib/utils";
import { closeOverlaysThen } from "@/core/ui/overlay/overlay-history";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { Button } from "@/core/ui/primitives/button";
import { DateInput } from "@/core/ui/primitives/date-time-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/core/ui/primitives/dialog";
import { Label } from "@/core/ui/primitives/label";

import { readClientDeliverables } from "../actions/client-deliverables";
import {
  boardBar,
  type ClientSummary,
  openCount,
  outsideWords,
  type ProjectPart,
  projectKindWords,
  rowKey,
  sentBackWords,
  stuckHereWords,
} from "../domain/owner-reports";
import {
  clippedWords,
  monthOf,
  nextPeriod,
  OWNER_CUSTOM_MAX_DAYS,
  parsePeriod,
  type Period,
  summaryPeriodLabel,
  periodPhrase,
  previousPeriod,
} from "../domain/work-report";
import { DoneRing, PartCounts, PartsBar, partsLabel, TONE_TEXT } from "./glance";
import {
  FOOT_ROW_CLASS,
  PROJECT_ROW_CLASS,
  RANGE_LINK_CLASS,
  SummaryBodySkeleton,
  SummaryFrame,
  SummaryMoreSkeleton,
  SUMMARY_BODY_CLASS,
  SummaryPager,
} from "./client-deliverables-view";

/**
 * The Owner's Deliverables summary on a client's Overview (owner 30 Nov 2026; v3.9 as locked on
 * 3 Dec, `docs/design/reports-final-locked.html` page 4). It opens on this month, read on the
 * server; the month arrows and "Custom range" (a sheet with From and To: back closes it) are view
 * controls that read the new period here (`readClientDeliverables`), so the page never reloads and
 * history never grows (§14.2 d). Every period draws the same card: the ring, its four counts and
 * the bar, overdue from outside the period, one row per project, then what is stuck here now and
 * how often work was sent back (it opens those send-backs in a sheet over the card), each with a
 * quiet line when there is nothing to say. Counts only,
 * never money.
 */
export function ClientDeliverablesSummary({
  clientId,
  today,
  initialPeriod,
  initial,
  onSentBack,
  stuckOpens = true,
}: {
  clientId: string;
  today: string;
  initialPeriod: Period;
  /**
   * v3.14: the stuck line opens Where work is stuck, the Owner's page (`reports.all`); for an
   * Admin's own client it is a line of words (an Admin never reaches that page).
   */
  stuckOpens?: boolean;
  /** The first period's figures, or null when that read failed. */
  initial: ClientSummary | null;
  /**
   * Opens the deliverables sent back in the period shown (the page's Sent back sheet, over the
   * card: the card keeps its period). Without it the line is plain text.
   */
  onSentBack?: (range: { from: string; to: string; phrase: string }) => void;
}) {
  const [period, setPeriod] = useState<Period>(initialPeriod);
  const [summary, setSummary] = useState<ClientSummary | null>(initial);
  const [failed, setFailed] = useState(initial === null);
  const [pending, startTransition] = useTransition();
  const [sheet, setSheet] = useState(false);

  const show = (next: Period) => {
    setPeriod(next);
    startTransition(async () => {
      const prior = previousPeriod(next);
      const result = await readClientDeliverables({
        clientId,
        from: next.from,
        to: next.to,
        prevFrom: prior.from,
        prevTo: prior.to,
      });
      if (result.ok && result.data) {
        setSummary(result.data);
        setFailed(false);
      } else {
        setFailed(true);
      }
    });
  };

  // The month arrows: a custom range steps to the month it starts in, then by month.
  const month = period.kind === "month" ? period : monthOf(period.from);
  const before = period.kind === "month" ? previousPeriod(month) : month;
  const after = period.kind === "month" ? nextPeriod(month, today) : null;
  const clipped = clippedWords(period, OWNER_CUSTOM_MAX_DAYS);

  return (
    <SummaryFrame
      busy={pending}
      action={
        // pending: none — a view control: it opens the range sheet, saves nothing.
        <button
          type="button"
          className={cn("pressable", RANGE_LINK_CLASS)}
          onClick={() => setSheet(true)}
          data-slot="summary-custom-open"
        >
          Custom range
        </button>
      }
    >
      <SummaryPager
        label={summaryPeriodLabel(period, today)}
        previousLabel="Previous month"
        nextLabel="Next month"
        onPrevious={() => show(before)}
        onNext={after ? () => show(after) : null}
      />
      {clipped ? (
        <p className="text-muted-foreground -mt-2 text-sm" role="status">
          {clipped}
        </p>
      ) : null}
      {pending ? (
        <>
          <SummaryBodySkeleton />
          <SummaryMoreSkeleton />
        </>
      ) : failed || summary === null ? (
        <div className="flex flex-wrap items-center gap-3" role="alert" data-slot="summary-error">
          <p className="text-sm">Couldn&apos;t load the summary.</p>
          {/* pending: the section's own skeleton shows while it reads again. */}
          <Button type="button" variant="secondary" onClick={() => show(period)}>
            Try again
          </Button>
        </div>
      ) : (
        <SummaryBody
          summary={summary}
          phrase={periodPhrase(period, today)}
          periodWords={summaryPeriodLabel(period, today)}
          clientId={clientId}
          stuckOpens={stuckOpens}
          onSentBack={
            onSentBack
              ? () =>
                  onSentBack({
                    from: period.from,
                    to: period.to,
                    phrase: periodPhrase(period, today),
                  })
              : null
          }
        />
      )}
      {sheet ? (
        <RangeSheet
          period={period}
          today={today}
          onClose={() => setSheet(false)}
          onShow={(next) => {
            // A view control inside a layer (§14.2 d): the sheet's entry is backed out first, so
            // Show and "This month" leave no history (owner's audit, 8 Dec 2026).
            closeOverlaysThen(() => {
              setSheet(false);
              show(next);
            });
          }}
        />
      ) : null}
    </SummaryFrame>
  );
}

/** "Custom range": From and To, Show; "This month" goes back to the months. Back closes it. */
function RangeSheet({
  period,
  today,
  onClose,
  onShow,
}: {
  period: Period;
  today: string;
  onClose: () => void;
  onShow: (next: Period) => void;
}) {
  const [from, setFrom] = useState(period.from);
  const [to, setTo] = useState(period.to > today ? today : period.to);
  const valid = from !== "" && to !== "" && from <= to;
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent data-slot="summary-custom-range">
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (valid) onShow(parsePeriod({ from, to }, today, OWNER_CUSTOM_MAX_DAYS, "month"));
          }}
        >
          <DialogHeader>
            <DialogTitle>Custom range</DialogTitle>
            <DialogDescription>
              Show this client&apos;s deliverables between two dates, up to a year.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-3">
            <div className="flex min-w-36 flex-1 flex-col gap-1.5">
              <Label htmlFor="summary-from">From</Label>
              <DateInput
                id="summary-from"
                value={from}
                max={today}
                onChange={(event) => setFrom(event.target.value)}
              />
            </div>
            <div className="flex min-w-36 flex-1 flex-col gap-1.5">
              <Label htmlFor="summary-to">To</Label>
              <DateInput
                id="summary-to"
                value={to}
                max={today}
                onChange={(event) => setTo(event.target.value)}
              />
            </div>
          </div>
          {!valid ? (
            <p className="text-muted-foreground text-sm">Choose a From on or before the To.</p>
          ) : null}
          <DialogFooter>
            {/* pending: none — view controls: they change what the summary shows, save nothing. */}
            <Button type="button" variant="secondary" onClick={() => onShow(monthOf(today))}>
              This month
            </Button>
            {/* pending: none (a view control: the card shows its own skeleton while it reads) */}
            <Button type="submit" variant="primary" disabled={!valid}>
              Show
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SummaryBody({
  summary,
  phrase,
  periodWords,
  clientId,
  onSentBack,
  stuckOpens,
}: {
  summary: ClientSummary;
  phrase: string;
  /** "December 2026": a repeating project's sub-line. */
  periodWords: string;
  clientId: string;
  onSentBack: (() => void) | null;
  stuckOpens: boolean;
}) {
  const facts = summary.client;
  const outside = outsideWords(facts);
  const stuck = stuckHereWords(facts);
  const sent = sentBackWords(facts.sentBack, phrase).text;
  return (
    <>
      {facts.planned === 0 ? (
        // Nothing planned: the sentence in the body's own height, so nothing below moves.
        <div className={cn(SUMMARY_BODY_CLASS, "justify-center")} data-slot="summary-empty">
          <p className="text-muted-foreground text-sm">No deliverables planned {phrase}.</p>
          {outside ? <OutsideLine words={outside} /> : null}
        </div>
      ) : (
        <div className={SUMMARY_BODY_CLASS}>
          {/* Reports at a glance (owner 1–2 Dec 2026): the ring, the four open parts as its key,
              and the bar of all five that adds up to the planned, as on the By Admin card. */}
          <div className="flex flex-wrap items-center gap-3 sm:gap-4" data-slot="summary-glance">
            <DoneRing done={facts.done} planned={facts.planned} />
            <PartCounts
              overdue={facts.overdue}
              noDate={facts.noDate}
              onTrack={facts.onTrack}
              held={facts.held}
              compact
            />
          </div>
          <PartsBar
            bar={boardBar(facts)}
            slot="summary-bar"
            label={`${facts.planned} planned: ${partsLabel(facts)}; ${openCount(facts)} not done`}
            className="h-3"
          />
          {outside ? <OutsideLine words={outside} /> : null}
        </div>
      )}
      <div className="flex flex-col">
        <h3 className="pb-1 text-sm font-semibold">By project</h3>
        {summary.projects.length === 0 ? (
          <p
            className={cn(FOOT_ROW_CLASS, "border-border text-muted-foreground border-t")}
            data-slot="summary-projects-empty"
          >
            No project has deliverables {phrase}
          </p>
        ) : (
          <ul className="border-border -mx-4 border-t" data-slot="summary-projects">
            {summary.projects.map((project) => (
              <ProjectRow
                key={project.projectId}
                project={project}
                clientId={clientId}
                periodWords={periodWords}
              />
            ))}
          </ul>
        )}
        {stuckOpens ? (
          <FootRow
            href="/reports/stages"
            text={stuck.text}
            quiet={stuck.quiet}
            to="Where work is stuck"
            short="Stuck"
            slot="summary-stuck"
          />
        ) : (
          <p
            data-slot="summary-stuck"
            className={cn(
              FOOT_ROW_CLASS,
              "border-border border-b",
              stuck.quiet ? "text-muted-foreground" : "font-medium",
            )}
          >
            {stuck.text}
          </p>
        )}
        {onSentBack ? (
          // pending: none — it opens the Sent back sheet over the card (a layer back closes); the
          // card keeps its period.
          <button
            type="button"
            data-slot="summary-sent-back"
            onClick={onSentBack}
            className={cn(
              FOOT_ROW_CLASS,
              "pressable-row focus-visible:ring-ring w-[calc(100%+2rem)] text-left outline-none focus-visible:ring-2 focus-visible:ring-inset",
            )}
          >
            {/* One line on a phone beside the short label (O1); the sheet it opens lists them. */}
            <span className="text-muted-foreground min-w-0 flex-1 max-sm:truncate">{sent}</span>
            {/* v3.15 O1: the short right label stays on a phone. */}
            <span className="text-muted-foreground shrink-0 text-xs">Sent back</span>
            <ChevronRight aria-hidden className="text-muted-foreground size-4 shrink-0" />
          </button>
        ) : (
          <p data-slot="summary-sent-back" className={cn(FOOT_ROW_CLASS, "text-muted-foreground")}>
            {sent}
          </p>
        )}
      </div>
    </>
  );
}

function ProjectRow({
  project,
  clientId,
  periodWords,
}: {
  project: ProjectPart;
  clientId: string;
  periodWords: string;
}) {
  const key = rowKey(project);
  return (
    <li className="border-border border-b" data-slot="summary-project">
      <DrillLink
        href={`/clients/${clientId}/projects/${project.projectId}`}
        className={cn(
          PROJECT_ROW_CLASS,
          "focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset",
        )}
      >
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-medium">{project.projectName}</span>
          <span className="text-muted-foreground truncate text-xs">
            {projectKindWords(project, periodWords)}
          </span>
        </span>
        <span
          className={cn(
            "text-right text-xs font-medium whitespace-nowrap md:hidden",
            TONE_TEXT[key.tone],
          )}
        >
          {key.text}
        </span>
        <span className="col-span-2 min-w-0 md:col-span-1">
          <PartsBar
            bar={boardBar(project)}
            className="h-2"
            label={`${project.planned} planned: ${partsLabel(project)}`}
          />
        </span>
        <span
          className={cn(
            "hidden text-right text-xs font-medium whitespace-nowrap md:block",
            TONE_TEXT[key.tone],
          )}
          data-slot="summary-project-key"
        >
          {key.text}
        </span>
        <ChevronRight aria-hidden className="text-muted-foreground hidden size-4 md:block" />
      </DrillLink>
    </li>
  );
}

/**
 * A footer row: the fact, where it leads, an arrow. Plain (locked drawing, owner 8 Dec 2026: the
 * stuck line is not amber); a quiet row (nothing stuck) is muted.
 */
function FootRow({
  href,
  text,
  quiet,
  to,
  short,
  slot,
}: {
  href: string;
  text: string;
  quiet: boolean;
  to: string;
  /** v3.15 O1 (owner, 10 Dec 2026): the page's name in a word on a phone ("Stuck"). */
  short: string;
  slot: string;
}) {
  return (
    <DrillLink
      href={href}
      data-slot={slot}
      className={cn(
        FOOT_ROW_CLASS,
        "border-border focus-visible:ring-ring border-b outline-none last:border-b-0 focus-visible:ring-2 focus-visible:ring-inset",
      )}
    >
      {/* On a phone the words keep one line beside the short label (O1), cut if they must: the
          row opens the page that says it in full (the truncation rule), and the card's height,
          which its skeleton traces, never depends on how long they are. */}
      <span
        className={cn(
          "min-w-0 flex-1 max-sm:truncate",
          quiet ? "text-muted-foreground" : "font-medium",
        )}
      >
        {text}
      </span>
      <span className="text-muted-foreground shrink-0 text-xs sm:hidden">{short}</span>
      <span className="text-muted-foreground hidden text-xs sm:inline">{to}</span>
      <ChevronRight aria-hidden className="text-muted-foreground size-4 shrink-0" />
    </DrillLink>
  );
}

/** Overdue from outside the period: apart from the card's sum, muted (locked drawing, 8 Dec 2026). */
function OutsideLine({ words }: { words: string }) {
  return (
    <p className="text-muted-foreground text-sm" data-slot="summary-outside">
      {words}
    </p>
  );
}
