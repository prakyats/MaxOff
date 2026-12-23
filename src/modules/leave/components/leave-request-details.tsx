"use client";

import { WaitingSign } from "@/core/ui/composites/plain-list";
import { StatusBadge } from "@/core/ui/composites/status-badge";

import {
  HALF_LABELS,
  LEAVE_ENDED_MESSAGE,
  leaveDates,
  leaveDecisionNote,
  leaveHasEnded,
  leaveKind,
  type LeaveListEntry,
  type LeavePair,
  leaveStateLabel,
  leaveTitle,
  type OwnLeaveRequest,
  PAIR_TITLE,
  pairDiffers,
  pairHalfLine,
} from "../domain/requests";

/**
 * One leave request opened, as its panel says it: the member's own (`OwnLeaveList`) and, in the Owner's
 * words, someone else's (`MemberLeaveList` on a person's page). Shared, so the two say one thing.
 */

/** "the morning": a split day's half, as a button names it; "this half" for an older half day. */
export function halfName(request: OwnLeaveRequest): string {
  return request.half ? `the ${HALF_LABELS[request.half].toLowerCase()}` : "this half";
}

/** A split day is named as one leave. */
export function entryTitle(entry: LeaveListEntry): string {
  return entry.kind === "pair" ? PAIR_TITLE : leaveTitle(entry.request);
}

/** Where a request stands in its panel: one that waits, under the hourglass (22 Dec 2026). */
function StandsAt({ request }: { request: OwnLeaveRequest }) {
  if (request.state === "submitted") return <WaitingSign words="Waiting" />;
  // A granted cancellation is not a refusal: keep it out of the danger tone.
  const neutral = request.requestsCancellation && request.state === "cancelled";
  return (
    <StatusBadge
      status={request.state}
      label={leaveStateLabel(request)}
      {...(neutral ? { tone: "neutral" } : {})}
    />
  );
}

/** One request: its dates, where it stands, what kind it is, why, and the decision. */
function LeaveDetails({
  request,
  today,
  forOwner = false,
}: {
  request: OwnLeaveRequest;
  today: string;
  /** The Owner reads someone else's: the same facts, turned around. */
  forOwner?: boolean;
}) {
  const kind = leaveKind(request);
  const note = leaveDecisionNote(request, forOwner);
  return (
    <dl className="flex flex-col gap-3">
      <div className="flex justify-between gap-4">
        <dt className="text-muted-foreground">Dates</dt>
        <dd className="text-right">{leaveDates(request.startDate, request.endDate)}</dd>
      </div>
      <div className="flex justify-between gap-4">
        <dt className="text-muted-foreground">Status</dt>
        <dd className="text-right">
          <StandsAt request={request} />
        </dd>
      </div>
      {kind ? (
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground shrink-0">Request</dt>
          <dd className="text-right">{kind}</dd>
        </div>
      ) : null}
      {request.reason ? (
        <div className="flex flex-col gap-1">
          <dt className="text-muted-foreground">{forOwner ? "Their reason" : "Your reason"}</dt>
          <dd className="break-words">{request.reason}</dd>
        </div>
      ) : null}
      {note ? <Decision note={note} /> : null}
      {request.hasOpenChange ? (
        <p className="text-muted-foreground">
          {forOwner
            ? "A change to this leave is waiting for you in Approvals."
            : "A change to this leave is waiting for the Owner."}
        </p>
      ) : null}
      {!forOwner && leaveHasEnded(request, today) ? (
        <p className="text-muted-foreground">{LEAVE_ENDED_MESSAGE}</p>
      ) : null}
    </dl>
  );
}

function Decision({ note }: { note: string }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-muted-foreground">Decision</dt>
      <dd className="break-words" data-slot="leave-decision-note">
        {note}
      </dd>
    </div>
  );
}

/** The halves of a split day, one line each: which half and what it is, then where it stands. */
function PairHalves({ pair, forOwner }: { pair: LeavePair; forOwner: boolean }) {
  return (
    <ul className="flex flex-col gap-2" data-slot="leave-pair-halves">
      {pair.halves.map((half) => {
        const note = leaveDecisionNote(half, forOwner);
        return (
          <li key={half.id} data-slot="leave-pair-half" className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <span>{pairHalfLine(half)}</span>
              <StandsAt request={half} />
            </div>
            {pairDiffers(pair) && note ? (
              <p className="text-muted-foreground text-xs break-words">{note}</p>
            ) : null}
            {half.hasOpenChange ? (
              <p className="text-muted-foreground text-xs">
                {forOwner
                  ? "A change to this half is waiting for you in Approvals."
                  : "A change to this half is waiting for the Owner."}
              </p>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** A split day opened: the date, each half, the reason, the decision. */
function PairDetails({
  pair,
  today,
  forOwner = false,
}: {
  pair: LeavePair;
  today: string;
  forOwner?: boolean;
}) {
  const [first] = pair.halves;
  if (!first) return null;
  const note = pairDiffers(pair) ? null : leaveDecisionNote(first, forOwner);
  const ended = !forOwner && pair.halves.some((half) => leaveHasEnded(half, today));
  return (
    <dl className="flex flex-col gap-3">
      <div className="flex justify-between gap-4">
        <dt className="text-muted-foreground">Date</dt>
        <dd className="text-right">{leaveDates(first.startDate, first.endDate)}</dd>
      </div>
      <div className="flex flex-col gap-2">
        <dt className="text-muted-foreground">Halves</dt>
        <dd>
          <PairHalves pair={pair} forOwner={forOwner} />
        </dd>
      </div>
      {first.reason ? (
        <div className="flex flex-col gap-1">
          <dt className="text-muted-foreground">{forOwner ? "Their reason" : "Your reason"}</dt>
          <dd className="break-words">{first.reason}</dd>
        </div>
      ) : null}
      {note ? <Decision note={note} /> : null}
      {ended ? <p className="text-muted-foreground">{LEAVE_ENDED_MESSAGE}</p> : null}
    </dl>
  );
}

/** An entry opened, whichever it is. */
export function EntryDetails({
  entry,
  today,
  forOwner = false,
}: {
  entry: LeaveListEntry;
  today: string;
  forOwner?: boolean;
}) {
  return entry.kind === "pair" ? (
    <PairDetails pair={entry.pair} today={today} forOwner={forOwner} />
  ) : (
    <LeaveDetails request={entry.request} today={today} forOwner={forOwner} />
  );
}
