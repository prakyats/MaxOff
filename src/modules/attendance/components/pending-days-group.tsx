"use client";

import { useEffect, useRef, useState } from "react";

import type { Result } from "@/core/errors";
import { getInBackground } from "@/core/http/background";
import { ApprovalGroup, type ApprovalWaiting } from "@/core/ui/composites/approval-group";
import { ReviewFacts, ReviewSheet } from "@/core/ui/composites/review-sheet";
import { Button } from "@/core/ui/primitives/button";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { postKeepalive } from "@/core/ui/keepalive";
import { displayName } from "@/core/lib/display-name";

import { historyDate } from "../domain/history";
import { reviewWeek, type ReviewContext } from "../domain/review-context";
import {
  approvedLabel,
  pendingDetail,
  pendingLabel,
  pendingLate,
  pendingOutcome,
  pendingShort,
  pendingStart,
  type PendingDay,
} from "../domain/review";

import { CorrectDayDialog, type CorrectTarget } from "./correct-day-dialog";
import { ReviewWeek } from "./review-week";
import { RoutineApproveAll } from "./routine-days-row";

/** The route behind the delayed send (`app/api/approvals/approve`): it outlives the page. */
const APPROVE_URL = "/api/approvals/approve";
/** The Review panel's context (B4): the person's week and comp leave, read when it opens. */
const CONTEXT_URL = "/api/attendance/review-context";
/** How many of Approvals' first days have their Review context read once the page is idle. */
const PREFETCHED = 6;

/**
 * The Attendance group of Approvals (task 2.4): every day waiting for the Owner, oldest first, a name
 * and what the day is ("Kiran · Absent · Fri 18", owner 22 Dec 2026). Approve is instant with Undo; the
 * row opens the day in a sheet with the context to decide on (B4, UX review 2026-10-21: when they
 * started, their note, the person's week, their comp leave) and both decisions: Approve, the sheet's
 * one solid action, which takes the row's own path (the same send with its Undo), and Correct (status +
 * a reason the member will read). The dialog is held here, beside the sheet, so the sheet stays open
 * under it and back closes them one at a time (ARCHITECTURE §14.2 a).
 */
export function PendingDaysGroup({
  days,
  today,
  preview = false,
  waiting,
  names,
  routine = [],
}: {
  days: PendingDay[];
  today: string;
  /**
   * The routine days among `days` (`routineSelection`, the Owner's Today rule): Approvals' one
   * "Approve 5 on time…" covers exactly these (owner 19 Dec 2026). None: no such button.
   */
  routine?: readonly PendingDay[];
  /** The Owner's Today: the same rows for its one list, no heading (owner 2026-10-09). */
  preview?: boolean;
  /** Each day's waiting words, worked out on the server. */
  waiting: Readonly<Record<string, ApprovalWaiting>>;
  /** Each member as a row names them: the first name (`core/lib/short-name`). */
  names: Readonly<Record<string, string>>;
}) {
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [correct, setCorrect] = useState<CorrectTarget | null>(null);
  const [contexts, setContexts] = useState<Readonly<Record<string, Result<ReviewContext>>>>({});
  const approveHandle = useRef<((id: string) => void) | null>(null);
  // The rows the on-time batch holds while its Undo runs, and those approved one at a time: a day is
  // sent once, by whichever took it first.
  const [batchHeld, setBatchHeld] = useState<ReadonlySet<string>>(() => new Set());
  const [rowHeld, setRowHeld] = useState<ReadonlySet<string>>(() => new Set());
  const review = days.find((day) => day.id === reviewId) ?? null;
  const context = review ? contexts[review.id] : undefined;

  // PP-approvals-2: the panel's context (the week, comp leave) is read before the panel opens:
  // for the first rows once Approvals is idle, and for any row the moment it is about to be
  // opened (a pointer on it, a press, focus). One read a day; a failed one is tried again.
  const asked = useRef<Set<string>>(new Set());
  function prefetch(dayId: string) {
    if (asked.current.has(dayId)) return;
    asked.current.add(dayId);
    void getInBackground<ReviewContext>(CONTEXT_URL, { day: dayId }).then((result) => {
      if (!result.ok) asked.current.delete(dayId);
      setContexts((current) => ({ ...current, [dayId]: result }));
    });
  }
  const firstIds = days
    .slice(0, PREFETCHED)
    .map((day) => day.id)
    .join(",");
  useEffect(() => {
    if (preview || firstIds === "") return;
    const ids = firstIds.split(",");
    const run = () => ids.forEach(prefetch);
    const idle = window.requestIdleCallback?.(run, { timeout: 2000 });
    const timer = idle === undefined ? window.setTimeout(run, 300) : undefined;
    return () => {
      if (idle !== undefined) window.cancelIdleCallback(idle);
      if (timer !== undefined) window.clearTimeout(timer);
    };
    // `prefetch` only reads refs and sets state; the rows on screen are the dependency.
  }, [preview, firstIds]);

  function openReview(dayId: string) {
    setReviewId(dayId);
    if (contexts[dayId]?.ok) return;
    prefetch(dayId);
  }

  return (
    <>
      <ApprovalGroup
        id="attendance"
        heading="Attendance"
        noun={{ one: "day", other: "days" }}
        rows={days.map((day) => ({
          id: day.id,
          title: names[day.memberId] ?? day.memberName,
          avatar: {
            id: day.memberId,
            name: day.memberName,
            avatarFileId: day.memberAvatarFileId ?? null,
          },
          subtitle: preview ? pendingDetail(day, today) : pendingShort(day, today),
          // Why, in their words, beside Approve, as on a request to leave early (put back 23 Dec 2026).
          note: !preview && day.note ? `“${day.note}”` : undefined,
          approvedLabel: approvedLabel(day),
          waiting: waiting[day.id],
        }))}
        approve={(dayId) => postKeepalive<null>(APPROVE_URL, { kind: "day", id: dayId })}
        // No plain Approve all here: only the on-time days go together, as on Today (owner 19 Dec
        // 2026); a proposed absence, a late start or a half day is decided on its own row.
        headerAction={
          preview ? undefined : (
            <RoutineApproveAll
              days={routine.filter((day) => !rowHeld.has(day.id))}
              onHeld={setBatchHeld}
            />
          )
        }
        heldOutside={batchHeld}
        onHeld={(ids) => setRowHeld((current) => (current.size + ids.size === 0 ? current : ids))}
        onReview={openReview}
        // Today's rows say the state and day first, with no kind before them (v3.4).
        layout={preview ? "rows" : "list"}
        approveHandle={approveHandle}
        onIntent={prefetch}
      />
      <ReviewSheet
        open={review !== null}
        onOpenChange={(open) => (open ? null : setReviewId(null))}
        title={review ? `${review.memberName}` : ""}
        description={review ? historyDate(review.workDate) : undefined}
        actions={
          review ? (
            <>
              <Button
                variant="secondary"
                onClick={() =>
                  setCorrect({
                    dayId: review.id,
                    memberName: review.memberName,
                    workDate: review.workDate,
                    current: pendingOutcome(review),
                    leaveType: null,
                    // Many members on one screen: the balance is not read here, so comp leave
                    // stays choosable and the database's refusal shows in the dialog (3c review).
                    compDays: null,
                  })
                }
              >
                Correct…
              </Button>
              <Button
                variant="approve"
                commits
                data-slot="review-approve"
                data-dismiss=""
                onClick={() => {
                  const id = review.id;
                  setReviewId(null);
                  approveHandle.current?.(id);
                }}
              >
                Approve
              </Button>
            </>
          ) : null
        }
      >
        {review ? (
          <ReviewFacts
            facts={[
              {
                label: review.submittedChoice
                  ? `${displayName(review.memberName)} chose`
                  : "Proposed",
                value: pendingLabel(review),
              },
              ...(review.note ? [{ label: "Their note", value: review.note }] : []),
              pendingStart(review),
              ...pendingLate(review),
              ...(review.onApprovedLeave
                ? [{ label: "Leave", value: "Approved leave covers this day; it stays as it is" }]
                : []),
              {
                label: "Comp leave",
                value: context?.ok ? (
                  context.data.compLeave
                ) : context ? (
                  "Not loaded"
                ) : (
                  <Skeleton className="ml-auto h-4 w-28" />
                ),
              },
            ]}
          />
        ) : null}
        {review ? (
          <ReviewWeek
            context={context}
            // The skeleton has the week's own number of lines (Monday up to today), so nothing moves.
            lines={reviewWeek([], review.workDate, today).length}
          />
        ) : null}
      </ReviewSheet>
      <CorrectDayDialog
        target={correct}
        onOpenChange={(open) => (open ? null : setCorrect(null))}
        onCorrected={() => setReviewId(null)}
      />
    </>
  );
}
