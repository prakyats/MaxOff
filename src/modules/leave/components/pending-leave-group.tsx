"use client";

import { useState } from "react";
import { toast } from "sonner";

import { ApprovalGroup, type ApprovalWaiting } from "@/core/ui/composites/approval-group";
import { OverlayLink } from "@/core/ui/composites/overlay-link";
import { ReasonDialog } from "@/core/ui/composites/reason-dialog";
import { ReviewFacts, ReviewSheet } from "@/core/ui/composites/review-sheet";
import { Button } from "@/core/ui/primitives/button";
import { toastResult } from "@/core/ui/toast";

import { postKeepalive } from "@/core/ui/keepalive";
import { displayName } from "@/core/lib/display-name";

import { approveLeaves, rejectLeave } from "../actions/review";
import { LEAVE_TYPE_LABELS, leaveDates } from "../domain/requests";
import {
  approvedLeaveLabel,
  changeOfGoneLeave,
  keptDatesNote,
  pendingLeaveDetail,
  type PendingLeave,
  pendingPairHalves,
  pendingLeaveStatus,
  pendingLeaveSubtitle,
  pendingLeaveTitle,
} from "../domain/review";

/** The route behind the delayed send (`app/api/approvals/approve`): it outlives the page. */
const APPROVE_URL = "/api/approvals/approve";

/**
 * The Leave group of Approvals (task 2.4): requests waiting for the Owner, oldest first. Approve
 * is instant with Undo, and the days that keep an earlier decision are named once the approval
 * is recorded. Review opens the request in a sheet whose one action is Reject (a reason the
 * member will read); the dialog is held here, beside the sheet, so back closes it first
 * (ARCHITECTURE §14.2 a). A clash with leave already approved comes back on the row with the
 * message naming it; the sheet links to the person's leave, where the Owner cancels or edits it.
 * v2.0.1: a waiting split day ("Full day · ½ comp (morning) + ½ leave") is one row
 * (`listPendingRequests` merges its halves): its one Approve or Reject decides both halves.
 */
export function PendingLeaveGroup({
  requests,
  preview = false,
  waiting,
  names,
  today,
}: {
  requests: PendingLeave[];
  /**
   * The Owner's Today: compact rows for its one list (kind, name, detail, how long it waited,
   * Approve with Undo; a tap opens Review), no heading and no Approve all (owner 2026-10-09).
   */
  preview?: boolean;
  /** Each request's waiting words on the Owner's Today, worked out on the server. */
  waiting?: Readonly<Record<string, ApprovalWaiting>>;
  /** Each member as a Today row names them: the first name (`core/lib/short-name`). */
  names?: Readonly<Record<string, string>>;
  /** Today's IST date: this month's name is left out of a Today row's dates. */
  today?: string;
}) {
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const review = requests.find((request) => request.id === reviewId) ?? null;
  const rejecting = requests.find((request) => request.id === rejectId) ?? null;

  return (
    <>
      <ApprovalGroup
        id="leave"
        heading="Leave"
        noun={{ one: "request", other: "requests" }}
        rows={requests.map((request) =>
          preview
            ? {
                // A compact row leads with the person: what they ask for and when is the detail.
                id: request.id,
                title: names?.[request.memberId] ?? request.memberName,
                avatar: {
                  id: request.memberId,
                  name: request.memberName,
                  avatarFileId: request.memberAvatarFileId ?? null,
                },
                subtitle: pendingLeaveDetail(request, today),
                status: "submitted",
                statusLabel: pendingLeaveStatus(request),
                approvedLabel: approvedLeaveLabel(request, displayName(request.memberName)),
                waiting: waiting?.[request.id],
              }
            : {
                id: request.id,
                title: pendingLeaveTitle(request),
                avatar: {
                  id: request.memberId,
                  name: request.memberName,
                  avatarFileId: request.memberAvatarFileId ?? null,
                },
                subtitle: pendingLeaveSubtitle(request),
                status: "submitted",
                statusLabel: pendingLeaveStatus(request),
                approvedLabel: approvedLeaveLabel(request, displayName(request.memberName)),
              },
        )}
        approve={(requestId) =>
          postKeepalive<{ keptDates: string[] }>(APPROVE_URL, { kind: "leave", id: requestId })
        }
        approveAll={preview ? undefined : (requestIds) => approveLeaves({ requestIds })}
        onApproved={(_, data) => {
          const note = keptDatesNote(data.keptDates);
          if (note) toast.info(note);
        }}
        onReview={setReviewId}
        layout={preview ? "rows" : "group"}
        kind="Leave"
      />
      <ReviewSheet
        open={review !== null}
        onOpenChange={(open) => (open ? null : setReviewId(null))}
        title={review ? pendingLeaveTitle(review) : ""}
        description={review?.memberName}
        actions={
          review ? (
            <>
              <Button variant="ghost" asChild>
                <OverlayLink href={`/people/${review.memberId}/leave`}>
                  {displayName(review.memberName)}&apos;s leave
                </OverlayLink>
              </Button>
              <Button variant="destructive" onClick={() => setRejectId(review.id)}>
                Reject…
              </Button>
            </>
          ) : null
        }
      >
        {review ? (
          <div className="flex flex-col gap-4">
            <ReviewFacts
              facts={[
                { label: "Dates", value: leaveDates(review.startDate, review.endDate) },
                ...(review.pair
                  ? [{ label: "Halves", value: pendingPairHalves(review.pair.compHalf) }]
                  : []),
                ...(review.original
                  ? [
                      {
                        label: review.requestsCancellation ? "Cancels" : "Changes",
                        value: `${LEAVE_TYPE_LABELS[review.original.type]} on ${leaveDates(review.original.startDate, review.original.endDate)}`,
                      },
                    ]
                  : []),
                ...(review.reason ? [{ label: "Their reason", value: review.reason }] : []),
              ]}
            />
            {changeOfGoneLeave(review) ? (
              <p data-slot="leave-gone-note" className="text-muted-foreground">
                The original was cancelled; this is approved as a new leave.
              </p>
            ) : null}
          </div>
        ) : null}
      </ReviewSheet>
      <ReasonDialog
        open={rejecting !== null}
        onOpenChange={(open) => (open ? null : setRejectId(null))}
        title={rejecting ? `Reject ${displayName(rejecting.memberName)}'s request?` : "Reject"}
        description={
          rejecting
            ? `${pendingLeaveTitle(rejecting)} on ${leaveDates(rejecting.startDate, rejecting.endDate)}.${rejecting.pair ? " Both halves are rejected." : ""} ${rejecting.memberName} will see this reason.`
            : undefined
        }
        label="Reason"
        placeholder={`${rejecting?.memberName ?? "They"} will see this reason.`}
        submitLabel="Reject request"
        destructive
        onSubmit={async (reason) => {
          if (!rejecting) return;
          const done = toastResult(await rejectLeave({ requestId: rejecting.id, reason }), {
            success: "Request rejected",
          });
          if (done) setReviewId(null);
          return done;
        }}
      />
    </>
  );
}
