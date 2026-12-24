"use client";

import { PlaneIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { displayName } from "@/core/lib/display-name";
import { EmptyState } from "@/core/ui/composites/empty-state";
import { ReasonDialog } from "@/core/ui/composites/reason-dialog";
import { Button } from "@/core/ui/primitives/button";
import { toastResult } from "@/core/ui/toast";

import { ownerCancelLeave } from "../actions/review";
import {
  groupLeavePairs,
  leaveDates,
  type LeaveListEntry,
  leaveTitle,
  type OwnLeaveRequest,
} from "../domain/requests";
import { ownerLeaveActions } from "../domain/review";

import { LeaveGroups } from "./leave-groups";
import { halfName } from "./leave-request-details";
import { OwnerEditLeaveDialog } from "./owner-edit-leave-dialog";

type DialogState =
  | { kind: "none" }
  | { kind: "edit"; request: OwnLeaveRequest }
  | { kind: "cancel"; request: OwnLeaveRequest };

/**
 * One person's leave on their page, as the Owner reads it (task 2.4; `LeaveGroups`, owner 23 Dec 2026): the
 * same rows as their own list, by date. A row's panel holds the rest, with **Edit** and **Cancel leave** on
 * approved leave (`ownerLeaveActions()`, mirroring `leave_owner_edit` / `leave_owner_cancel`); a split day's
 * halves are each their own ("Cancel the morning", v2.0.1). What waits for him stands above the list
 * (`PendingLeaveGroup`).
 */
export function MemberLeaveList({
  requests,
  today,
  name,
  compDays,
  waiting,
}: {
  requests: OwnLeaveRequest[];
  today: string;
  /** The person's full name, for the wording. */
  name: string;
  /** Their comp leave today, so the edit greys out comp leave with no credit (3c review). */
  compDays: number;
  /** Something of theirs waits above: with nothing else, there is no "has not asked for leave". */
  waiting: boolean;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogState>({ kind: "none" });
  const close = () => setDialog({ kind: "none" });
  // Done: the panel closes with its question, and the list says how the leave stands now.
  const done = () => setOpenId(null);
  const entries = groupLeavePairs(requests);
  const open = entries.find((entry) => entry.id === openId) ?? null;

  if (entries.length === 0) {
    return waiting ? null : (
      <EmptyState
        icon={PlaneIcon}
        title="No leave requests yet"
        description={`${displayName(name)} has not asked for leave.`}
      />
    );
  }

  return (
    <>
      <LeaveGroups
        entries={entries}
        today={today}
        label={`${name}'s leave requests`}
        forOwner
        open={open}
        onOpen={setOpenId}
        actions={open ? entryActions(open, setDialog) : []}
      />
      {dialog.kind === "edit" ? (
        <OwnerEditLeaveDialog
          key={dialog.request.id}
          request={dialog.request}
          memberName={name}
          compDays={compDays}
          onClose={close}
          onSaved={done}
        />
      ) : null}
      <ReasonDialog
        open={dialog.kind === "cancel"}
        onOpenChange={(next) => (next ? undefined : close())}
        title="Cancel this leave?"
        description={
          dialog.kind === "cancel"
            ? `${leaveTitle(dialog.request)} on ${leaveDates(dialog.request.startDate, dialog.request.endDate)}. ${name} will see this reason.`
            : undefined
        }
        label="Reason"
        placeholder={`${name} will see this reason.`}
        submitLabel="Cancel leave"
        destructive
        cancelLabel="Keep it"
        onSubmit={async (reason) => {
          if (dialog.kind !== "cancel") return;
          const result = await ownerCancelLeave({ requestId: dialog.request.id, reason });
          if (!toastResult(result, { success: "Leave cancelled" })) return false;
          done();
        }}
      />
    </>
  );
}

/** What the Owner may still do with it, at the foot of its panel; a split day's halves each say which. */
function entryActions(entry: LeaveListEntry, onChoose: (dialog: DialogState) => void): ReactNode[] {
  return entry.kind === "single"
    ? requestActions(entry.request, onChoose)
    : entry.pair.halves.flatMap((half) => requestActions(half, onChoose, halfName(half)));
}

function requestActions(
  request: OwnLeaveRequest,
  onChoose: (dialog: DialogState) => void,
  half?: string,
): ReactNode[] {
  const can = ownerLeaveActions(request);
  return [
    ...(can.edit
      ? [
          <Button
            key={`edit-${request.id}`}
            variant="secondary"
            onClick={() => onChoose({ kind: "edit", request })}
          >
            {half ? `Edit ${half}` : "Edit"}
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
            {half ? `Cancel ${half}` : "Cancel leave"}
          </Button>,
        ]
      : []),
  ];
}
