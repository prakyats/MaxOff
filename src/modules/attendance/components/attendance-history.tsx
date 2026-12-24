"use client";

import { CalendarCheckIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { replaceViewAddress } from "@/core/ui/navigation/view-address";
import { EmptyState } from "@/core/ui/composites/empty-state";
import { ReviewSheet } from "@/core/ui/composites/review-sheet";
import { useAction } from "@/core/ui/action/use-action";
import { Button } from "@/core/ui/primitives/button";
import { displayName } from "@/core/lib/display-name";
import { toastResult } from "@/core/ui/toast";

import { approveDay } from "../actions/review";
import { SPLIT_DAY } from "../domain/choices";
import {
  approveDayLabel,
  describeHistoryDay,
  type HistoryDay,
  historyDate,
  type Viewpoint,
} from "../domain/history";

import { CorrectDayDialog, type CorrectTarget } from "./correct-day-dialog";
import { DayReviewContext } from "./day-review-context";
import { DayRows } from "./day-rows";
import { DayTimeline } from "./day-timeline";

/**
 * One person's attendance on their page (People, task 2.4), one IST month, a line a day (`DayRows`, owner
 * 23 Dec 2026) in the Owner's words; the month pager is the route's. A row has the day, its times and what
 * was not ordinary; **it opens its day** (V5b-D): event by event, what they chose, what the Owner decided and
 * why, and what their leave changed, with **Correct** on any day (WORKFLOWS §1: any state, reason required)
 * and, on a day waiting for him, **Approve** beside it: the same `attendance_decide()` Approvals uses, with
 * Approvals' context (their week and comp leave, PP-person-4). The member's own month on /leave/attendance is
 * `OwnAttendanceDays`.
 */
export function AttendanceHistory({
  days,
  monthName,
  today,
  viewpoint,
  focusDay,
}: {
  days: HistoryDay[];
  /**
   * v3.12 (locked design, owner 8 Dec): a day the person's month calendar opened (`?day=`). Its
   * sheet is open on arrival; the address then drops `day`, so a reload or back never reopens it.
   */
  focusDay?: string | undefined;
  /** "September 2026", for the empty state. */
  monthName: string;
  /** The IST date. */
  today: string;
  /** Whose month it is, as the Owner reads it. */
  viewpoint: Extract<Viewpoint, { kind: "owner" }>;
}) {
  const [openId, setOpenId] = useState<string | null>(
    () => days.find((day) => day.workDate === focusDay)?.id ?? null,
  );
  useEffect(() => {
    if (!focusDay) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("day")) return;
    url.searchParams.delete("day");
    replaceViewAddress(`${url.pathname}${url.search}${url.hash}`);
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const open = days.find((day) => day.id === openId) ?? null;
  // Held here, beside the day's panel: back closes the form first (ARCHITECTURE §14.2 a).
  const [correct, setCorrect] = useState<CorrectTarget | null>(null);
  const owner = viewpoint;

  const approve = useAction(async (day: HistoryDay) => {
    const result = await approveDay({ dayId: day.id });
    toastResult(result, {
      success: `Approved ${displayName(owner.name)}'s ${historyDate(day.workDate)}`,
    });
    if (result.ok) setOpenId(null);
  });

  const correctDay = (day: HistoryDay) => {
    setCorrect({
      dayId: day.id,
      memberName: owner.name,
      workDate: day.workDate,
      current: day.finalStatus ?? day.submittedChoice,
      leaveType: leaveStatusOf(day),
      // v2.0.1: a half day starts from its half and its ½ comp, so saving it as it is changes nothing.
      ...(day.finalStatus === "half_day" && day.leave
        ? { currentHalf: day.leave.half, currentComp: day.leave.comp }
        : {}),
      // v2.0.1: a day off as two halves; ½ comp + ½ leave starts from "Full day: ½ comp + ½ leave"
      // and its comp half, so saving it unchanged books nothing twice.
      ...(day.leave?.second
        ? {
            split: true,
            ...(day.leave.comp !== day.leave.second.comp
              ? {
                  current: SPLIT_DAY,
                  currentHalf: day.leave.comp
                    ? (day.leave.half ?? "morning")
                    : (day.leave.second.half ?? "afternoon"),
                }
              : {}),
          }
        : {}),
      compDays: owner.compDays ?? null,
    });
  };

  /** The day panel's actions: Approve (a waiting day) and Correct. */
  const panelActions = (day: HistoryDay) => {
    const approveLabel = approveDayLabel(day);
    return (
      <>
        {approveLabel ? (
          <Button
            variant="approve"
            commits
            data-slot="history-approve"
            disabled={approve.pending}
            onClick={() => approve.run(day)}
          >
            {approveLabel}
          </Button>
        ) : null}
        <Button variant="secondary" data-slot="history-correct" onClick={() => correctDay(day)}>
          Correct…
        </Button>
      </>
    );
  };

  if (days.length === 0) {
    return (
      <EmptyState
        icon={CalendarCheckIcon}
        title={`Nothing recorded in ${monthName}`}
        description={`A day appears here once ${displayName(owner.name)} opens MaxOff on it.`}
      />
    );
  }
  return (
    <>
      <DayRows
        slot="person-day"
        label={`${owner.name}'s attendance`}
        days={days}
        today={today}
        viewpoint={viewpoint}
        onOpen={setOpenId}
      />
      <p data-slot="history-note" className="text-muted-foreground mt-3 text-xs">
        Tap a day to correct it.
      </p>
      <ReviewSheet
        open={open !== null}
        onOpenChange={(next) => (next ? undefined : setOpenId(null))}
        title={open ? historyDate(open.workDate) : ""}
        description={open ? describeHistoryDay(open, viewpoint).standing : undefined}
        actions={open ? panelActions(open) : null}
      >
        {open ? (
          <div className="flex flex-col gap-4">
            <DayTimeline day={open} viewpoint={viewpoint} today={today} />
            {open.state === "pending_review" ? (
              <DayReviewContext dayId={open.id} workDate={open.workDate} />
            ) : null}
          </div>
        ) : null}
      </ReviewSheet>
      <CorrectDayDialog
        target={correct}
        onOpenChange={(next) => (next ? null : setCorrect(null))}
        onCorrected={() => setOpenId(null)}
      />
    </>
  );
}

/** The day's leave status, when it is one: correcting to another leave type keeps that leave. */
function leaveStatusOf(day: HistoryDay): CorrectTarget["leaveType"] {
  const status = day.finalStatus;
  return status === "leave" || status === "half_day" || status === "comp_leave" ? status : null;
}
