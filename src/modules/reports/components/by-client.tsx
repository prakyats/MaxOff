import { ChevronRight } from "lucide-react";

import { cn } from "@/core/lib/utils";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { boardBar, type ClientRow, percentOf, rowKey, type Tone } from "../domain/owner-reports";
import { GhostWords, PartsBar, partsLabel, TONE_TEXT } from "./glance";

/**
 * Client work · By client (v3.9; `docs/design/reports-final-locked.html` page 2, locked 3 Dec 2026):
 * one row per client, most in need first (the page sorts with `byNeed`). A row: the client and who
 * runs it, the five-part bar, and on a laptop Done "n of N", Overdue, No date, Stuck and On time
 * columns; on a phone the one key number in words and a line of the non-zero facts. The tiles above
 * it (By Admin's `TeamStrip`) hold the totals, so the rows hold only the split. Colour rule: red
 * only for overdue, amber for no date, nothing planned and stuck, everything else neutral. Every
 * row opens the client's page. A server component.
 */

const GRID =
  "md:grid-cols-[minmax(0,13.75rem)_minmax(0,1fr)_5rem_4.5rem_4.5rem_3.75rem_4.5rem_1rem]";

/**
 * On a phone the key number stands beside the client's name. In a card narrower than 14rem (large
 * text, §14.2 i) it goes under it: beside it, "Nothing planned" left the name 35 px of a 375 px
 * screen (fix-taps-text, 22 Dec 2026). The card is the container.
 */
const CARD = "@container/by-client border-border bg-card rounded-lg border";
const PHONE_GRID =
  "grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-3 max-md:@max-[14rem]/by-client:grid-cols-1 md:py-2";
const WHOLE_ROW = "col-span-2 max-md:@max-[14rem]/by-client:col-span-1";

const KEY_TONE: Record<Tone, string> = TONE_TEXT;

function Cell({ value, tone }: { value: number; tone: Tone }) {
  return (
    <span
      className={cn(
        "hidden text-right tabular-nums md:block",
        value > 0 ? KEY_TONE[tone] : "text-muted-foreground",
      )}
    >
      {value > 0 ? value : "—"}
    </span>
  );
}

export function ByClientRows({
  rows,
  runnerOf,
}: {
  rows: readonly ClientRow[];
  /** "Your client" or "Admin ‹name›" (the page knows the people). */
  runnerOf: (row: ClientRow) => string;
}) {
  return (
    <section aria-labelledby="by-client-title" className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h2 id="by-client-title" className="text-base font-semibold">
          Clients
        </h2>
        <span className="text-muted-foreground text-xs" data-slot="by-client-order">
          Overdue ↓ · nothing planned · no date ↓ · stuck ↓ · name
        </span>
      </div>
      {rows.length === 0 ? (
        <p className="text-muted-foreground text-sm" data-slot="client-work-empty">
          No clients yet.
        </p>
      ) : (
        <div className={CARD} data-slot="by-client-rows">
          <div
            aria-hidden
            className={cn(
              "text-muted-foreground border-border hidden items-end gap-3 border-b px-4 py-2 text-xs md:grid",
              GRID,
            )}
          >
            <span>Client</span>
            <span>
              Done · Overdue · No date ·
              <br />
              On track · On hold
            </span>
            <span className="text-right">Done</span>
            <span className="text-right">Overdue</span>
            <span className="text-right">No date</span>
            <span className="text-right">Stuck</span>
            <span className="text-right">On time</span>
            <span />
          </div>
          <ul>
            {rows.map((row) => (
              <ByClientRow key={row.clientId} row={row} runner={runnerOf(row)} />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function ByClientRow({ row, runner }: { row: ClientRow; runner: string }) {
  const key = rowKey(row);
  const onTime = percentOf(row.doneOnTime, row.done);
  const meta: { text: string; tone: Tone }[] = [];
  if (row.planned > 0) meta.push({ text: `${row.done} of ${row.planned} done`, tone: "quiet" });
  if (row.overdue > 0) meta.push({ text: `${row.overdue} overdue`, tone: "bad" });
  if (row.noDate > 0) meta.push({ text: `${row.noDate} no date`, tone: "warn" });
  if (row.onTrack > 0) meta.push({ text: `${row.onTrack} on track`, tone: "quiet" });
  if (row.held > 0) meta.push({ text: `${row.held} on hold`, tone: "quiet" });
  if (row.stuck > 0) meta.push({ text: `${row.stuck} stuck`, tone: "warn" });
  if (onTime !== null) meta.push({ text: `on time ${onTime}%`, tone: "quiet" });
  meta.push({ text: runner, tone: "quiet" });
  return (
    <li
      className="border-border border-b last:border-b-0"
      data-slot="by-client-row"
      data-client={row.clientId}
      data-key={key.text}
    >
      <DrillLink
        href={`/clients/${row.clientId}`}
        className={cn(
          "focus-visible:ring-ring text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset",
          PHONE_GRID,
          GRID,
        )}
      >
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-medium">{row.clientName}</span>
          <span className="text-muted-foreground hidden truncate text-xs md:block">{runner}</span>
        </span>
        <span
          className={cn(
            "text-right text-xs font-medium whitespace-nowrap md:hidden max-md:@max-[14rem]/by-client:text-left",
            KEY_TONE[key.tone],
          )}
          data-slot="by-client-key"
        >
          {key.text}
        </span>
        <span className={cn(WHOLE_ROW, "min-w-0 md:col-span-1")}>
          {row.planned > 0 ? (
            <PartsBar
              bar={boardBar(row)}
              className="h-2"
              label={`${row.planned} planned: ${partsLabel(row)}`}
            />
          ) : (
            <span
              className={cn("hidden text-xs md:block", KEY_TONE[key.tone])}
              data-slot="by-client-nothing"
            >
              {key.text}
            </span>
          )}
        </span>
        <span className="hidden text-right tabular-nums md:block">
          <span className="font-semibold">{row.done}</span>{" "}
          <span className="text-muted-foreground">of {row.planned}</span>
        </span>
        <Cell value={row.overdue} tone="bad" />
        <Cell value={row.noDate} tone="warn" />
        <Cell value={row.stuck} tone="warn" />
        <span
          className={cn(
            "hidden text-right tabular-nums md:block",
            onTime === null && "text-muted-foreground",
          )}
        >
          {onTime === null ? "—" : `${onTime}%`}
        </span>
        <ChevronRight aria-hidden className="text-muted-foreground hidden size-4 md:block" />
        <span className={cn(WHOLE_ROW, "flex flex-wrap gap-x-2.5 gap-y-0.5 text-xs md:hidden")}>
          {meta.map((part) => (
            <span key={part.text} className={TONE_TEXT[part.tone]}>
              {part.text}
            </span>
          ))}
        </span>
      </DrillLink>
    </li>
  );
}

/** By client while it loads, traced: the heading row, the laptop's column row, six client rows. */
export function ByClientRowsSkeleton() {
  return (
    <div className="flex min-w-0 flex-col gap-2" aria-hidden data-slot="by-client-skeleton">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <span className="text-base font-semibold">Clients</span>
        <span className="text-xs">
          <GhostWords text="Overdue ↓ · nothing planned · no date ↓ · stuck ↓ · name" />
        </span>
      </div>
      <div className={CARD} data-slot="by-client-rows-skeleton">
        {/* The laptop's column row: two lines of text-xs (the bar column's header wraps). */}
        <div className="border-border hidden h-[3.0625rem] items-center border-b px-4 md:flex">
          <Skeleton className="h-3 w-full" />
        </div>
        {[0, 1, 2, 3, 4, 5].map((row) => (
          <div key={row} className={cn("border-border border-b last:border-b-0", PHONE_GRID, GRID)}>
            <span className="flex min-w-0 flex-col gap-1">
              <Skeleton className="h-4 w-32 max-w-full" />
              <Skeleton className="hidden h-3 w-20 md:block" />
            </span>
            <Skeleton className="h-3 w-16 md:hidden" />
            <Skeleton className={cn(WHOLE_ROW, "h-2 w-full md:col-span-1")} />
            {[0, 1, 2, 3, 4].map((cell) => (
              <Skeleton key={cell} className="hidden h-4 w-8 justify-self-end md:block" />
            ))}
            <span className="hidden md:block" />
            <Skeleton className={cn(WHOLE_ROW, "h-3 w-48 max-w-full md:hidden")} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** The tiles' notes as drawn, traced unseen so a note that wraps on a phone wraps here too. */
const TILE_NOTES = [
  "4 fewer than Nov",
  "+2 from before",
  "6 pts better than Nov",
  "28 of 31 done · 2 pts better",
] as const;

/**
 * `TeamStrip` while it loads (both views): the four tiles (label, figure, note) and the line under
 * them ("Compared with the same point in November (working day 16).").
 */
export function TeamStripSkeleton() {
  return (
    <div className="flex min-w-0 flex-col gap-1.5" aria-hidden>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {TILE_NOTES.map((note) => (
          <div
            key={note}
            className="border-border bg-card flex flex-col gap-0.5 rounded-lg border px-3 py-2"
          >
            <span className="flex h-4 items-center">
              <Skeleton className="h-3 w-14 max-w-full" />
            </span>
            <span className="flex h-[1.875rem] items-center">
              <Skeleton className="h-6 w-12 max-w-full" />
            </span>
            <span className="block truncate text-xs">
              <GhostWords text={note} className="block w-fit max-w-full truncate" />
            </span>
          </div>
        ))}
      </div>
      <p className="truncate text-xs">
        <GhostWords
          text="Compared with the same point in November (working day 16)."
          className="block w-fit max-w-full truncate"
        />
      </p>
    </div>
  );
}

/** Client work · By client while it loads: the four tiles (`TeamStrip`'s shape), then the rows. */
export function ByClientSkeleton({ slot = "loading-client-work-report" }: { slot?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-4" role="status" aria-busy="true" data-slot={slot}>
      <span className="sr-only">Loading the client-work report</span>
      <TeamStripSkeleton />
      <ByClientRowsSkeleton />
    </div>
  );
}
