import { ChevronRightIcon, PalmtreeIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { addISTDays, formatTime, systemClock } from "@/core/time";

import { FollowUpHost } from "@/core/ui/composites/follow-up";
import { KeepTogether } from "@/core/ui/composites/keep-together";
import { StatusBadge, StatusDot } from "@/core/ui/composites/status-badge";

import { getOwnToday } from "../data/attendance";
import { getEarlyLeaveWait, getOwnHours } from "../data/hours";
import { getNoteDays, hasOvertimeNote } from "../data/notes";
import {
  type HoursStrip,
  hoursStrip,
  type LateRule,
  lateRule,
  stayAheadLine,
  type OwnHours,
} from "../domain/hours";
import type { NoteDay } from "../domain/notes";
import { describeTodayStrip, type StripAction } from "../domain/today";

import { EndDayButton, StartDayButton } from "./day-actions";
import {
  AskLeaveEarlyButton,
  ClaimExpensesLink,
  LateReasonButton,
  RefreshAt,
} from "./hours-buttons";
import { AddNoteButton } from "./add-note-button";
import { WorkingTodayButton } from "./working-today-button";

/** Where a tap on the strip's text goes: the day's history. */
const HISTORY_HREF = "/leave/attendance";

/**
 * Today's attendance as **one line** at the top of My Day (Staff) and /today (Admins):
 * "● Not started · Start day", "● Started 9:12 am · waiting for approval · End day",
 * "● Day off · I worked today" (2.3 polish, reworked in 3b.1; PRODUCT §4.2). The text opens the
 * day's history on /leave; the one button beside it is the day's next action
 * (`describeTodayStrip`). Since 3b.1 nothing is opened by rendering this: the day exists only
 * once the person starts it or chooses leave (`attendance_own_today()` reads, never writes).
 */
export async function TodayAttendanceStrip({
  memberId,
  endDayFollowUp,
}: {
  /** Whose day it is: the person signed in. */
  memberId: string;
  /** The expense claim form End day opens after "Yes" (3b.3; the page hands it over). */
  endDayFollowUp?: ReactNode;
}) {
  const [today, ownHours] = await Promise.all([getOwnToday(), getOwnHours()]);
  const base = describeTodayStrip(today);
  // v1.9 W4 (the working-hours sample §1–2): the rules on, the start time joins "Start your day";
  // a started day carries Late, its end time and an early-leave request's status in a second row.
  const hours = ownHours && ownHours.workDate === today.workDate ? ownHours : null;
  const late = lateRule(hours);
  const open = base.kind === "started" || (base.kind === "half_day" && base.action?.kind === "end");
  const facts = hoursStrip(hours, open, systemClock());
  // Before the start, on a morning off too.
  const stayAhead = base.action?.kind === "start" ? stayAheadLine(hours) : null;
  const strip =
    base.kind === "start" && late
      ? { ...base, text: `${base.text} · work starts ${formatTime(late.startAt)}` }
      : base;
  // A day off offers the "I worked today" note (3b.2), whose dialog needs the last 8 days' kinds.
  const noteDays = strip.action?.kind === "worked_day_off" ? await getNoteDays(today.workDate) : [];
  // End day offers the overtime note only while the day it ends has none: a second note would
  // refuse the whole End day (one note per day and kind).
  const endsOn = strip.kind === "end_yesterday" ? addISTDays(today.workDate, -1) : today.workDate;
  const noteTaken = strip.action?.kind === "end" ? await hasOvertimeNote(endsOn) : false;

  // PP-admin-3: a day on leave reads as a calm callout (the leave icon, one sentence, the
  // outline "I'm working today"), not a status line.
  const leave = strip.kind === "on_leave";
  const content = (
    <div
      data-slot="attendance-strip"
      data-kind={strip.kind}
      className={cn(
        "border-border mb-4 flex min-h-11 flex-wrap items-center gap-2 rounded-lg border pr-1",
        leave ? "bg-muted/60" : "bg-card",
      )}
    >
      <Link
        href={HISTORY_HREF}
        aria-label={`Today's attendance: ${strip.text}`}
        // At least 10 rem for the words: at large text the button drops under them, to the right.
        className="pressable-row focus-visible:ring-ring flex min-h-11 min-w-[min(100%,10rem)] flex-1 items-center gap-2 rounded-lg pl-3 outline-none select-none focus-visible:ring-2"
      >
        {leave ? (
          <PalmtreeIcon
            aria-hidden
            data-slot="attendance-leave-icon"
            className="text-muted-foreground size-4 shrink-0"
          />
        ) : (
          <StatusDot status={strip.dot} label="" className="shrink-0" />
        )}
        {/* Beside a phone's button the words take a second line, never "…" (22 Dec 2026): two lines
            fit the same 44 px. */}
        <span
          data-slot="attendance-status"
          className="min-w-0 py-0.5 text-sm font-medium break-words"
        >
          <KeepTogether text={strip.text} />
        </span>
        {strip.action ? null : (
          <ChevronRightIcon className="text-muted-foreground ml-auto size-4 shrink-0" aria-hidden />
        )}
      </Link>
      {/* `contents`: the action's buttons sit in the strip itself (each keeps its size), and a
          slow or failed line after Start day wraps to a full row under the strip's text rather
          than widening the cell past a phone's width (v1.0.0 review). */}
      {strip.action ? (
        <div className="contents [&>button]:ml-auto">
          <StripActionButton
            memberId={memberId}
            action={strip.action}
            workDate={today.workDate}
            noteDays={noteDays}
            yesterday={strip.kind === "end_yesterday"}
            noteTaken={noteTaken}
            endsOn={endsOn}
            late={late}
            hours={hours}
            facts={facts}
          />
        </div>
      ) : null}
      {stayAhead ? (
        <p
          data-slot="attendance-stay-ahead"
          className="text-muted-foreground basis-full px-3 pb-2.5 text-sm"
        >
          {stayAhead}
        </p>
      ) : null}
      <HoursRow facts={facts} hours={hours} memberId={memberId} workDate={today.workDate} />
      {facts.refreshAt ? <RefreshAt at={facts.refreshAt} /> : null}
    </div>
  );
  // The host keeps End day's follow-up (the expense claim form) mounted and open across the
  // refresh that removes End day itself once the day has ended.
  return endDayFollowUp ? <FollowUpHost node={endDayFollowUp}>{content}</FollowUpHost> : content;
}

function StripActionButton({
  memberId,
  action,
  workDate,
  noteDays,
  yesterday,
  noteTaken,
  endsOn,
  late,
  hours,
  facts,
}: {
  memberId: string;
  action: StripAction;
  /** Today's Late rule: Start day asks the reason first when the tap is late (v1.9 W4). */
  late: LateRule | null;
  hours: OwnHours | null;
  /** End day, Ask to leave early, or nothing while the Owner's answer is awaited (v1.9 W4). */
  facts: HoursStrip;
  workDate: string;
  noteDays: NoteDay[];
  /** The open day is yesterday's (worked past midnight): End day's copy says so. */
  yesterday: boolean;
  /** The day End day closes already has an overtime note. */
  noteTaken: boolean;
  endsOn: string;
}) {
  switch (action.kind) {
    case "start":
      // The one solid commit action on the screen: the tap records the start (§14.1).
      return (
        <StartDayButton
          memberId={memberId}
          size="sm"
          showTime
          statusClassName="basis-full px-3 pb-2"
          late={late}
        />
      );
    case "end":
      if (!yesterday && hours && facts.endAction === "ask") {
        // The wait is started here, after the page's reads, and streamed to the sheet: it never
        // holds the screen (v1.9 speed gate, ARCHITECTURE §19).
        return (
          <AskLeaveEarlyButton
            size="sm"
            endAt={hours.endAt}
            waitMinutes={getEarlyLeaveWait().catch(() => null)}
          />
        );
      }
      if (!yesterday && facts.endAction === "none") return null;
      return (
        <EndDayButton
          size="sm"
          yesterday={yesterday}
          noteTaken={noteTaken}
          endsOn={endsOn}
          statusClassName="basis-full px-3 pb-2"
        />
      );
    case "working":
      return <WorkingTodayButton size="sm" />;
    case "worked_day_off":
      return (
        <AddNoteButton days={noteDays} initialDate={workDate} label={action.label} size="sm" />
      );
  }
}

/** The tone of an early-leave status chip (sample §2): amber waiting, green approved. */
const EARLY_TONE = {
  waiting: "attention",
  unanswered: "attention",
  approved: "success",
  stay: "neutral",
} as const;

/**
 * The strip's second row (v1.9 W4, the working-hours sample §1–2): the amber **Late** chip with
 * the reason (or "Add a reason"), the day's end time and why it is later, and an early-leave
 * request's status. Nothing with the rules off, so the strip is then exactly as before.
 */
function HoursRow({
  facts,
  hours,
  memberId,
  workDate,
}: {
  facts: HoursStrip;
  hours: OwnHours | null;
  memberId: string;
  workDate: string;
}) {
  if (!facts.late && !facts.endLine && !facts.early) return null;
  return (
    <div
      data-slot="attendance-hours"
      className="flex basis-full flex-col gap-1.5 px-3 pb-2.5 text-sm"
    >
      {facts.late || facts.endLine ? (
        // Cut at its own edge (`px-1`: a focus ring's room), so the dot shows only between two things on one line.
        <p
          className={cn(
            "-mx-1 flex flex-wrap items-center gap-x-2 gap-y-1 overflow-x-clip px-1",
            facts.late && facts.endLine && "[&>:nth-last-child(2)]:me-3",
          )}
        >
          {facts.late ? (
            <>
              <StatusBadge status="late" tone="attention" label={facts.late.chip} />
              {facts.late.reason ? (
                <span data-slot="attendance-late-reason" className="text-muted-foreground">
                  “{facts.late.reason}”
                </span>
              ) : hours?.lateMinutes != null ? (
                <LateReasonButton
                  memberId={memberId}
                  minutes={hours.lateMinutes}
                  suggestion={hours.lateReasonSuggestion}
                />
              ) : null}
            </>
          ) : null}
          {facts.endLine ? (
            <span className="text-muted-foreground relative">
              {/* The usual separator (advisor design pass). It hangs before the day's end, and is cut off where
                  that starts a line of its own: a dot at the end of the reason's line said nothing. */}
              {facts.late ? (
                <span aria-hidden data-slot="attendance-hours-sep" className="absolute -start-3">
                  ·
                </span>
              ) : null}
              <span data-slot="attendance-end-line">{facts.endLine}</span>
            </span>
          ) : null}
        </p>
      ) : null}
      {facts.early ? (
        <p
          data-slot="attendance-early"
          data-tone={facts.early.tone}
          className="bg-muted/60 flex flex-wrap items-start gap-x-2 gap-y-1 rounded-md px-2.5 py-2"
        >
          <StatusBadge
            status={`early_${facts.early.tone}`}
            tone={EARLY_TONE[facts.early.tone]}
            label={facts.early.label}
          />
          <span className="min-w-0 flex-1">{facts.early.text}</span>
          {/* v1.9 W4 Q1: the approval ended the day without End day's expenses question. */}
          {facts.early.tone === "approved" ? <ClaimExpensesLink date={workDate} /> : null}
        </p>
      ) : null}
    </div>
  );
}
