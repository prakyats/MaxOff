"use client";

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useState, useTransition } from "react";

import { unlessSignedOut } from "@/core/auth/signed-out";
import { cn } from "@/core/lib/utils";
import { ErrorText } from "@/core/ui/composites/error-text";
import { FactRow } from "@/core/ui/composites/fact-row";
import { RING_SIZE } from "@/core/ui/composites/glance";
import { ListRows } from "@/core/ui/composites/list-row";
import { OverlayLink } from "@/core/ui/composites/overlay-link";
import { ReviewSheet } from "@/core/ui/composites/review-sheet";
import { closeOverlaysThen } from "@/core/ui/overlay/overlay-history";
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
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { readClientDeliverables } from "../actions/client-deliverables";
import {
  monthCounts,
  monthKey,
  monthTitle,
  sentBackTimes,
  stuckInAMonth,
} from "../domain/client-month";
import { boardBar, type ClientSummary, openCount, projectKindWords } from "../domain/owner-reports";
import {
  clippedWords,
  monthOf,
  nextPeriod,
  OWNER_CUSTOM_MAX_DAYS,
  parsePeriod,
  type Period,
  periodPhrase,
  previousPeriod,
} from "../domain/work-report";

import { DoneRing, PartsBar, partsLabel } from "./glance";

/** A list inside a panel stays flat (DESIGN, light depth): the panel is the raised surface. */
const FLAT = "bg-transparent shadow-none";
const SWATCH = {
  late: "bg-danger",
  no_date: "bg-attention",
  on_track: "bg-neutral/40",
  on_hold: "held-stripes",
} as const;
const COUNT_TONE = {
  late: "text-danger",
  no_date: "text-attention",
  on_track: "",
  on_hold: "",
} as const;

/**
 * **A client's month, one tap in** (owner 30 Nov 2026; v3.9; the calm Clients, 23 Dec 2026): the panel
 * an Admin's "December · 1 of 6 done" line opens (the Owner has the card on the page itself). The ring and what is not done, each only above zero; the bar
 * that adds up to the planned; a row per project; then what is late from earlier months, stuck, and sent
 * back, again only when there is something. The months ("‹ November") and Custom range are view controls
 * that read the new period here (`readClientDeliverables`): the page never reloads and history never
 * grows (§14.2 d). Counts only, never money.
 */
export function ClientMonthSheet({
  open,
  onOpenChange,
  clientId,
  clientName,
  today,
  initialPeriod,
  initial,
  onSentBack,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientId: string;
  clientName: string;
  today: string;
  initialPeriod: Period;
  /** The first period's figures, or null when that read failed. */
  initial: ClientSummary | null;
  /** Opens the deliverables sent back in the period shown, over this panel. */
  onSentBack: (range: { from: string; to: string; phrase: string }) => void;
}) {
  const [period, setPeriod] = useState<Period>(initialPeriod);
  const [summary, setSummary] = useState<ClientSummary | null>(initial);
  const [failed, setFailed] = useState(initial === null);
  const [pending, startTransition] = useTransition();
  const [range, setRange] = useState(false);

  const show = (next: Period) => {
    setPeriod(next);
    startTransition(async () => {
      const prior = previousPeriod(next);
      // A connection lost on the way rejects: it says so here, with Try again. Unanswered, it would
      // take the whole page to its error screen.
      const result = await unlessSignedOut(
        readClientDeliverables({
          clientId,
          from: next.from,
          to: next.to,
          prevFrom: prior.from,
          prevTo: prior.to,
        }),
      ).catch(() => null);
      if (result?.ok && result.data) {
        setSummary(result.data);
        setFailed(false);
      } else {
        setFailed(true);
      }
    });
  };

  // The months beside this one: a custom range steps to the month it starts in, then by month.
  const month = period.kind === "month" ? period : monthOf(period.from);
  const before = period.kind === "month" ? previousPeriod(month) : month;
  const after = period.kind === "month" ? nextPeriod(month, today) : null;
  const clipped = clippedWords(period, OWNER_CUSTOM_MAX_DAYS);

  return (
    <>
      <ReviewSheet
        open={open}
        onOpenChange={onOpenChange}
        title={monthTitle(period, today)}
        description={clientName}
      >
        <div className="flex flex-col gap-4" data-slot="client-month" aria-busy={pending}>
          {/* pending: none — view controls: they change what the panel shows, save nothing. */}
          <div className="-mx-2.5 flex flex-wrap items-center justify-between gap-x-2">
            <span className="flex flex-wrap items-center gap-x-1">
              <Button
                type="button"
                variant="ghost"
                data-slot="client-month-before"
                disabled={pending}
                onClick={() => show(before)}
              >
                <ChevronLeftIcon aria-hidden />
                {monthTitle(before, today)}
              </Button>
              {after ? (
                <Button
                  type="button"
                  variant="ghost"
                  data-slot="client-month-after"
                  disabled={pending}
                  onClick={() => show(after)}
                >
                  {monthTitle(after, today)}
                  <ChevronRightIcon aria-hidden />
                </Button>
              ) : null}
            </span>
            <Button
              type="button"
              variant="ghost"
              data-slot="client-month-range"
              disabled={pending}
              onClick={() => setRange(true)}
            >
              Custom range
            </Button>
          </div>
          {clipped ? (
            <p className="text-muted-foreground -mt-2" role="status">
              {clipped}
            </p>
          ) : null}
          {pending ? (
            <ClientMonthSkeleton />
          ) : failed || summary === null ? (
            <div className="flex flex-wrap items-center gap-3" data-slot="client-month-error">
              <ErrorText>Couldn&apos;t load these numbers.</ErrorText>
              {/* pending: the panel's own skeleton shows while it reads again. */}
              <Button type="button" variant="secondary" onClick={() => show(period)}>
                Try again
              </Button>
            </div>
          ) : (
            <MonthFigures
              summary={summary}
              period={period}
              today={today}
              clientId={clientId}
              onSentBack={() =>
                onSentBack({
                  from: period.from,
                  to: period.to,
                  phrase: periodPhrase(period, today),
                })
              }
            />
          )}
        </div>
      </ReviewSheet>
      {range ? (
        <RangeSheet
          period={period}
          today={today}
          onClose={() => setRange(false)}
          onShow={(next) => {
            // A view control inside a layer (§14.2 d): the sheet's entry is backed out first, so
            // Show and "This month" leave no history (owner's audit, 8 Dec 2026).
            closeOverlaysThen(() => {
              setRange(false);
              show(next);
            });
          }}
        />
      ) : null}
    </>
  );
}

function MonthFigures({
  summary,
  period,
  today,
  clientId,
  onSentBack,
}: {
  summary: ClientSummary;
  period: Period;
  today: string;
  clientId: string;
  onSentBack: () => void;
}) {
  const facts = summary.client;
  const stuck = stuckInAMonth(facts);
  const sent = sentBackTimes(facts.sentBack);
  const thisMonth = period.kind === "month" && period.from === monthOf(today).from;
  const outside = facts.overdueOutside;
  return (
    <>
      {facts.planned === 0 ? (
        <p className="text-muted-foreground" data-slot="client-month-empty">
          Nothing planned {periodPhrase(period, today)}.
        </p>
      ) : (
        <>
          <div className="flex items-center gap-6" data-slot="client-month-glance">
            <DoneRing done={facts.done} planned={facts.planned} />
            <dl className="flex min-w-0 flex-1 flex-col gap-2">
              {monthCounts(facts).map(({ key, label, count }) => (
                <div key={key} data-part={key} className="flex items-center gap-2.5">
                  <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", SWATCH[key])} />
                  <dt className="text-muted-foreground min-w-0 flex-1">{label}</dt>
                  <dd className={cn("font-semibold tabular-nums", COUNT_TONE[key])}>{count}</dd>
                </div>
              ))}
            </dl>
          </div>
          <PartsBar
            bar={boardBar(facts)}
            slot="client-month-bar"
            label={`${facts.planned} planned: ${partsLabel(facts)}; ${openCount(facts)} not done`}
            className="h-2.5"
          />
        </>
      )}
      {summary.projects.length > 0 || outside > 0 || stuck || sent ? (
        <ListRows label="By project, and what waits" slot="client-month-rows" className={FLAT}>
          {summary.projects.map((project) => {
            const key = monthKey(project);
            return (
              <FactRow
                key={project.projectId}
                slot="client-month-project"
                href={`/clients/${clientId}/projects/${project.projectId}`}
                link={OverlayLink}
                title={project.projectName}
                // How it repeats, its delivery date or that it has none: as on the Owner's card.
                note={projectKindWords(project)}
                fact={key.tone === null ? key.words : undefined}
                alert={key.tone === null ? null : { label: key.words, tone: key.tone }}
                trailing={
                  <PartsBar
                    bar={boardBar(project)}
                    className="h-1.5 w-16 shrink-0"
                    label={`${project.planned} planned: ${partsLabel(project)}`}
                  />
                }
              />
            );
          })}
          {outside > 0 ? (
            <FactRow
              slot="client-month-outside"
              title={thisMonth ? "From earlier months" : "Outside these dates"}
              alert={{ label: `${outside} late`, tone: "danger" }}
            />
          ) : null}
          {stuck ? (
            <FactRow
              slot="client-month-stuck"
              href={`/clients/items?client=${clientId}`}
              link={OverlayLink}
              title="Stuck"
              fact={stuck}
            />
          ) : null}
          {sent ? (
            <FactRow
              slot="client-month-sent-back"
              onOpen={onSentBack}
              title="Sent back"
              fact={sent}
            />
          ) : null}
        </ListRows>
      ) : null}
    </>
  );
}

/** The figures while another period is read: the ring, three counts, the bar and two rows. */
function ClientMonthSkeleton() {
  return (
    <div role="status" aria-label="Loading these numbers" className="flex flex-col gap-4">
      <div aria-hidden className="flex items-center gap-6">
        <Skeleton className={cn("shrink-0 rounded-full", RING_SIZE)} />
        <span className="flex min-w-0 flex-1 flex-col gap-2">
          {[0, 1, 2].map((row) => (
            <span key={row} className="flex h-5 items-center">
              <Skeleton className="h-4 w-full" />
            </span>
          ))}
        </span>
      </div>
      <Skeleton aria-hidden className="h-2.5 w-full rounded-full" />
      <Skeleton aria-hidden className="h-24 w-full rounded-lg" />
    </div>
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
            {/* pending: none — view controls: they change what the panel shows, save nothing. */}
            <Button type="button" variant="secondary" onClick={() => onShow(monthOf(today))}>
              This month
            </Button>
            {/* pending: none (a view control: the panel shows its own skeleton while it reads) */}
            <Button type="submit" variant="primary" disabled={!valid}>
              Show
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
