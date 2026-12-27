"use client";

import { useRef, useState } from "react";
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
  pendingLeaveShort,
  type PendingLeave,
  pendingPairHalves,
  pendingLeaveTitle,
  shortDates,
} from "../domain/review";

/** The route behind the delayed send (`app/api/approvals/approve`): it outlives the page. */
const APPROVE_URL = "/api/approvals/approve";

/**
 * The Leave group of Approvals (task 2.4): requests waiting for the Owner, oldest first, a name and the
 * dates (owner 22 Dec 2026). Approve is instant with Undo, and the days that keep an earlier decision
 * are named once the approval is recorded. The row opens the request in a sheet with Approve, which
 * takes the row's own path, and Reject (a reason the member will read); the dialog is held here, beside
 * the sheet, so back closes it first (ARCHITECTURE §14.2 a). A clash with leave already approved comes back on the row with the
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
  onPage = false,
}: {
  requests: PendingLeave[];
  /** On the person's own Leave tab: "Needs you", a row is its dates; no name, photo or link to that tab. */
  onPage?: boolean;
  /** The Owner's Today: the same rows for its one list, "Leave" before the dates (2026-10-09). */
  preview?: boolean;
  /** Each request's waiting words, worked out on the server. */
  waiting: Readonly<Record<string, ApprovalWaiting>>;
  /** Each member as a row names them: the first name (`core/lib/short-name`). */
  names: Readonly<Record<string, string>>;
  /** Today's IST date: this month's name is left out of a row's dates. */
  today: string;
}) {
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const approveHandle = useRef<((id: string) => void) | null>(null);
  const review = requests.find((request) => request.id === reviewId) ?? null;
  const rejecting = requests.find((request) => request.id === rejectId) ?? null;

  return (
    <>
      <ApprovalGroup
        id="leave"
        heading={onPage ? "Needs you" : "Leave"}
        noun={{ one: "request", other: "requests" }}
        rows={requests.map((request) => ({
          id: request.id,
          ...(onPage
            ? {
                whose: names[request.memberId] ?? displayName(request.memberName),
                title: shortDates(request.startDate, request.endDate),
                subtitle: pendingLeaveTitle(request),
              }
            : {
                title: names[request.memberId] ?? request.memberName,
                avatar: {
                  id: request.memberId,
                  name: request.memberName,
                  avatarFileId: request.memberAvatarFileId ?? null,
                },
                subtitle: preview
                  ? pendingLeaveDetail(request, today)
                  : pendingLeaveShort(request, today),
              }),
          approvedLabel: approvedLeaveLabel(request, displayName(request.memberName)),
          waiting: waiting[request.id],
        }))}
        approve={(requestId) =>
          postKeepalive<{ keptDates: string[] }>(APPROVE_URL, { kind: "leave", id: requestId })
        }
        approveAll={preview ? undefined : (requestIds) => approveLeaves({ requestIds })}
        onApproved={(_, data) => {
          const note = keptDatesNote(data.keptDates);
          if (note) toast.info(note);
        }}
        onReview={setReviewId}
        layout={preview ? "rows" : "list"}
        kind="Leave"
        approveHandle={approveHandle}
      />
      <ReviewSheet
        open={review !== null}
        onOpenChange={(open) => (open ? null : setReviewId(null))}
        title={review ? pendingLeaveTitle(review) : ""}
        description={onPage ? undefined : review?.memberName}
        person={!onPage && review ? { memberId: review.memberId, under: true } : undefined}
        actions={
          review ? (
            <>
              {/* On a laptop its words line up with the panel's: the three on one line, or, with a long
                  name, the link above the two decisions, which stay together. */}
              {onPage ? null : (
                <Button variant="ghost" asChild className="soft:-ms-4 md:-ms-2.5 md:me-auto">
                  <OverlayLink href={`/people/${review.memberId}/leave`}>
                    {displayName(review.memberName)}&apos;s leave
                  </OverlayLink>
                </Button>
              )}
              <span className="contents md:flex md:gap-2">
                <Button variant="destructive" onClick={() => setRejectId(review.id)}>
                  Reject…
                </Button>
                <Button
                  variant="approve"
                  commits
                  data-slot="review-approve"
                  onClick={() => {
                    const id = review.id;
                    setReviewId(null);
                    approveHandle.current?.(id);
                  }}
                >
                  Approve
                </Button>
              </span>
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
