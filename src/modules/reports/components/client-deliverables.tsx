"use client";

import { useState, useTransition } from "react";

import { Button } from "@/core/ui/primitives/button";
import { DateInput } from "@/core/ui/primitives/date-time-input";
import { Label } from "@/core/ui/primitives/label";

import { readClientDeliverables } from "../actions/client-deliverables";
import { cn } from "@/core/lib/utils";

import {
  type BoardFacts,
  boardBar,
  openCount,
  outsideWords,
  summaryExtras,
} from "../domain/owner-reports";
import {
  clippedWords,
  monthOf,
  nextPeriod,
  OWNER_CUSTOM_MAX_DAYS,
  parsePeriod,
  type Period,
  periodLabel,
  periodPhrase,
  previousPeriod,
  weekOf,
} from "../domain/work-report";
import {
  SummaryBar,
  SummaryBodySkeleton,
  SummaryFrame,
  SUMMARY_BODY_CLASS,
  SummaryKey,
  SummaryPager,
  SummarySwitch,
  type SummaryKind,
} from "./client-deliverables-view";

/**
 * The Owner's client deliverable summary on a client's Overview (owner 30 Nov 2026: "the owner
 * should be able to see the client deliverable summary section in the client's page"). It opens
 * on this month, read on the server; Week · Month · Custom and the arrows are view controls that
 * read the new period here (`readClientDeliverables`), so the client's page never reloads and
 * history never grows (§14.2 d). Counts only, never money. While a period loads, the body keeps
 * its place behind its skeleton; a failed read says so inside the section, with Try again.
 */
export function ClientDeliverablesSummary({
  clientId,
  today,
  initialPeriod,
  initial,
}: {
  clientId: string;
  today: string;
  initialPeriod: Period;
  /** The first period's facts, or null when that read failed. */
  initial: BoardFacts | null;
}) {
  const [period, setPeriod] = useState<Period>(initialPeriod);
  const [facts, setFacts] = useState<BoardFacts | null>(initial);
  const [failed, setFailed] = useState(initial === null);
  const [pending, startTransition] = useTransition();
  const [custom, setCustom] = useState({ from: initialPeriod.from, to: initialPeriod.to });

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
      if (result.ok) {
        setFacts(result.data);
        setFailed(false);
      } else {
        setFailed(true);
      }
    });
  };

  const choose = (kind: SummaryKind) => {
    if (kind === period.kind) return;
    if (kind === "week") show(weekOf(today));
    else if (kind === "month") show(monthOf(today));
    else {
      // Custom starts from the period on screen, never past today (the dates' own limit: a To
      // after it would stop the form); the dates below change it.
      const to = period.to > today ? today : period.to;
      setCustom({ from: period.from, to });
      show({ kind: "custom", from: period.from, to });
    }
  };

  const before = period.kind !== "custom" ? previousPeriod(period) : null;
  const after = nextPeriod(period, today);
  const validRange = custom.from !== "" && custom.to !== "" && custom.from <= custom.to;
  const clipped = clippedWords(period, OWNER_CUSTOM_MAX_DAYS);

  return (
    <SummaryFrame busy={pending}>
      <SummarySwitch chosen={period.kind} onChoose={choose} />
      {period.kind === "custom" ? (
        <form
          data-slot="summary-custom-range"
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!validRange) return;
            const next = parsePeriod(custom, today, OWNER_CUSTOM_MAX_DAYS, "month");
            setCustom({ from: next.from, to: next.to });
            show(next);
          }}
        >
          <div className="flex min-w-36 flex-1 flex-col gap-1.5">
            <Label htmlFor="summary-from">From</Label>
            <DateInput
              id="summary-from"
              value={custom.from}
              max={today}
              onChange={(event) => setCustom((range) => ({ ...range, from: event.target.value }))}
            />
          </div>
          <div className="flex min-w-36 flex-1 flex-col gap-1.5">
            <Label htmlFor="summary-to">To</Label>
            <DateInput
              id="summary-to"
              value={custom.to}
              max={today}
              onChange={(event) => setCustom((range) => ({ ...range, to: event.target.value }))}
            />
          </div>
          {/* pending: none (a view control: it changes what the summary shows, saves nothing) */}
          <Button type="submit" variant="secondary" disabled={!validRange}>
            Show
          </Button>
          {clipped ? (
            <p className="text-muted-foreground w-full text-sm" role="status">
              {clipped}
            </p>
          ) : null}
        </form>
      ) : (
        <SummaryPager
          label={periodLabel(period, today)}
          previousLabel={period.kind === "week" ? "Previous week" : "Previous month"}
          nextLabel={period.kind === "week" ? "Next week" : "Next month"}
          onPrevious={before ? () => show(before) : null}
          onNext={after ? () => show(after) : null}
        />
      )}
      {pending ? (
        <SummaryBodySkeleton />
      ) : failed || facts === null ? (
        <div className="flex flex-wrap items-center gap-3" role="alert" data-slot="summary-error">
          <p className="text-sm">Couldn&apos;t load the summary.</p>
          {/* pending: the section's own skeleton shows while it reads again. */}
          <Button type="button" variant="secondary" onClick={() => show(period)}>
            Try again
          </Button>
        </div>
      ) : (
        <SummaryBody facts={facts} phrase={periodPhrase(period, today)} />
      )}
    </SummaryFrame>
  );
}

function SummaryBody({ facts, phrase }: { facts: BoardFacts; phrase: string }) {
  const outside = outsideWords(facts);
  if (facts.planned === 0) {
    // Nothing planned: the sentence in the body's own height, so nothing below moves.
    return (
      <div className={cn(SUMMARY_BODY_CLASS, "justify-center")} data-slot="summary-empty">
        <p className="text-muted-foreground text-sm">No deliverables planned {phrase}.</p>
        {outside ? <OutsideLine words={outside} /> : null}
      </div>
    );
  }
  const extras = summaryExtras(facts);
  return (
    <div className={SUMMARY_BODY_CLASS}>
      <p className="flex min-h-8 items-baseline gap-2" data-slot="summary-headline">
        {facts.overdue > 0 ? (
          <>
            <span className="text-danger text-2xl leading-none font-semibold tabular-nums">
              {facts.overdue} overdue
            </span>
            <span className="text-muted-foreground text-sm">
              · {facts.done} of {facts.planned} done
            </span>
          </>
        ) : (
          <span className="text-2xl leading-none font-semibold tabular-nums">
            {facts.done} of {facts.planned} done
          </span>
        )}
        {facts.noDate > 0 ? (
          <span className="text-attention text-sm font-medium" data-slot="summary-no-date">
            · {facts.noDate} {facts.noDate === 1 ? "has" : "have"} no date
          </span>
        ) : null}
      </p>
      <SummaryBar
        bar={boardBar(facts)}
        label={`${facts.planned} planned: ${facts.done} done, ${facts.overdue} overdue, ${facts.noDate} with no date, ${facts.onTrack} on track, ${facts.held} on hold; ${openCount(facts)} not done`}
      />
      <SummaryKey
        done={facts.done}
        overdue={facts.overdue}
        noDate={facts.noDate}
        onTrack={facts.onTrack}
        held={facts.held}
      />
      {extras.length > 0 ? (
        <p className="text-muted-foreground text-xs" data-slot="summary-extras">
          {extras.join(" · ")}
        </p>
      ) : null}
      {outside ? <OutsideLine words={outside} /> : null}
    </div>
  );
}

/** Overdue from outside the period: apart from the card's sum, in red (owner 30 Nov 2026). */
function OutsideLine({ words }: { words: string }) {
  return (
    <p className="text-danger text-sm font-medium" data-slot="summary-outside">
      {words}
    </p>
  );
}
