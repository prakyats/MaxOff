"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { CalendarCheckIcon, ChevronRightIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { cn } from "@/core/lib/utils";
import { replaceViewAddress } from "@/core/ui/navigation/view-address";
import { DataTable, type MobileCard } from "@/core/ui/composites/data-table";
import { EmptyState } from "@/core/ui/composites/empty-state";
import { StatusDot } from "@/core/ui/composites/status-badge";
import { useAction } from "@/core/ui/action/use-action";
import { Button } from "@/core/ui/primitives/button";
import { displayName } from "@/core/lib/display-name";
import { toastResult } from "@/core/ui/toast";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/core/ui/primitives/sheet";

import { approveDay } from "../actions/review";
import { SPLIT_DAY } from "../domain/choices";
import {
  approveDayLabel,
  dayTimesLine,
  describeHistoryDay,
  type HistoryDay,
  historyDate,
  type Viewpoint,
} from "../domain/history";

import { CorrectDayDialog, type CorrectTarget } from "./correct-day-dialog";
import { DayReviewContext } from "./day-review-context";
import { DayTimeline } from "./day-timeline";

/**
 * One person's attendance on their page (People, task 2.4), one IST month, in the Owner's words (the month
 * pager is the route's). A row says what the day came to; opening it shows how, event by event: what they
 * chose, what the Owner decided and why, and what their leave changed. **Every row opens its day** (the
 * approved pull-in sample, V5b-D): the Owner's actions are in the day's sheet, **Correct** on any day
 * (WORKFLOWS §1: any state, reason required) and, on a day waiting for them, **Approve** (Forest) beside it,
 * the same `attendance_decide()` Approvals uses, with Approvals' context (their week and comp leave,
 * PP-person-4). Empty times read "Not recorded". One note under the table says how a day is put right. The
 * member's own month on /leave/attendance is `OwnAttendanceDays`.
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
  /** The IST date: today's open day has no end yet, not a missing one. */
  today: string;
  /** Whose month it is, as the Owner reads it. */
  viewpoint: Extract<Viewpoint, { kind: "owner" }>;
}) {
  // Desktop opens the same timeline in a side sheet; a phone uses DataTable's own sheet.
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
  // Held here, above both sheets: choosing the action closes the phone's detail sheet.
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

  /** The day sheet's actions: Approve (a waiting day) and Correct. */
  const sheetActions = (day: HistoryDay) => {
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

  const columns: ColumnDef<HistoryDay>[] = [
    {
      id: "date",
      header: "Date",
      enableSorting: false,
      size: 140,
      // A real button, so the day opens from the keyboard too.
      cell: ({ row }) => (
        <button
          type="button"
          onClick={() => setOpenId(row.original.id)}
          className="pressable-row focus-visible:ring-ring -mx-1 rounded px-1 font-medium whitespace-nowrap underline-offset-4 outline-none hover:underline focus-visible:ring-2"
        >
          {historyDate(row.original.workDate)}
        </button>
      ),
    },
    {
      id: "status",
      header: "Attendance",
      enableSorting: false,
      cell: ({ row }) => {
        const summary = describeHistoryDay(row.original, viewpoint);
        return (
          <div className="flex flex-col gap-0.5">
            <StatusDot status={summary.dotStatus} label={summary.status} className="text-sm" />
            <span className="text-muted-foreground text-xs">{summary.standing}</span>
          </div>
        );
      },
    },
    {
      id: "times",
      header: "Start · end",
      enableSorting: false,
      cell: ({ row }) => (
        <span
          className={cn(
            "whitespace-nowrap",
            !row.original.startedAt && !row.original.endedAt && "text-muted-foreground",
          )}
          data-slot="history-times"
        >
          {dayTimesLine(row.original, today)}
        </span>
      ),
    },
    {
      id: "flags",
      header: "Notes",
      enableSorting: false,
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          {describeHistoryDay(row.original, viewpoint).flags.join(" · ")}
        </span>
      ),
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Opens the day</span>,
      enableSorting: false,
      // A1 (v1.9 W4, the screens sample §6): no button on a row; a tap opens the day, whose sheet
      // holds only the actions that apply (Approve beside Correct, A4).
      cell: () => (
        <div className="flex items-center justify-end">
          <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
        </div>
      ),
    },
  ];

  const mobile: MobileCard<HistoryDay> = {
    title: (day) => historyDate(day.workDate),
    subtitle: (day) => {
      const summary = describeHistoryDay(day, viewpoint);
      return [summary.standing, ...summary.flags].join(" · ");
    },
    trailing: (day) => {
      const summary = describeHistoryDay(day, viewpoint);
      return <StatusDot status={summary.dotStatus} label={summary.status} />;
    },
    detail: (day) => (
      <div className="flex flex-col gap-4">
        <DayTimeline day={day} viewpoint={viewpoint} today={today} />
        {day.state === "pending_review" ? (
          <DayReviewContext dayId={day.id} workDate={day.workDate} />
        ) : null}
      </div>
    ),
    detailTitle: (day) => historyDate(day.workDate),
    actions: (day) => sheetActions(day),
  };

  return (
    <>
      <DataTable
        columns={columns}
        data={days}
        getRowId={(day) => day.id}
        caption={`${owner.name}'s attendance`}
        pageSize={0}
        onRowClick={(row) => setOpenId(row.original.id)}
        mobile={mobile}
        mobilePageSize={days.length || 1}
        emptyState={
          <EmptyState
            icon={CalendarCheckIcon}
            title={`Nothing recorded in ${monthName}`}
            description={`A day appears here once ${displayName(owner.name)} opens MaxOff on it.`}
          />
        }
      />
      {days.length > 0 ? (
        // Once, under the table (V5b-D): how a day is put right.
        <p data-slot="history-note" className="text-muted-foreground mt-3 text-xs">
          Tap a day to correct it. Corrections sit beside the original; history is never
          overwritten.
        </p>
      ) : null}
      <Sheet open={open !== null} onOpenChange={(next) => (next ? null : setOpenId(null))}>
        <SheetContent side="right" data-slot="history-sheet" className="gap-4 overflow-y-auto">
          {open ? (
            <>
              <SheetHeader>
                <SheetTitle>{historyDate(open.workDate)}</SheetTitle>
                <SheetDescription>{describeHistoryDay(open, viewpoint).standing}</SheetDescription>
              </SheetHeader>
              <div className="flex flex-col gap-4 px-4 text-sm">
                <DayTimeline day={open} viewpoint={viewpoint} today={today} />
                {open.state === "pending_review" ? (
                  <DayReviewContext dayId={open.id} workDate={open.workDate} />
                ) : null}
              </div>
              <div className="flex flex-col gap-2 px-4" data-slot="history-sheet-actions">
                {sheetActions(open)}
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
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
