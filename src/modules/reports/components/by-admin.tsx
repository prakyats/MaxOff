import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { DrillLink } from "@/core/ui/composites/drill-link";

import {
  type BoardClient,
  type BoardFacts,
  type BoardGroup,
  boardBar,
  isSettled,
  onTimeWords,
  openCount,
  outsideWords,
  overdueAll,
  PACE_STATUS_LABELS,
  paceStatus,
  type PaceStatus,
  percentOf,
  trendArrow,
} from "../domain/owner-reports";
import { SummaryBar } from "./client-deliverables-view";
import { ScrollToCard } from "./scroll-to-card";

/**
 * Client work By Admin, v2 (owner 30 Nov 2026: "more visually appealing and indicative; at a
 * glance the current scenario, how much is pending, each Admin's progress"): the team strip, the
 * compare bars, then one card per Admin with its status, % done ring, a bar with today's tick,
 * the pace line, small figures and the clients. Colour rule (DESIGN.md): red only for overdue,
 * amber only for at risk; trends are neutral (the arrow carries them). Hand-drawn SVG and
 * tokens only: no chart library. Server-safe except the compare rows' scroll.
 */

const STATUS_CHIP: Record<PaceStatus, string> = {
  behind: "bg-danger/10 text-danger",
  "at-risk": "bg-attention-soft text-attention",
  "on-track": "bg-muted text-muted-foreground",
};

const STATUS_DOT: Record<PaceStatus, string> = {
  behind: "bg-danger",
  "at-risk": "bg-attention",
  "on-track": "bg-success",
};

function StatusChip({ status }: { status: PaceStatus }) {
  return (
    <span
      data-slot="pace-status"
      data-status={status}
      className={cn(
        "rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        STATUS_CHIP[status],
      )}
    >
      {PACE_STATUS_LABELS[status]}
    </span>
  );
}

/** The share of the planned that is done, as a ring with the figure in it. */
function DoneRing({ percent, size = 56 }: { percent: number | null; size?: number }) {
  const value = percent ?? 0;
  return (
    <div
      role="img"
      aria-label={percent === null ? "Nothing planned" : `${value}% done`}
      data-slot="done-ring"
      className="relative shrink-0"
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 40 40" aria-hidden className="size-full -rotate-90">
        <circle
          cx="20"
          cy="20"
          r="16"
          fill="none"
          strokeWidth="5"
          className="stroke-neutral-soft"
        />
        <circle
          cx="20"
          cy="20"
          r="16"
          fill="none"
          strokeWidth="5"
          pathLength={100}
          strokeDasharray={`${value} ${100 - value}`}
          strokeLinecap={value > 0 && value < 100 ? "round" : "butt"}
          className="stroke-success"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-xs font-semibold tabular-nums">
        {percent === null ? "—" : `${value}%`}
      </span>
    </div>
  );
}

/** The four-part bar (done, on track, on hold, overdue) with a thin tick where today falls in the period. */
function TickBar({
  facts,
  share,
  className,
}: {
  facts: BoardFacts;
  share: number;
  className?: string;
}) {
  return (
    <div className={cn("relative w-full", className)}>
      <SummaryBar
        bar={boardBar(facts)}
        label={`${facts.planned} planned: ${facts.done} done, ${facts.overdue} overdue, ${facts.onTrack} on track, ${facts.held} on hold; ${Math.round(share)}% of the period has passed`}
        className="h-full"
      />
      {share > 0 && share < 100 ? (
        <span
          aria-hidden
          data-slot="today-tick"
          className="bg-foreground absolute -top-1 -bottom-1 w-0.5 rounded-full"
          style={{ left: `calc(${share}% - 1px)` }}
        />
      ) : null}
    </div>
  );
}

function Tile({
  label,
  value,
  tone = "plain",
  big = false,
  note,
}: {
  label: string;
  value: ReactNode;
  tone?: "plain" | "overdue" | "quiet";
  big?: boolean;
  note?: ReactNode;
}) {
  return (
    <div className="bg-card border-border flex min-w-0 flex-col gap-0.5 rounded-lg border px-3 py-2">
      <span className="text-muted-foreground text-xs">{label}</span>
      <span
        className={cn(
          "font-semibold tabular-nums",
          big ? "text-2xl leading-tight" : "text-lg leading-tight",
          tone === "overdue" && "text-danger",
          tone === "quiet" && "text-muted-foreground",
        )}
      >
        {value}
      </span>
      {note ? <span className="text-muted-foreground text-xs">{note}</span> : null}
    </div>
  );
}

/**
 * A. The team strip: Not done (big, the period's open: overdue + on track + on hold), Overdue
 * (red: the period's, with what is overdue from outside it apart), Done % and On time (of those
 * done), each with its trend against the period before (neutral; the arrow says which way).
 */
export function TeamStrip({ totals, versus }: { totals: BoardFacts; versus: string }) {
  const done = percentOf(totals.done, totals.planned);
  const prevDone = percentOf(totals.prevDone, totals.prevPlanned);
  const onTime = percentOf(totals.doneOnTime, totals.done);
  const prevOnTime = percentOf(totals.prevDoneOnTime, totals.prevDone);
  const points = (now: number | null, before: number | null) =>
    now === null || before === null ? null : `${trendArrow(now, before)} pts ${versus}`;
  const open = openCount(totals);
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4" data-slot="team-strip">
      <Tile
        label="Not done"
        value={open}
        big
        note={`${trendArrow(open, totals.prevOpen)} ${versus}`}
      />
      <Tile
        label="Overdue"
        value={totals.overdue}
        big
        tone={totals.overdue > 0 ? "overdue" : "quiet"}
        note={
          totals.overdueOutside > 0
            ? `+${totals.overdueOutside} from before`
            : totals.oldestOverdueDays !== null
              ? `oldest ${daysWord(totals.oldestOverdueDays)}`
              : "none"
        }
      />
      <Tile
        label="Done"
        value={done === null ? "—" : `${done}%`}
        big
        note={points(done, prevDone) ?? `${totals.done} of ${totals.planned}`}
      />
      <Tile
        label="On time"
        value={onTime === null ? "—" : `${onTime}%`}
        big
        note={points(onTime, prevOnTime) ?? onTimeWords(totals.doneOnTime, totals.done)}
      />
    </div>
  );
}

function daysWord(days: number): string {
  return days === 1 ? "1 day" : `${days} days`;
}

export function adminCardId(group: Pick<BoardGroup, "adminId">): string {
  return `admin-${group.adminId ?? "unassigned"}`;
}

/** C. One stacked bar per Admin on one scale (the most planned is full width); a tap scrolls. */
export function CompareBars({ groups }: { groups: readonly BoardGroup[] }) {
  const most = Math.max(1, ...groups.map((group) => group.totals.planned));
  return (
    <section
      aria-label="Admins compared"
      data-slot="compare-bars"
      className="border-border bg-card flex flex-col gap-2 rounded-lg border p-3"
    >
      {groups.map((group) => {
        const width = (group.totals.planned / most) * 100;
        return (
          <ScrollToCard
            key={group.adminId ?? "unassigned"}
            target={adminCardId(group)}
            label={`${group.name}: ${group.totals.done} of ${group.totals.planned} done, ${overdueAll(group.totals)} overdue`}
            className="focus-visible:ring-ring grid min-h-11 grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] items-center gap-2 rounded-md px-1 text-left text-sm outline-none focus-visible:ring-2 md:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto]"
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <span
                aria-hidden
                className={cn("size-2 shrink-0 rounded-full", STATUS_DOT[group.status])}
              />
              <span className="truncate">{group.name}</span>
            </span>
            <span className="flex h-3 items-center">
              <span style={{ width: `${Math.max(width, 2)}%` }} className="h-full">
                <SummaryBar
                  bar={boardBar(group.totals)}
                  label={`${group.name}'s bar`}
                  className="h-full"
                />
              </span>
            </span>
            <span className="text-muted-foreground text-right text-xs tabular-nums">
              {group.totals.done}/{group.totals.planned}
            </span>
          </ScrollToCard>
        );
      })}
    </section>
  );
}

/**
 * B. One Admin's card: the ring (% done), name and status, Not done large with the period's
 * overdue in red, the bar of the four parts (they add up to the planned) with today's tick, the
 * pace line and trend, the four parts as small tiles, the next 3 days, on time, the oldest
 * overdue and what is overdue from outside the period (apart, in red), then the clients.
 */
export function PacedAdminCard({
  group,
  share,
  versus,
}: {
  group: BoardGroup;
  share: number;
  versus: string;
}) {
  const facts = group.totals;
  const id = adminCardId(group);
  if (isSettled(facts)) {
    return (
      <section
        id={id}
        aria-label={group.name}
        data-slot="admin-work-card"
        data-calm=""
        className="border-border bg-card text-muted-foreground flex min-h-11 scroll-mt-20 items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-sm xl:col-span-2"
      >
        <span className="flex min-w-0 items-center gap-2">
          <h3 className="truncate font-medium">{group.name}</h3>
          <StatusChip status="on-track" />
        </span>
        <span className="shrink-0">
          {facts.planned === 0 ? "Nothing planned" : "All done"} · {group.clients.length}{" "}
          {group.clients.length === 1 ? "client" : "clients"}
        </span>
      </section>
    );
  }
  const busy = group.clients.filter((client) => !isSettled(client));
  const calm = group.clients.filter((client) => isSettled(client));
  const outside = outsideWords(facts);
  return (
    <section
      id={id}
      aria-label={group.name}
      data-slot="admin-work-card"
      data-status={group.status}
      className="border-border bg-card flex min-w-0 scroll-mt-20 flex-col gap-3 rounded-lg border p-4"
    >
      <div className="flex items-center gap-3">
        <DoneRing percent={percentOf(facts.done, facts.planned)} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex min-w-0 items-center gap-2">
            <h3 className="truncate text-sm font-semibold">{group.name}</h3>
            <StatusChip status={group.status} />
          </div>
          <p className="flex items-baseline gap-2" data-slot="admin-work-pending">
            <span className="text-2xl leading-none font-semibold tabular-nums">
              {openCount(facts)}
            </span>
            <span className="text-muted-foreground text-xs">not done of {facts.planned}</span>
            {facts.overdue > 0 ? (
              <span className="text-danger text-sm font-medium" data-slot="admin-work-overdue">
                {facts.overdue} overdue
              </span>
            ) : null}
          </p>
        </div>
      </div>
      <TickBar facts={facts} share={share} className="h-2.5" />
      <p
        className="text-muted-foreground flex flex-wrap justify-between gap-x-3 text-xs"
        data-slot="pace-line"
      >
        <span>
          Due so far {facts.dueSoFar} · done {facts.done}
        </span>
        <span>
          {trendArrow(facts.done, facts.prevDone)} done {versus}
        </span>
      </p>
      <div className="grid grid-cols-4 gap-2" data-slot="admin-work-tiles">
        <MiniTile label="Done" value={facts.done} />
        <MiniTile label="Overdue" value={facts.overdue} overdue={facts.overdue > 0} />
        <MiniTile label="On track" value={facts.onTrack} />
        <MiniTile label="On hold" value={facts.held} />
      </div>
      <p
        className="text-muted-foreground flex flex-wrap gap-x-3 text-xs"
        data-slot="admin-work-more"
      >
        {facts.dueNext3Days > 0 ? <span>{facts.dueNext3Days} due in the next 3 days</span> : null}
        <span>On time {onTimeWords(facts.doneOnTime, facts.done)}</span>
        {facts.projectsCompleted > 0 ? (
          <span>
            {facts.projectsCompleted === 1
              ? "1 project completed"
              : `${facts.projectsCompleted} projects completed`}
          </span>
        ) : null}
      </p>
      {outside || facts.oldestOverdueDays !== null ? (
        <p
          className="text-danger flex flex-wrap gap-x-3 text-xs font-medium"
          data-slot="oldest-overdue"
        >
          {outside ? <span data-slot="admin-work-outside">{outside}</span> : null}
          {facts.oldestOverdueDays !== null ? (
            <span>Oldest overdue {daysWord(facts.oldestOverdueDays)}</span>
          ) : null}
        </p>
      ) : null}
      <ul
        className="divide-border -mx-1 flex flex-col divide-y [&>li]:py-1"
        data-slot="admin-work-clients"
      >
        {busy.map((client) => (
          <BoardClientLine key={client.clientId} client={client} share={share} />
        ))}
      </ul>
      {calm.length > 0 ? (
        <details className="text-muted-foreground text-xs" data-slot="calm-clients">
          <summary className="pressable flex min-h-11 cursor-pointer items-center px-1">
            +{calm.length} {calm.length === 1 ? "client" : "clients"} all done
          </summary>
          <ul className="divide-border flex flex-col divide-y [&>li]:py-1">
            {calm.map((client) => (
              <BoardClientLine key={client.clientId} client={client} share={share} />
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

function MiniTile({
  label,
  value,
  overdue = false,
}: {
  label: string;
  value: ReactNode;
  overdue?: boolean;
}) {
  return (
    <div className="bg-muted/50 flex min-w-0 flex-col rounded-md px-2 py-1.5">
      <span
        className={cn(
          "text-base leading-tight font-semibold tabular-nums",
          overdue && "text-danger",
        )}
      >
        {value}
      </span>
      <span className="text-muted-foreground truncate text-xs">{label}</span>
    </div>
  );
}

function BoardClientLine({ client, share }: { client: BoardClient; share: number }) {
  const status = paceStatus(client);
  const calm = isSettled(client);
  // The period's overdue, with what is overdue from outside it apart (never one mixed figure).
  return (
    <li data-slot="admin-work-client" data-status={status}>
      <DrillLink
        href={`/clients/${client.clientId}`}
        className={cn(
          "focus-visible:ring-ring grid min-h-11 grid-cols-[minmax(0,1fr)_minmax(0,3.5rem)_auto] items-center gap-3 rounded-sm px-1 text-sm outline-none focus-visible:ring-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,6rem)_auto]",
          calm && "text-muted-foreground",
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          <span aria-hidden className={cn("size-2 shrink-0 rounded-full", STATUS_DOT[status])} />
          <span className="truncate">{client.clientName}</span>
        </span>
        {client.planned > 0 ? (
          <TickBar facts={client} share={share} className="h-1.5" />
        ) : (
          <span aria-hidden />
        )}
        <span className="flex flex-col items-end text-right text-xs tabular-nums">
          <span className="whitespace-nowrap">
            {calm
              ? client.planned === 0
                ? "Nothing planned"
                : "All done"
              : `${client.done}/${client.planned}`}
            {client.overdue > 0 ? (
              <span className="text-danger"> · {client.overdue} overdue</span>
            ) : null}
          </span>
          {client.overdueOutside > 0 ? (
            <span className="text-danger whitespace-nowrap">+{client.overdueOutside} earlier</span>
          ) : null}
        </span>
      </DrillLink>
    </li>
  );
}
