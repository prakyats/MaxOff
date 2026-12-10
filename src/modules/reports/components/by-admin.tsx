import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { type AvatarPerson, PersonAvatar } from "@/core/ui/composites/person-avatar";
import { DrillLink } from "@/core/ui/composites/drill-link";

import {
  type AdminFacts,
  approveWords,
  type BoardClient,
  type BoardFacts,
  type BoardGroup,
  boardBar,
  clientKeyNumber,
  EMPTY_ADMIN_FACTS,
  nextActionWords,
  openCount,
  PACE_STATUS_LABELS,
  paceStatus,
  type PaceStatus,
  percentOf,
  trendArrow,
} from "../domain/owner-reports";
import { DoneRing, MonthClock, PartCounts, PartsBar, partsLabel, TONE_TEXT } from "./glance";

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

export function StatusChip({ status }: { status: PaceStatus }) {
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

export function FactBox({ value, label }: { value: ReactNode; label: ReactNode }) {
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
  today,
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
  /** Today's IST date (the next action's day words). */
  today: string;
}) {
  const totals = group.totals;
  const yours = group.adminId === null;
  const card = facts ?? { adminId: group.adminId, ...EMPTY_ADMIN_FACTS };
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
        <PartCounts
          overdue={totals.overdue}
          noDate={totals.noDate}
          onTrack={totals.onTrack}
          held={totals.held}
          overdueEarlier={card.overdueEarlier}
        />
      </div>

      <PartsBar bar={boardBar(totals)} label={partsLabel(totals)} className="h-3" />

      <MonthClock
        facts={totals}
        share={share}
        daysLeft={daysLeft}
        clockWords={clockWords}
        action={<NextAction action={nextActionWords(card, totals, today)} />}
      />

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

/**
 * The card's next action (owner 2 Dec 2026): one tap opens the named deliverable (a drill-down,
 * §14.2); "Add dates to track deadlines" names none, so it is words only.
 */
function NextAction({ action }: { action: ReturnType<typeof nextActionWords> }) {
  if (!action) return null;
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
        "focus-visible:ring-ring -my-2.5 inline-flex min-h-11 min-w-0 items-center rounded-sm break-words outline-none hover:underline focus-visible:ring-2",
      )}
    >
      {action.text}
    </DrillLink>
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
