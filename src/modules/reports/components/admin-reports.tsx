import type { ReactNode } from "react";

import { ghostText } from "@/core/lib/ghost-text";
import { cn } from "@/core/lib/utils";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { LandingCard, LandingRow, LandingRowSkeleton } from "@/core/ui/composites/landing-card";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import {
  clientsWords,
  longestWords,
  type MyAdminFacts,
  type MyClientRow,
  myRowKey,
  openByStageWords,
  shortHours,
} from "../domain/admin-reports";
import { briefStuckWords, clockCaption, workingDaysLeftWords } from "../domain/brief";
import {
  type BoardFacts,
  boardBar,
  nextActionWords,
  percentOf,
  type PaceStatus,
} from "../domain/owner-reports";
import { FactBox, StatusChip } from "./by-admin";
import {
  COMPACT_COUNTS,
  DoneRing,
  MonthClock,
  PartCounts,
  PartsBar,
  partsLabel,
  RING_SIZE,
  TONE_TEXT,
} from "./glance";

/**
 * The Admin's Reports (v3.14, locked 3 Dec 2026, page 13): "Your clients" (the card the Owner sees
 * for this Admin on By Admin, in the landing's frame), "Where your deliverables sit", the task
 * tiles against the same point last period and "Who is loaded this week". Server components; each
 * has a skeleton that traces it with neutral, unseen words (`ghostText`). Never money, attendance
 * or leave.
 */

const GHOST =
  "bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse";

function Unseen({ children }: { children: string }) {
  return <span className={GHOST}>{ghostText(children)}</span>;
}

// Your clients ------------------------------------------------------------------------------------

/** "Your clients · December". */
export function myClientsTitle(periodName: string): string {
  return `Your clients · ${periodName}`;
}

export function MyClientsCard({
  periodName,
  rows,
  totals,
  status,
  facts,
  share,
  daysLeft,
  clockWords,
  today,
  stuckLink,
  approveNote,
  onTimeNote,
}: {
  /** "December", "this week", "1 Oct – 15 Oct". */
  periodName: string;
  rows: readonly MyClientRow[];
  totals: BoardFacts;
  status: PaceStatus;
  facts: MyAdminFacts;
  /** The share of the period's working days gone (0–100). */
  share: number;
  /** Working days left counting today; null once the period has ended. */
  daysLeft: number | null;
  clockWords: string;
  today: string;
  /** Where the stuck row opens (the client whose work waits longest), or null when nothing is stuck. */
  stuckLink: { href: string; page: string } | null;
  /** "better, was 9 h" under "You approve in", or null. */
  approveNote: string | null;
  /** "On time · 4 pts better than Nov". */
  onTimeNote: string;
}) {
  const stuck = rows.reduce((sum, row) => sum + row.stuck, 0);
  const action = nextActionWords(facts, totals, today);
  const onTime = percentOf(totals.doneOnTime, totals.done);
  return (
    <LandingCard
      slot="admin-my-clients"
      title={myClientsTitle(periodName)}
      sub={
        daysLeft === null
          ? clientsWords(rows.length)
          : `${clientsWords(rows.length)} · ${workingDaysLeftWords(daysLeft)}`
      }
      aside={<StatusChip status={status} />}
      footer={
        stuckLink ? (
          <LandingRow href={stuckLink.href} slot="admin-stuck" page={stuckLink.page}>
            {briefStuckWords(stuck)}
          </LandingRow>
        ) : (
          <p
            className="border-border text-muted-foreground -mx-4 flex min-h-12 items-center border-t px-4 py-2 text-sm sm:-mx-5 sm:px-5"
            data-slot="admin-stuck"
          >
            {briefStuckWords(0)}
          </p>
        )
      }
    >
      <div className="flex flex-wrap items-center gap-3 sm:gap-4" data-slot="admin-my-glance">
        <DoneRing done={totals.done} planned={totals.planned} />
        <PartCounts
          overdue={totals.overdue}
          noDate={totals.noDate}
          onTrack={totals.onTrack}
          held={totals.held}
          overdueEarlier={facts.overdueEarlier}
          compact
        />
      </div>
      <PartsBar
        bar={boardBar(totals)}
        label={totals.planned === 0 ? "Nothing planned" : partsLabel(totals)}
        className="h-3"
      />
      <MonthClock
        facts={totals}
        share={share}
        daysLeft={daysLeft}
        clockWords={clockWords}
        {...(daysLeft === null
          ? {}
          : { caption: clockCaption(share, percentOf(totals.done, totals.planned) ?? 0) })}
        {...(action ? { action: <NextAction action={action} /> } : {})}
      />
      <div className="grid grid-cols-3 gap-2" data-slot="admin-my-facts">
        <FactBox value={onTime === null ? "—" : `${onTime}%`} label={onTimeNote} />
        <FactBox
          value={shortHours(facts.approveMedianHours)}
          label={approveNote ? `You approve in · ${approveNote}` : "You approve in"}
        />
        <FactBox value={facts.sentBack} label="Sent back" />
      </div>
      <ul className="border-border -mb-3 border-t" data-slot="admin-my-client-rows">
        {rows.map((row) => (
          <ClientRow key={row.clientId} row={row} />
        ))}
      </ul>
    </LandingCard>
  );
}

function NextAction({ action }: { action: NonNullable<ReturnType<typeof nextActionWords>> }) {
  const words = cn("text-sm font-medium", TONE_TEXT[action.tone]);
  if (!action.href) {
    return (
      <span className={words} data-slot="next-action">
        {action.text}
      </span>
    );
  }
  return (
    <DrillLink
      href={action.href}
      data-slot="next-action"
      className={cn(
        words,
        action.tone === "quiet" && "text-muted-foreground font-medium",
        "focus-visible:ring-ring -my-2.5 inline-flex min-h-11 min-w-0 items-center rounded-sm break-words outline-none hover:underline focus-visible:ring-2",
      )}
    >
      {action.text}
    </DrillLink>
  );
}

/**
 * A client row: name, mini bar, key number. The name keeps at least 4rem (64 px at normal text) (so a cut-short name still
 * says what it is) and the key wraps between words at large system text (PR #223, 200%).
 */
const CLIENT_ROW =
  "grid min-h-11 grid-cols-[minmax(4rem,1fr)_minmax(0,3.5rem)_minmax(0,auto)] items-center gap-2.5 text-sm";

function ClientRow({ row }: { row: MyClientRow }) {
  const key = myRowKey(row);
  return (
    <li className="border-border border-b last:border-b-0" data-slot="admin-my-client">
      <DrillLink
        href={`/clients/${row.clientId}`}
        className={cn(
          CLIENT_ROW,
          "focus-visible:ring-ring rounded-sm outline-none focus-visible:ring-2",
        )}
      >
        <span className="truncate">{row.clientName}</span>
        <PartsBar bar={boardBar(row)} className="h-1.5" />
        <span className={cn("min-w-0 text-right text-xs", TONE_TEXT[key.tone])}>{key.text}</span>
      </DrillLink>
    </li>
  );
}

export function MyClientsCardSkeleton({ periodName }: { periodName: string }) {
  return (
    <LandingCard
      slot="admin-my-clients"
      title={myClientsTitle(periodName)}
      sub={<Unseen>3 clients · 12 working days left, including today</Unseen>}
      aside={<Skeleton className="h-5 w-16 max-w-full rounded-full" />}
      busy
      footer={<LandingRowSkeleton />}
    >
      <div aria-hidden className="flex flex-wrap items-center gap-3 sm:gap-4">
        <Skeleton className={cn("shrink-0 rounded-full", RING_SIZE)} />
        <div className={COMPACT_COUNTS}>
          {[0, 1, 2, 3].map((count) => (
            <div key={count} className="flex h-7 items-center">
              <Skeleton className="h-4 w-20 max-w-full" />
            </div>
          ))}
        </div>
      </div>
      <Skeleton aria-hidden className="h-3 w-full rounded-full" />
      <div aria-hidden>
        <p className="mb-1 text-xs">
          <Unseen>56% of working days gone · 48% done</Unseen>
        </p>
        <Skeleton className="mb-1.5 h-1.5 w-full rounded-full" />
        <p className="text-sm">
          <Unseen>9 not done this month</Unseen>
        </p>
      </div>
      <div aria-hidden className="grid grid-cols-3 gap-2">
        {[0, 1, 2].map((box) => (
          <Skeleton key={box} className="h-[3.75rem] rounded-lg" />
        ))}
      </div>
      <ul aria-hidden className="border-border -mb-3 border-t">
        {[0, 1, 2].map((row) => (
          <li key={row} className={cn(CLIENT_ROW, "border-border border-b last:border-b-0")}>
            <Skeleton className="h-3.5 w-28 max-w-full" />
            <Skeleton className="h-1.5 w-full rounded-full" />
            <Skeleton className="h-3 w-14 max-w-full" />
          </li>
        ))}
      </ul>
    </LandingCard>
  );
}

// Where your deliverables sit ---------------------------------------------------------------------

const PLAIN_CARD = "border-border bg-card flex min-w-0 flex-col rounded-xl border py-1";
const HEAD =
  "flex min-h-11 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-4 pt-3 pb-1 sm:px-5";
/** A bar row: the name (and its small line) and the value; the track under them on a phone. */
const BAR_ROW =
  "border-border grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-2.5 [&+&]:border-t md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_4rem] sm:px-5";

function CardHead({ id, title, note }: { id: string; title: string; note?: ReactNode }) {
  return (
    <div className={HEAD}>
      <h2 id={id} className="text-sm font-semibold">
        {title}
      </h2>
      {note ? <span className="text-muted-foreground text-xs">{note}</span> : null}
    </div>
  );
}

/** A stage's open deliverables and the longest wait there (client-work's `sitLongest`). */
export type SitStage = { stage: string; count: number; longestDays: number };

export function DeliverablesSit({ rows }: { rows: readonly SitStage[] }) {
  const open = rows.reduce((sum, row) => sum + row.count, 0);
  const most = rows.reduce((max, row) => Math.max(max, row.count), 0);
  const ordered = [...rows].sort((a, b) => b.count - a.count || b.longestDays - a.longestDays);
  return (
    <section
      aria-labelledby="admin-sit-title"
      className={PLAIN_CARD}
      data-slot="admin-deliverables-sit"
    >
      <CardHead
        id="admin-sit-title"
        title="Where your deliverables sit"
        note={open > 0 ? openByStageWords(open) : undefined}
      />
      {ordered.length === 0 ? (
        <p
          className="text-muted-foreground flex min-h-11 items-center px-4 py-2.5 text-sm sm:px-5"
          data-slot="admin-sit-none"
        >
          Nothing open is waiting at a stage
        </p>
      ) : (
        <ul>
          {ordered.map((row) => {
            const longest = longestWords(row.longestDays);
            return (
              <li key={row.stage} className={BAR_ROW} data-slot="admin-sit-row">
                <span className="min-w-0">
                  <span className="block truncate text-sm" title={row.stage}>
                    {row.stage}
                  </span>
                  {longest ? (
                    <small className="text-muted-foreground block text-xs">{longest}</small>
                  ) : null}
                </span>
                <span className="text-right text-sm font-medium whitespace-nowrap tabular-nums md:order-last">
                  {row.count}
                </span>
                <span
                  aria-hidden
                  className="bg-neutral-soft relative col-span-full h-2 rounded-full md:col-span-1"
                >
                  <i
                    className="bg-neutral/55 absolute inset-y-0 left-0 rounded-full"
                    style={{ width: `${most > 0 ? (row.count / most) * 100 : 0}%` }}
                  />
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function DeliverablesSitSkeleton() {
  return (
    <section aria-hidden className={PLAIN_CARD} data-slot="admin-deliverables-sit-loading">
      <div className={HEAD}>
        <span className="text-sm font-semibold">Where your deliverables sit</span>
        <Skeleton className="h-3 w-24 max-w-full" />
      </div>
      {[0, 1, 2].map((row) => (
        <div key={row} className={BAR_ROW}>
          <span className="flex flex-col gap-1">
            <Skeleton className="h-3.5 w-20 max-w-full" />
            <Skeleton className="h-3 w-24 max-w-full" />
          </span>
          <Skeleton className="h-3.5 w-4 max-w-full md:order-last" />
          <Skeleton className="col-span-full h-2 rounded-full md:col-span-1" />
        </div>
      ))}
    </section>
  );
}

// Tasks you can see -------------------------------------------------------------------------------

export type TaskTile = {
  slot: string;
  label: string;
  value: string;
  /** "better, was 18%", or who holds the overdue ones. */
  note: string;
  /** Red: overdue now (the only red, the colour rule). */
  bad?: boolean;
  href?: string;
};

const TILE =
  "bg-card border-border flex min-h-[4.75rem] min-w-0 flex-col gap-0.5 rounded-lg border px-3 py-2";

export function TaskTiles({ tiles, versus }: { tiles: readonly TaskTile[]; versus: string }) {
  return (
    <section aria-labelledby="admin-tasks-title" data-slot="admin-task-tiles">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h2 id="admin-tasks-title" className="text-sm font-semibold">
          Tasks you can see
        </h2>
        <span className="text-muted-foreground text-xs">{versus}</span>
      </div>
      {/* Two tiles a row; one when two of 9rem do not fit (large system text, PR #223). */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-2">
        {tiles.map((tile) => {
          const body = (
            <>
              <span className="text-muted-foreground text-xs">{tile.label}</span>
              <b
                className={cn(
                  "text-2xl leading-tight font-semibold tabular-nums",
                  tile.bad && "text-danger",
                )}
              >
                {tile.value}
              </b>
              <span className="text-muted-foreground text-xs">{tile.note}</span>
            </>
          );
          return tile.href ? (
            <DrillLink
              key={tile.slot}
              href={tile.href}
              data-slot={tile.slot}
              className={cn(
                TILE,
                "active:bg-muted/60 focus-visible:ring-ring outline-none focus-visible:ring-2",
              )}
            >
              {body}
            </DrillLink>
          ) : (
            <div key={tile.slot} className={TILE} data-slot={tile.slot}>
              {body}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function TaskTilesSkeleton({ versus }: { versus: string }) {
  return (
    <section aria-hidden data-slot="admin-task-tiles-loading">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <span className="text-sm font-semibold">Tasks you can see</span>
        <span className="text-muted-foreground text-xs">{versus}</span>
      </div>
      {/* Two tiles a row; one when two of 9rem do not fit (large system text, PR #223). */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-2">
        {[0, 1, 2, 3].map((tile) => (
          <div key={tile} className={TILE}>
            <Skeleton className="h-3 w-20 max-w-full" />
            <Skeleton className="my-1 h-6 w-10 max-w-full" />
            <Skeleton className="h-3 w-24 max-w-full" />
          </div>
        ))}
      </div>
    </section>
  );
}

// Who is loaded this week -------------------------------------------------------------------------

export type LoadPerson = { memberId: string; name: string; open: number; overdue: number };

const DOT_CAP = 24;

function Dots({ open, overdue }: { open: number; overdue: number }) {
  const shown = Math.min(open, DOT_CAP);
  return (
    <span
      role="img"
      aria-label={overdue > 0 ? `${open} open, ${overdue} overdue` : `${open} open`}
      className="inline-flex flex-wrap justify-end gap-[3px]"
    >
      {Array.from({ length: shown }, (_, index) => (
        <i
          key={index}
          className={cn(
            "block size-2 rounded-full",
            index < overdue ? "bg-danger" : "bg-neutral/55",
          )}
        />
      ))}
    </span>
  );
}

const LOAD_ROW =
  "border-border grid min-h-11 grid-cols-[minmax(4rem,1fr)_minmax(0,60%)] items-center gap-3 px-4 py-2.5 text-sm sm:px-5";

export function LoadThisWeek({
  groups,
}: {
  groups: readonly { label: string; people: readonly LoadPerson[] }[];
}) {
  const shown = groups.filter((group) => group.people.length > 0);
  return (
    <section aria-labelledby="admin-load-title" className={PLAIN_CARD} data-slot="admin-load">
      <CardHead
        id="admin-load-title"
        title="Who is loaded this week"
        note="open tasks due by Sunday"
      />
      {shown.length === 0 ? (
        <p
          className="text-muted-foreground flex min-h-11 items-center px-4 py-2.5 text-sm sm:px-5"
          data-slot="admin-load-none"
        >
          Nobody has open tasks due this week
        </p>
      ) : (
        shown.map((group, index) => (
          <div key={group.label}>
            <p
              className={cn(
                "text-muted-foreground px-4 text-xs sm:px-5",
                index > 0 ? "pt-2" : undefined,
              )}
            >
              {group.label}
            </p>
            <ul>
              {group.people.map((person) => (
                <li
                  key={person.memberId}
                  className="[&+&]:border-border [&+&]:border-t"
                  data-slot="admin-load-row"
                >
                  <DrillLink
                    href={`/tasks/all?person=${person.memberId}`}
                    className={cn(
                      LOAD_ROW,
                      "active:bg-muted/60 focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset",
                    )}
                  >
                    <span className="truncate">{person.name}</span>
                    <Dots open={person.open} overdue={person.overdue} />
                  </DrillLink>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}

export function LoadThisWeekSkeleton() {
  return (
    <section aria-hidden className={PLAIN_CARD} data-slot="admin-load-loading">
      <div className={HEAD}>
        <span className="text-sm font-semibold">Who is loaded this week</span>
        <span className="text-muted-foreground text-xs">open tasks due by Sunday</span>
      </div>
      <p className="px-4 text-xs sm:px-5">
        <Unseen>Employees</Unseen>
      </p>
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className={LOAD_ROW}>
          <Skeleton className="h-3.5 w-20 max-w-full" />
          <Skeleton className="h-2 w-16 max-w-full rounded-full" />
        </div>
      ))}
    </section>
  );
}
