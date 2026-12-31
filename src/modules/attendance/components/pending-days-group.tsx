"use client";

import { WifiOffIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";

import type { Result } from "@/core/errors";
import { getInBackground } from "@/core/http/background";
import { answered } from "@/core/ui/action/answered";
import { ApprovalGroup, type ApprovalWaiting } from "@/core/ui/composites/approval-group";
import { ReviewFacts, ReviewSheet } from "@/core/ui/composites/review-sheet";
import { APPROVAL_ROW_BUTTON } from "@/core/ui/composites/row-metrics";
import { Button } from "@/core/ui/primitives/button";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { postKeepalive } from "@/core/ui/keepalive";
import { displayName } from "@/core/lib/display-name";
import { UNDO_MS } from "@/core/ui/delayed-sends";
import { toastResult } from "@/core/ui/toast";

import { clearLate } from "../actions/hours";
import { historyDate } from "../domain/history";
import { reviewWeek, type ReviewContext } from "../domain/review-context";
import {
  approvedLabel,
  canClearLate,
  dayIdOf,
  pendingDetail,
  pendingOutcome,
  pendingShort,
  pendingTimes,
  pendingWas,
  type PendingDay,
  saysAsked,
  withLateCleared,
} from "../domain/review";

import { ClearLateButton } from "./clear-late-button";
import { clearLateToast } from "./clear-late-toast";
import type { CorrectTarget } from "./correct-day-dialog";
import { CorrectDayDialogLazy } from "./correct-day-dialog-lazy";
import { ReviewWeek } from "./review-week";
import { daysInBatch, onBatchEnd, RoutineApproveAll } from "./routine-days-row";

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
 *
 * **A Late first tried in time with no network** (v7.2, owner 23 Dec 2026) says "no network" beside the
 * name and carries **Clear Late** in Approve's place; "Approve as late" and Correct… are in the panel.
 * Cleared, the day is on time and still waits for Approve; Undo puts the Late back.
 *
 * **A day somebody asked to leave early on, once it is over** (v5.1.3, owner 31 Dec 2026) says so in its one
 * line, "Leaving early · Wed 30", and Approve or Correct… settles the day and the ask together. The day may
 * have been approved before they asked (`decided`): the same line, and Approve answers the ask alone.
 */
export function PendingDaysGroup({
  days: read,
  today,
  preview = false,
  waiting,
  names,
  routine = [],
  landing,
}: {
  days: PendingDay[];
  today: string;
  /**
   * The routine days among `days` (`routineSelection`, the Owner's Today rule): Approvals' one
   * "Approve 5 on time…" covers exactly these (owner 19 Dec 2026). None: no such button.
   */
  routine?: readonly PendingDay[];
  /** The day the alert "asked to leave early" lands on (`#early-leave`), once its ask is part of a day. */
  landing?: string | undefined;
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
  // sent once, by whichever took it first. A batch started on Today, or before this list was left, holds its
  // days here too: offered again, an Undo of one of them said undone, and the batch had approved it.
  const [batchHeld, setBatchHeld] = useState<ReadonlySet<string>>(() => new Set(daysInBatch()));
  useEffect(
    () =>
      onBatchEnd((outcome) => {
        // Approved: they stay faded until the list is read again and they are gone from it.
        if ("undone" in outcome || !outcome.ok) setBatchHeld(new Set());
      }),
    [],
  );
  const [rowHeld, setRowHeld] = useState<ReadonlySet<string>>(() => new Set());
  // The Lates cleared here, until the list is read again and says so itself.
  const [cleared, setCleared] = useState<ReadonlySet<string>>(() => new Set());
  const [seen, setSeen] = useState(read);
  if (seen !== read) {
    setSeen(read);
    setCleared(new Set());
    if (batchHeld.size > 0) {
      setBatchHeld(new Set(read.map((day) => day.id).filter((id) => batchHeld.has(id))));
    }
  }
  const days = read.map((day) => (cleared.has(day.id) ? withLateCleared(day) : day));
  const [clearErrors, setClearErrors] = useState<Readonly<Record<string, string>>>({});
  const router = useRouter();
  const review = days.find((day) => day.id === reviewId) ?? null;
  const context = review ? contexts[dayIdOf(review)] : undefined;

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
  const firstIds = days.slice(0, PREFETCHED).map(dayIdOf).join(",");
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

  // Which lines were an ask's, for a send that leaves when the list, read again, may not have the line any more.
  const askLines = useRef<Set<string>>(new Set());
  useEffect(() => {
    for (const day of read) if (saysAsked(day)) askLines.current.add(day.id);
  }, [read]);

  const nameOf = (day: PendingDay) => names[day.memberId] ?? displayName(day.memberName);

  /** Cleared: the row says Present at once, with Undo; "Approve n on time" follows the re-read. */
  function lateCleared(day: PendingDay, row: Element | null) {
    // A button that is sending is greyed, and a greyed button gives up the focus: to nothing, then.
    const mine = document.activeElement === document.body || row?.contains(document.activeElement);
    flushSync(() => setCleared((current) => new Set(current).add(day.id)));
    // The button that was tapped is Approve now: the focus stays on the row's button.
    if (mine) {
      row?.querySelector<HTMLButtonElement>('[data-slot="approval-approve"]')?.focus({
        preventScroll: true,
      });
    }
    // Its own panel alone, not another that was opened meanwhile. And after the flush: closed inside it, the
    // layer would be gone before the action says it has committed, and the next Back would do nothing.
    setReviewId((open) => (open === day.id ? null : open));
    offerUndo(day);
    router.refresh();
  }

  function offerUndo(day: PendingDay) {
    toast.success(`Late cleared for ${nameOf(day)}`, {
      id: clearLateToast(day.id),
      duration: UNDO_MS,
      action: { label: "Undo", onClick: () => void putBack(day) },
    });
  }

  async function putBack(day: PendingDay) {
    // The tap takes the message away, and a new one of the same name within its fade would go with it.
    const faded = new Promise((resolve) => setTimeout(resolve, TOAST_FADE_MS));
    const result = await answered(() => clearLate({ dayId: dayIdOf(day), undo: true }));
    toastResult(result, { success: `${nameOf(day)} is late again` });
    if (result.ok) {
      setCleared((current) => new Set([...current].filter((id) => id !== day.id)));
    } else if (result.error.code === "INTERNAL") {
      // No answer, or the database was given up on: here it is again, to be tried again.
      await faded;
      if (!approving.current.has(day.id)) offerUndo(day);
      return;
    }
    router.refresh();
  }

  // Approved (or on its way): the Late can't be put back under it, so that Undo goes.
  const approving = useRef<ReadonlySet<string>>(new Set());
  useEffect(() => {
    approving.current = new Set([...rowHeld, ...batchHeld]);
    for (const id of approving.current) toast.dismiss(clearLateToast(id));
  }, [rowHeld, batchHeld]);

  const clearButton = (day: PendingDay, place: "row" | "panel") => (
    <ClearLateButton
      dayId={dayIdOf(day)}
      place={place}
      className={place === "row" ? APPROVAL_ROW_BUTTON : undefined}
      onCleared={(row) => lateCleared(day, row)}
      onError={(message) => setClearErrors((current) => ({ ...current, [day.id]: message }))}
    />
  );

  /** The day behind a line is what the panel's context is about. */
  function prefetchLine(id: string) {
    const line = days.find((day) => day.id === id);
    if (line) prefetch(dayIdOf(line));
  }

  function openReview(id: string) {
    setReviewId(id);
    prefetchLine(id);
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
          // Not under one left early: that is one line (owner, 31 Dec 2026), and the panel has the note.
          note: !preview && day.note && !day.asked ? `“${day.note}”` : undefined,
          marker: canClearLate(day) ? <NoNetworkMark /> : undefined,
          first: canClearLate(day) ? clearButton(day, "row") : undefined,
          firstError: canClearLate(day) ? clearErrors[day.id] || undefined : undefined,
          approvedLabel: approvedLabel(day),
          anchor: day.id === landing ? "early-leave" : undefined,
          waiting: waiting[day.id],
        }))}
        // An ask is settled only from the line that says it, with its day; any other line is the day alone.
        approve={(id) =>
          postKeepalive<null>(APPROVE_URL, { kind: askLines.current.has(id) ? "early" : "day", id })
        }
        // No plain Approve all here: only the on-time days go together, as on Today (owner 19 Dec
        // 2026); a proposed absence, a late start or a half day is decided on its own row.
        headerAction={
          preview ? undefined : (
            <RoutineApproveAll
              days={routine.filter((day) => !rowHeld.has(day.id))}
              held={read.some((day) => batchHeld.has(day.id))}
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
        onIntent={prefetchLine}
      />
      <ReviewSheet
        open={review !== null}
        onOpenChange={(open) => {
          if (open) return;
          setReviewId(null);
          // Correct… asked for while its code was still coming: closed, it must not open by itself later.
          setCorrect(null);
        }}
        title={review ? `${review.memberName}` : ""}
        person={review ? { memberId: review.memberId } : undefined}
        description={review ? historyDate(review.workDate) : undefined}
        actions={
          review ? (
            <>
              <Button
                variant="secondary"
                onClick={() =>
                  setCorrect({
                    dayId: dayIdOf(review),
                    askId: saysAsked(review) ? review.id : undefined,
                    memberName: review.memberName,
                    workDate: review.workDate,
                    current: review.decided ? review.finalStatus : pendingOutcome(review),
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
                variant={canClearLate(review) ? "secondary" : "approve"}
                commits
                data-slot="review-approve"
                data-dismiss=""
                onClick={() => {
                  const id = review.id;
                  setReviewId(null);
                  approveHandle.current?.(id);
                }}
              >
                {canClearLate(review) ? "Approve as late" : "Approve"}
              </Button>
              {canClearLate(review) ? clearButton(review, "panel") : null}
            </>
          ) : null
        }
      >
        {review ? (
          <ReviewFacts
            facts={[
              pendingWas(review),
              ...(review.note ? [{ label: "Their note", value: review.note }] : []),
              ...pendingTimes(review),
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
      <CorrectDayDialogLazy
        target={correct}
        onOpenChange={(open) => (open ? null : setCorrect(null))}
        onCorrected={() => setReviewId(null)}
      />
    </>
  );
}

/** Longer than sonner's own way out (200 ms). */
const TOAST_FADE_MS = 300;

/** Beside the name, so the row keeps its lines: their phone had no signal when they first tried. */
function NoNetworkMark() {
  return (
    <span
      data-slot="day-no-network"
      className="text-muted-foreground inline-flex shrink-0 items-center gap-1 text-xs whitespace-nowrap"
    >
      <WifiOffIcon aria-hidden className="size-3.5" />
      no network
    </span>
  );
}
