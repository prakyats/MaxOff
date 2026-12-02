import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { type AvatarPerson, PersonAvatar } from "@/core/ui/composites/person-avatar";
import { DrillLink } from "@/core/ui/composites/drill-link";

import {
  type AdminFacts,
  approveWords,
  type BoardBar,
  type BoardClient,
  type BoardFacts,
  type BoardGroup,
  boardBar,
  clientKeyNumber,
  EMPTY_ADMIN_FACTS,
  openCount,
  PACE_STATUS_LABELS,
  paceStatus,
  type PaceStatus,
  paceWords,
  percentOf,
  type Tone,
  trendArrow,
} from "../domain/owner-reports";

/**
 * Client work By Admin, the card the owner approved on 1 Dec 2026
 * (`docs/design/reports-at-a-glance-sample.html`, "By Admin"): the team strip, then one card per
 * Admin in name order (Yours last). Each card: the Admin, their clients and deliverables, the
 * status (a red or amber edge for Behind or At risk), a ring "done of N", the four open parts
 * (Overdue, No date, On track, On hold), the bar of all five that adds up to N, the month clock
 * (what is not done, and the pace), the facts row and the clients worst first. Colour rule
 * (DESIGN.md): red only for overdue, amber for no date and at risk, never decorative; trends are
 * neutral (the arrow carries them). Hand-drawn SVG and tokens only. A server component.
 */

const STATUS_CHIP: Record<PaceStatus, string> = {
  behind: "bg-danger/10 text-danger",
  "at-risk": "bg-attention-soft text-attention",
  "on-track": "bg-success-soft text-success",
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

/** The ring: the share done, "17 / of 24 done" in it (the approved card). */
function DoneRing({ done, planned }: { done: number; planned: number }) {
  const value = percentOf(done, planned) ?? 0;
  return (
    <div
      role="img"
      aria-label={planned === 0 ? "Nothing planned" : `${done} of ${planned} done (${value}%)`}
      data-slot="done-ring"
      className="relative size-24 shrink-0 sm:size-28"
    >
      <svg viewBox="0 0 100 100" aria-hidden className="size-full -rotate-90">
        <circle
          cx="50"
          cy="50"
          r="42"
          fill="none"
          strokeWidth="10"
          className="stroke-neutral-soft"
        />
        <circle
          cx="50"
          cy="50"
          r="42"
          fill="none"
          strokeWidth="10"
          pathLength={100}
          strokeDasharray={`${value} ${100 - value}`}
          strokeLinecap={value > 0 && value < 100 ? "round" : "butt"}
          className="stroke-success"
        />
      </svg>
      <span className="absolute inset-0 grid place-content-center text-center leading-none">
        <span className="text-2xl font-semibold tabular-nums">{done}</span>
        <span className="text-muted-foreground mt-1 text-xs">of {planned} done</span>
      </span>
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
        note={points(onTime, prevOnTime) ?? `${totals.doneOnTime} of ${totals.done} done`}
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

const TONE_TEXT: Record<Tone, string> = {
  good: "text-success",
  warn: "text-attention",
  bad: "text-danger",
  quiet: "text-muted-foreground",
};

/**
 * The five parts in the owner's order, done (green), overdue (red), no date (amber), on track
 * (grey) and on hold (hatched), with a hair of space between them; they add up to the planned.
 */
function PartsBar({
  bar,
  label,
  className,
}: {
  bar: BoardBar;
  label?: string;
  className?: string;
}) {
  const parts: [keyof BoardBar, string][] = [
    ["done", "bg-success"],
    ["overdue", "bg-danger"],
    ["noDate", "bg-attention"],
    ["onTrack", "bg-neutral/40"],
    ["held", "held-stripes"],
  ];
  return (
    <div
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-slot="parts-bar"
      className={cn("bg-neutral-soft flex w-full gap-px overflow-hidden rounded-full", className)}
    >
      {parts.map(([part, tone]) =>
        bar[part] > 0 ? (
          <span
            key={part}
            data-part={part}
            className={cn("h-full", tone)}
            style={{ width: `${bar[part]}%` }}
          />
        ) : null,
      )}
    </div>
  );
}

function PartCount({
  label,
  value,
  swatch,
  tone,
}: {
  label: string;
  value: number;
  swatch: string;
  tone?: Tone;
}) {
  return (
    <div
      className="flex min-w-0 items-baseline gap-1.5 text-sm whitespace-nowrap sm:gap-2"
      data-slot="admin-card-count"
    >
      <span aria-hidden className={cn("size-2.5 shrink-0 self-center rounded-sm", swatch)} />
      <strong
        className={cn(
          "text-right text-lg font-semibold tabular-nums sm:min-w-[1.4em] sm:text-xl",
          value > 0 && tone ? TONE_TEXT[tone] : undefined,
        )}
      >
        {value}
      </strong>
      <span className="text-muted-foreground">{label}</span>
    </div>
  );
}

function FactBox({ value, label }: { value: ReactNode; label: ReactNode }) {
  return (
    <div className="bg-muted/60 text-muted-foreground min-w-0 rounded-lg px-2.5 py-2 text-xs">
      <b className="text-foreground block text-base leading-tight font-semibold tabular-nums">
        {value}
      </b>
      {label}
    </div>
  );
}

/** "today", "1 day", "4 days": how long ago the oldest escalation was told. */
function agoWords(days: number): string {
  if (days <= 0) return "today";
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

/** One Admin's card (the approved design). */
export function AdminCard({
  group,
  person,
  facts,
  share,
  daysLeft,
  clockWords,
  periodWords,
  versus,
  toldDays,
}: {
  group: BoardGroup;
  /** The Admin (or, for Yours, the Owner): the avatar. */
  person: AvatarPerson | null;
  facts: AdminFacts | null;
  /** The share of the period gone (0–100). */
  share: number;
  /** Days left in the period counting today; null once it has ended (no pace then). */
  daysLeft: number | null;
  /** "this month", "at month end". */
  clockWords: string;
  /** "this month", "in October 2026": the sub-line's period. */
  periodWords: string;
  versus: string;
  /** Days since the oldest escalation was told (IST), when there is one. */
  toldDays: number | null;
}) {
  const totals = group.totals;
  const yours = group.adminId === null;
  const card = facts ?? { adminId: group.adminId, ...EMPTY_ADMIN_FACTS };
  const open = totals.planned - totals.done - totals.held;
  const pace = paceWords(totals, share, daysLeft);
  const onTime = percentOf(totals.doneOnTime, totals.done);
  const prevOnTime = percentOf(totals.prevDoneOnTime, totals.prevDone);
  const clients = group.clients.length;
  return (
    <article
      id={adminCardId(group)}
      aria-label={yours ? "Your clients" : `${group.name}'s clients`}
      data-slot="admin-work-card"
      data-status={group.status}
      className={cn(
        "border-border bg-card grid min-w-0 scroll-mt-20 grid-cols-[minmax(0,1fr)] gap-3 rounded-xl border px-4 py-4 sm:px-5",
        group.status === "behind" && "border-l-danger border-l-4",
        group.status === "at-risk" && "border-l-attention border-l-4",
      )}
    >
      <header className="flex flex-wrap items-center gap-2.5">
        {person ? (
          <PersonAvatar person={person} size={40} />
        ) : (
          <span aria-hidden className="bg-muted size-10 shrink-0 rounded-full" />
        )}
        <h3 className="min-w-0 flex-1 text-base leading-tight font-semibold">
          {yours ? "Your clients" : `${group.name}'s clients`}
          <span
            className="text-muted-foreground block text-xs font-normal"
            data-slot="admin-card-sub"
          >
            {clients} {clients === 1 ? "client" : "clients"} · {totals.planned}{" "}
            {totals.planned === 1 ? "deliverable" : "deliverables"} {periodWords}
          </span>
        </h3>
        <StatusChip status={group.status} />
      </header>

      <div className="flex flex-wrap items-center gap-3 sm:gap-4">
        <DoneRing done={totals.done} planned={totals.planned} />
        <div
          className="grid min-w-0 flex-1 basis-48 grid-cols-[repeat(auto-fit,minmax(min(100%,6rem),1fr))] gap-x-2 gap-y-1.5 sm:gap-x-3.5"
          data-slot="admin-card-counts"
        >
          <PartCount label="Overdue" value={totals.overdue} swatch="bg-danger" tone="bad" />
          <PartCount label="No date" value={totals.noDate} swatch="bg-attention" tone="warn" />
          <PartCount label="On track" value={totals.onTrack} swatch="bg-neutral/40" />
          <PartCount label="On hold" value={totals.held} swatch="held-stripes" />
        </div>
      </div>

      <PartsBar
        bar={boardBar(totals)}
        label={`${totals.done} done, ${totals.overdue} overdue, ${totals.noDate} no date, ${totals.onTrack} on track, ${totals.held} on hold`}
        className="h-3"
      />

      <div data-slot="month-clock">
        {daysLeft !== null ? (
          <div aria-hidden className="bg-neutral-soft relative mb-1.5 h-1.5 rounded-full">
            <span
              className="bg-neutral/40 absolute inset-y-0 left-0 rounded-full"
              style={{ width: `${share}%` }}
            />
            <span
              className="bg-foreground absolute -top-1 h-3.5 w-[3px] rounded-sm"
              style={{
                left: `calc(${percentOf(totals.done, totals.planned) ?? 0}% - 1px)`,
              }}
            />
          </div>
        ) : null}
        <p className="flex flex-wrap justify-between gap-2 text-sm">
          <span>
            <b className="font-semibold">{open} not done</b> {clockWords}
          </span>
          {pace ? (
            <span className={cn("font-medium", TONE_TEXT[pace.tone])} data-slot="pace">
              {pace.text}
            </span>
          ) : null}
        </p>
      </div>

      <div className="grid grid-cols-3 gap-2" data-slot="admin-card-facts">
        <FactBox
          value={onTime === null ? "—" : `${onTime}%`}
          label={
            onTime !== null && prevOnTime !== null
              ? `On time · ${trendArrow(onTime, prevOnTime)} ${versus}`
              : "On time"
          }
        />
        <FactBox value={approveWords(card.approveMedianHours)} label="Approves in" />
        <FactBox value={card.sentBack} label="Sent back" />
      </div>

      {card.escalated > 0 ? (
        <p
          className="flex flex-wrap justify-between gap-2 text-sm"
          data-slot="admin-card-escalated"
        >
          <span className="text-danger font-semibold">
            {card.escalated} {card.escalated === 1 ? "escalation" : "escalations"} open
          </span>
          {toldDays !== null ? (
            <span className="text-muted-foreground">told {agoWords(toldDays)}</span>
          ) : null}
        </p>
      ) : null}

      <ul className="border-border border-t" data-slot="admin-work-clients">
        {group.clients.map((client) => (
          <ClientRow key={client.clientId} client={client} />
        ))}
      </ul>
    </article>
  );
}

function ClientRow({ client }: { client: BoardClient }) {
  const key = clientKeyNumber(client);
  return (
    <li
      data-slot="admin-work-client"
      data-status={paceStatus(client)}
      className="border-border border-b py-1 last:border-b-0"
    >
      <DrillLink
        href={`/clients/${client.clientId}`}
        className="focus-visible:ring-ring grid min-h-11 grid-cols-[minmax(0,1fr)_minmax(0,3.5rem)_auto] items-center gap-2.5 rounded-sm py-1.5 text-sm outline-none focus-visible:ring-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,5.25rem)_auto]"
      >
        <span className="truncate">{client.clientName}</span>
        <PartsBar bar={boardBar(client)} className="h-1.5" />
        <span className={cn("text-xs whitespace-nowrap", TONE_TEXT[key.tone])}>{key.text}</span>
      </DrillLink>
    </li>
  );
}
