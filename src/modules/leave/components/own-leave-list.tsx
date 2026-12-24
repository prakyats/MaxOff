"use client";

import { PlaneIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";

import { ConfirmDialog } from "@/core/ui/composites/confirm-dialog";
import { EmptyState } from "@/core/ui/composites/empty-state";
import { Button } from "@/core/ui/primitives/button";
import { Label } from "@/core/ui/primitives/label";
import { Textarea } from "@/core/ui/primitives/textarea";
import { toastResult } from "@/core/ui/toast";

import { requestLeaveCancellation, withdrawLeave } from "../actions/leave";
import { LEAVE_REASON_MAX_LENGTH } from "../domain/limits";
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
import { LeaveGroups } from "./leave-groups";
import { halfName } from "./leave-request-details";

type DialogState =
  | { kind: "none" }
  | { kind: "change"; request: OwnLeaveRequest }
  | { kind: "cancel"; request: OwnLeaveRequest }
  | { kind: "withdraw"; request: OwnLeaveRequest };

/**
 * The member's own leave, one page at a time (`LeaveGroups`, owner 23 Dec 2026). A row's panel holds what
 * they can still do: Change, Ask to cancel, Withdraw. What is offered comes from `leaveRequestActions()`, which
 * mirrors the transition functions, so nothing here is refused by the database for a reason the screen could have known.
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
  const close = () => setDialog({ kind: "none" });
  // Done: the panel closes with its question, and the list says how the leave stands now.
  const sent = () => setOpenId(null);

  const entries = groupLeavePairs(requests);
  const open = entries.find((entry) => entry.id === openId) ?? null;
  const actions = open ? entryActions(open, today, setDialog) : [];

  if (entries.length === 0) {
    return (
      <EmptyState
        icon={PlaneIcon}
        title="No leave requests yet"
        description="Request a day, a range or a half day. The Owner approves it, and you can change or cancel it later."
      />
    );
  }

  return (
    <>
      <LeaveGroups
        entries={entries}
        today={today}
        label="Your leave requests"
        open={open}
        onOpen={setOpenId}
        actions={actions}
      />
      {requests.some((request) => leaveHasEnded(request, today)) ? (
        <p
          data-slot="leave-ended-hint"
          className="text-muted-foreground mt-3 hidden text-sm md:block"
        >
          {LEAVE_ENDED_HINT}
        </p>
      ) : null}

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
    </>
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
