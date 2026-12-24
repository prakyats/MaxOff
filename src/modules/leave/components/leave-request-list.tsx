"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { PlaneIcon } from "lucide-react";
import { Fragment, useState } from "react";

import { displayName } from "@/core/lib/display-name";
import { DataTable, type MobileCard } from "@/core/ui/composites/data-table";
import { EmptyState } from "@/core/ui/composites/empty-state";
import { ReasonDialog } from "@/core/ui/composites/reason-dialog";
import { Button } from "@/core/ui/primitives/button";
import { toastResult } from "@/core/ui/toast";

import { ownerCancelLeave } from "../actions/review";
import {
  groupLeavePairs,
  leaveDates,
  leaveDecisionNote,
  leaveKind,
  type LeaveListEntry,
  type LeavePair,
  leaveTitle,
  type OwnLeaveRequest,
  PAIR_TITLE,
  pairDiffers,
} from "../domain/requests";
import { ownerLeaveActions } from "../domain/review";

import {
  entryDates,
  EntryDetails,
  entryTitle,
  halfName,
  PairHalves,
  PairState,
  RequestState,
} from "./leave-request-details";
import { OwnerEditLeaveDialog } from "./owner-edit-leave-dialog";

type DialogState =
  | { kind: "none" }
  | { kind: "owner-edit"; request: OwnLeaveRequest }
  | { kind: "owner-cancel"; request: OwnLeaveRequest };

/**
 * One person's leave requests on their page (People, task 2.4), as the Owner reads them: newest first, one
 * page at a time (the page and its pager are the route's), with Edit and Cancel on approved leave
 * (`ownerLeaveActions()`, mirroring `leave_owner_edit` / `leave_owner_cancel`). The member's own list on
 * /leave is `OwnLeaveList`; the two share what a request says when it is opened.
 *
 * v2.0.1: the two halves of a split day ("Full day: ½ comp + ½ leave", one `pair_id`) are **one
 * card**, with each half as a line under it, its own state and its own actions, named for the half
 * ("Cancel the morning").
 */
export function LeaveRequestList({
  requests,
  today,
  owner,
}: {
  requests: OwnLeaveRequest[];
  today: string;
  /**
   * The person's name, for the wording, and their comp leave balance today, so the edit dialog greys
   * out comp leave with no credit (3c review).
   */
  owner: { name: string; compDays?: number | undefined };
}) {
  const [dialog, setDialog] = useState<DialogState>({ kind: "none" });
  const close = () => setDialog({ kind: "none" });

  /**
   * `half` names a split day's half in the buttons' words: in the card's sheet the label says it
   * ("Cancel the morning"); on the table's half line, where the line says it, only the accessible
   * name does.
   */
  function buttons(
    request: OwnLeaveRequest,
    layout: "row" | "sheet",
    half?: { name: string; visible: boolean },
  ) {
    const actions = ownerLeaveActions(request);
    if (!actions.edit && !actions.cancel) return null;
    const size = layout === "row" ? "sm" : "default";
    const edit = half ? `Edit ${half.name}` : "Edit";
    const cancel = half ? `Cancel ${half.name}` : "Cancel leave";
    return (
      <>
        {actions.edit ? (
          <Button
            variant="secondary"
            size={size}
            aria-label={half && !half.visible ? edit : undefined}
            onClick={() => setDialog({ kind: "owner-edit", request })}
          >
            {half && !half.visible ? "Edit" : edit}
          </Button>
        ) : null}
        {actions.cancel ? (
          <Button
            variant="destructive"
            size={size}
            aria-label={half && !half.visible ? cancel : undefined}
            onClick={() => setDialog({ kind: "owner-cancel", request })}
          >
            {half && !half.visible ? "Cancel" : cancel}
          </Button>
        ) : null}
      </>
    );
  }

  /** The card's sheet actions for a split day: each half's own. */
  const pairActions = (pair: LeavePair) => (
    <>
      {pair.halves.map((half) => (
        <Fragment key={half.id}>
          {buttons(half, "sheet", { name: halfName(half), visible: true })}
        </Fragment>
      ))}
    </>
  );

  const columns: ColumnDef<LeaveListEntry>[] = [
    {
      id: "leave",
      header: "Leave",
      enableSorting: false,
      cell: ({ row }) => {
        const entry = row.original;
        if (entry.kind === "pair") {
          return (
            <div className="flex min-w-0 flex-col gap-2">
              <p className="font-medium">{PAIR_TITLE}</p>
              <PairHalves
                pair={entry.pair}
                forOwner
                buttons={(half) => buttons(half, "row", { name: halfName(half), visible: false })}
              />
            </div>
          );
        }
        const kind = leaveKind(entry.request);
        return (
          <div className="min-w-0">
            <p className="font-medium">{leaveTitle(entry.request)}</p>
            {kind ? <p className="text-muted-foreground text-xs">{kind}</p> : null}
          </div>
        );
      },
    },
    {
      id: "dates",
      header: "Dates",
      enableSorting: false,
      cell: ({ row }) => {
        // PP-crew-9 (V5b): a decision's reason (a refusal, a cancellation) is its own muted line
        // under the dates, not wrapped under the status chip.
        const entry = row.original;
        const lead = entry.kind === "pair" ? entry.pair.halves[0] : entry.request;
        // A split day's halves carry their own notes once they differ (`PairHalves`).
        const note =
          lead && !(entry.kind === "pair" && pairDiffers(entry.pair))
            ? leaveDecisionNote(lead, true)
            : null;
        return (
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="whitespace-nowrap">{entryDates(entry)}</span>
            {note ? (
              <p
                data-slot="leave-row-note"
                className="text-muted-foreground max-w-80 text-xs break-words"
              >
                {note}
              </p>
            ) : null}
          </div>
        );
      },
    },
    {
      id: "state",
      header: "Status",
      enableSorting: false,
      size: 140,
      cell: ({ row }) =>
        row.original.kind === "pair" ? (
          <PairState pair={row.original.pair} />
        ) : (
          <RequestState request={row.original.request} />
        ),
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      enableSorting: false,
      // A split day's own actions are on its half lines.
      cell: ({ row }) => (
        <div className="flex justify-end gap-2">
          {row.original.kind === "pair" ? null : buttons(row.original.request, "row")}
        </div>
      ),
    },
  ];

  // A split day's card has the same two lines as any other (the skeleton traces them): its
  // halves, each with its state and actions, are one tap deeper, in the sheet.
  const mobile: MobileCard<LeaveListEntry> = {
    title: entryTitle,
    subtitle: entryDates,
    trailing: (entry) =>
      entry.kind === "pair" ? (
        <PairState pair={entry.pair} dot />
      ) : (
        <RequestState request={entry.request} dot />
      ),
    detail: (entry) => <EntryDetails entry={entry} today={today} forOwner />,
    detailTitle: entryTitle,
    actions: (entry) =>
      entry.kind === "pair" ? pairActions(entry.pair) : buttons(entry.request, "sheet"),
  };
  const entries = groupLeavePairs(requests);

  return (
    <>
      <DataTable
        columns={columns}
        data={entries}
        getRowId={(entry) => entry.id}
        caption={`${owner.name}'s leave requests`}
        pageSize={0}
        mobile={mobile}
        mobilePageSize={entries.length || 1}
        emptyState={
          <EmptyState
            icon={PlaneIcon}
            title="No leave requests yet"
            description={`${displayName(owner.name)} has not asked for leave.`}
          />
        }
      />
      {dialog.kind === "owner-edit" ? (
        <OwnerEditLeaveDialog
          key={dialog.request.id}
          request={dialog.request}
          memberName={owner.name}
          compDays={owner.compDays}
          onClose={close}
        />
      ) : null}
      <ReasonDialog
        open={dialog.kind === "owner-cancel"}
        onOpenChange={(open) => (open ? undefined : close())}
        title="Cancel this leave?"
        description={
          dialog.kind === "owner-cancel"
            ? `${leaveTitle(dialog.request)} on ${leaveDates(dialog.request.startDate, dialog.request.endDate)}. ${owner.name} will see this reason.`
            : undefined
        }
        label="Reason"
        placeholder={`${owner.name} will see this reason.`}
        submitLabel="Cancel leave"
        destructive
        cancelLabel="Keep it"
        onSubmit={async (reason) => {
          if (dialog.kind !== "owner-cancel") return;
          return toastResult(await ownerCancelLeave({ requestId: dialog.request.id, reason }), {
            success: "Leave cancelled",
          });
        }}
      />
    </>
  );
}
