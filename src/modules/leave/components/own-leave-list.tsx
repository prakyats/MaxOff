"use client";

import { PlaneIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";

import { cn } from "@/core/lib/utils";
import { ConfirmDialog } from "@/core/ui/composites/confirm-dialog";
import { EmptyState } from "@/core/ui/composites/empty-state";
import {
  FoldRow,
  PlainCard,
  PlainGroup,
  PlainRow,
  WaitingSign,
} from "@/core/ui/composites/plain-list";
import { ReviewSheet } from "@/core/ui/composites/review-sheet";
import { StatusDot } from "@/core/ui/composites/status-badge";
import { Button } from "@/core/ui/primitives/button";
import { Label } from "@/core/ui/primitives/label";
import { Textarea } from "@/core/ui/primitives/textarea";
import { toastResult } from "@/core/ui/toast";

import { requestLeaveCancellation, withdrawLeave } from "../actions/leave";
import { LEAVE_REASON_MAX_LENGTH } from "../domain/limits";
import { ownLeaveGroups, ownLeaveRow } from "../domain/own-list";
import {
  groupLeavePairs,
  LEAVE_ENDED_HINT,
  leaveDates,
  leaveHasEnded,
  type LeaveListEntry,
  leavePairActions,
  leaveRequestActions,
  leaveTitle,
  type OwnLeaveRequest,
  PAIR_TITLE,
} from "../domain/requests";

import { LeaveFormDialog } from "./leave-form-dialog";
import { entryTitle, EntryDetails, halfName } from "./leave-request-details";
import { OWN_LEAVE_COLUMNS, OWN_LEAVE_NAMES } from "./own-leave-layout";

type DialogState =
  | { kind: "none" }
  | { kind: "change"; request: OwnLeaveRequest }
  | { kind: "cancel"; request: OwnLeaveRequest }
  | { kind: "withdraw"; request: OwnLeaveRequest };

/**
 * The member's own leave, one page at a time (owner 23 Dec 2026): **Coming up**, the nearest first, then
 * **Past**, by date; the ones they took back are the list's last line, folded, on every page and all of them
 * ("7 withdrawn"). A row says the dates, what it is and
 * where it stands; it opens its panel, which holds the rest and what they can still do: Change, Ask to
 * cancel, Withdraw. What is offered comes from `leaveRequestActions()`, which mirrors the transition
 * functions, so nothing here is refused by the database for a reason the screen could have known.
 *
 * A split day ("Full day: ½ comp + ½ leave", one `pair_id`) is one row; its halves are in the panel, with one
 * Withdraw while it waits and each half's own actions once it is approved.
 */
export function OwnLeaveList({
  requests,
  today,
}: {
  /** The page's own, then every one they took back (`own_leave_page()`). */
  requests: OwnLeaveRequest[];
  today: string;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogState>({ kind: "none" });
  const [folded, setFolded] = useState(true);
  const close = () => setDialog({ kind: "none" });
  // Done: the panel closes with its question, and the list says how the leave stands now.
  const sent = () => setOpenId(null);

  const entries = groupLeavePairs(requests);
  const open = entries.find((entry) => entry.id === openId) ?? null;
  const actions = open ? entryActions(open, today, setDialog) : [];
  const { ahead, past, withdrawn } = ownLeaveGroups(entries, today);

  if (entries.length === 0) {
    return (
      <EmptyState
        icon={PlaneIcon}
        title="No leave requests yet"
        description="Request a day, a range or a half day. The Owner approves it, and you can change or cancel it later."
      />
    );
  }

  const row = (entry: LeaveListEntry) => (
    <Row key={entry.id} entry={entry} today={today} onOpen={() => setOpenId(entry.id)} />
  );
  // Every page has all of them, so the number is always the whole one.
  const takenBack =
    withdrawn.length > 0 ? (
      <>
        <FoldRow
          slot="leave-withdrawn"
          open={!folded}
          onToggle={() => setFolded((value) => !value)}
        >
          {withdrawn.length} withdrawn
        </FoldRow>
        {folded ? null : withdrawn.map(row)}
      </>
    ) : null;
  return (
    <div role="group" aria-label="Your leave requests">
      {ahead.length > 0 ? (
        <PlainGroup
          id="leave-ahead"
          title="Coming up"
          columns={OWN_LEAVE_COLUMNS}
          names={OWN_LEAVE_NAMES}
        >
          {ahead.map(row)}
        </PlainGroup>
      ) : null}
      {past.length > 0 ? (
        <PlainGroup
          id="leave-past"
          title="Past"
          columns={OWN_LEAVE_COLUMNS}
          names={ahead.length > 0 ? undefined : OWN_LEAVE_NAMES}
        >
          {past.map(row)}
          {takenBack}
        </PlainGroup>
      ) : takenBack ? (
        // Nothing past on this page: they are not past for that, so the line stands on its own.
        <PlainCard
          slot="leave-taken-back"
          label="Requests you took back"
          columns={OWN_LEAVE_COLUMNS}
        >
          {takenBack}
        </PlainCard>
      ) : null}
      {requests.some((request) => leaveHasEnded(request, today)) ? (
        <p
          data-slot="leave-ended-hint"
          className="text-muted-foreground mt-3 hidden text-sm md:block"
        >
          {LEAVE_ENDED_HINT}
        </p>
      ) : null}

      <ReviewSheet
        open={open !== null}
        onOpenChange={(next) => (next ? undefined : setOpenId(null))}
        title={open ? entryTitle(open) : ""}
        // Settled or past leave offers nothing: no empty foot under it.
        actions={actions.length > 0 ? actions : null}
      >
        {open ? <EntryDetails entry={open} today={today} /> : null}
      </ReviewSheet>

      {dialog.kind === "change" ? (
        <LeaveFormDialog
          key={dialog.request.id}
          today={today}
          original={dialog.request}
          onClose={close}
          onSent={sent}
        />
      ) : null}
      {dialog.kind === "cancel" ? (
        <CancelLeaveDialog
          key={dialog.request.id}
          request={dialog.request}
          onClose={close}
          onSent={sent}
        />
      ) : null}
      {dialog.kind === "withdraw" ? (
        <ConfirmDialog
          destructive
          open
          onOpenChange={(next) => (next ? undefined : close())}
          title="Withdraw this request?"
          description={
            // v2.0.1: a waiting split day goes back whole (`leave_withdraw` withdraws its partner).
            dialog.request.pairId &&
            requests.some(
              (other) =>
                other.pairId === dialog.request.pairId &&
                other.id !== dialog.request.id &&
                other.state === "submitted",
            )
              ? `${PAIR_TITLE} on ${leaveDates(dialog.request.startDate, dialog.request.endDate)}. Both halves are withdrawn, and the Owner will no longer see them.`
              : `${leaveTitle(dialog.request)} on ${leaveDates(dialog.request.startDate, dialog.request.endDate)}. The Owner will no longer see it.`
          }
          confirmLabel="Withdraw request"
          onConfirm={async () => {
            const result = await withdrawLeave({ requestId: dialog.request.id });
            if (toastResult(result, { success: "Request withdrawn" })) sent();
          }}
        />
      ) : null}
    </div>
  );
}

/** "Mon 28 Dec · Leave · 1 day · Waiting": in columns on a laptop, two lines on a phone. */
function Row({
  entry,
  today,
  onOpen,
}: {
  entry: LeaveListEntry;
  today: string;
  onOpen: () => void;
}) {
  const row = ownLeaveRow(entry, today);
  if (!row) return null;
  const more = [row.about, row.note].filter(Boolean).join(" · ");
  return (
    <PlainRow slot="leave-row" id={entry.id} onOpen={onOpen} inColumns>
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5 @min-[38rem]/list:contents">
        <span
          data-slot="leave-row-dates"
          // Whole before anything else: a long standing goes under it on a phone.
          className="min-w-0 flex-auto font-medium tabular-nums @min-[38rem]/list:whitespace-nowrap"
        >
          {row.dates}
        </span>
        <span className="text-muted-foreground order-last min-w-0 basis-full @min-[38rem]/list:order-none">
          {row.what}
          {/* On a phone what a change is about stands with what it is; beside where it stands on a laptop. A
              narrow window or a small tablet has no room beside it, and says the rest here too. */}
          <span className="@min-[38rem]/list:hidden">
            {row.about ? ` · ${row.about}` : null}
            {row.note ? (
              <span data-slot="leave-row-more" className="hidden break-words md:inline">
                {" · "}
                {row.note}
              </span>
            ) : null}
          </span>
        </span>
        <span data-slot="leave-row-state" className="max-w-full min-w-0 shrink-0">
          {row.waiting ? <WaitingSign words="Waiting" className="align-top" /> : null}
          {row.word ? (
            <StatusDot
              status={row.status}
              label={row.word}
              className={cn("max-w-full align-top text-sm", row.quiet && "text-muted-foreground")}
            />
          ) : null}
          {more ? (
            <span
              data-slot="leave-row-note"
              className="text-muted-foreground hidden break-words @min-[38rem]/list:inline"
            >
              {row.waiting || row.word ? " · " : null}
              {more}
            </span>
          ) : null}
        </span>
      </span>
    </PlainRow>
  );
}

type Choose = (dialog: DialogState) => void;

/** What the member can still do with it, at the foot of its panel: its buttons, none when it is settled. */
function entryActions(entry: LeaveListEntry, today: string, onChoose: Choose): ReactNode[] {
  if (entry.kind === "single") return requestActions(entry.request, today, onChoose);
  const { withdrawId } = leavePairActions(entry.pair, today);
  const waiting = entry.pair.halves.find((half) => half.id === withdrawId);
  return [
    // A waiting split day goes back whole.
    ...(waiting ? [withdrawButton(waiting, onChoose)] : []),
    ...entry.pair.halves.flatMap((half) => requestActions(half, today, onChoose, halfName(half))),
  ];
}

/** One request's own: Change, Ask to cancel, Withdraw; a split day's half says which half it is. */
function requestActions(
  request: OwnLeaveRequest,
  today: string,
  onChoose: Choose,
  half?: string,
): ReactNode[] {
  const can = leaveRequestActions(request, today);
  return [
    ...(can.change
      ? [
          <Button
            key={`change-${request.id}`}
            variant="secondary"
            onClick={() => onChoose({ kind: "change", request })}
          >
            {half ? `Change ${half}` : "Change"}
          </Button>,
        ]
      : []),
    ...(can.cancel
      ? [
          <Button
            key={`cancel-${request.id}`}
            variant="destructive"
            onClick={() => onChoose({ kind: "cancel", request })}
          >
            {half ? `Ask to cancel ${half}` : "Ask to cancel"}
          </Button>,
        ]
      : []),
    ...(can.withdraw && !half ? [withdrawButton(request, onChoose)] : []),
  ];
}

function withdrawButton(request: OwnLeaveRequest, onChoose: Choose): ReactNode {
  return (
    <Button
      key={`withdraw-${request.id}`}
      variant="destructive"
      onClick={() => onChoose({ kind: "withdraw", request })}
    >
      Withdraw
    </Button>
  );
}

/** Asking the Owner to cancel approved leave: a new request, the leave stays until they decide. */
function CancelLeaveDialog({
  request,
  onClose,
  onSent,
}: {
  request: OwnLeaveRequest;
  onClose: () => void;
  onSent: () => void;
}) {
  const [reason, setReason] = useState("");
  const reasonId = useId();
  return (
    <ConfirmDialog
      destructive
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title="Ask to cancel this leave?"
      description={`${leaveTitle(request)} on ${leaveDates(request.startDate, request.endDate)}. It stays approved until the Owner decides.`}
      confirmLabel="Ask to cancel"
      cancelLabel="Keep it"
      onConfirm={async () => {
        const result = await requestLeaveCancellation({ requestId: request.id, reason });
        if (toastResult(result, { success: "Cancellation sent to the Owner" })) onSent();
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={reasonId}>Reason (optional)</Label>
        <Textarea
          id={reasonId}
          rows={3}
          maxLength={LEAVE_REASON_MAX_LENGTH}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </div>
    </ConfirmDialog>
  );
}
