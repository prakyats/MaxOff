"use client";

import { CalendarCheckIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";

import { cn } from "@/core/lib/utils";
import { EmptyState } from "@/core/ui/composites/empty-state";
import { PlainRow, WaitingSign } from "@/core/ui/composites/plain-list";
import { ReviewSheet } from "@/core/ui/composites/review-sheet";
import { APPROVAL_LIST } from "@/core/ui/composites/row-metrics";
import { StatusDot } from "@/core/ui/composites/status-badge";
import { Button } from "@/core/ui/primitives/button";

import {
  dayLine,
  type DayWord,
  describeHistoryDay,
  type HistoryDay,
  historyDate,
  SELF,
} from "../domain/history";
import { canAddNote, type NoteDay } from "../domain/notes";

import { DayTimeline } from "./day-timeline";
import { DAY_CELL, DAY_REST, DAY_TIMES, DAY_WORDS, DayNames } from "./own-attendance-layout";

/** The note's form (two selects) loads when it first opens, not with the page. */
const ExtraWorkNoteDialog = dynamic(
  () => import("./extra-work-note-dialog").then((module) => module.ExtraWorkNoteDialog),
  { ssr: false },
);

/**
 * The member's own month, a line a day (owner 23 Dec 2026): the day and its times, and a word only when it
 * was not an ordinary one (`dayLine`). No button on a day; a tap opens it: what it came to, event by event,
 * and on the last 7 days **Add overtime note** ("I worked that day" on a day off, 3b.2), on a laptop as on a
 * phone. One note under the list says how a day is put right. The Owner's view of a person is
 * `AttendanceHistory`.
 */
export function OwnAttendanceDays({
  days,
  monthName,
  today,
  noteDays,
}: {
  days: HistoryDay[];
  /** "September 2026", for the empty state. */
  monthName: string;
  /** The IST date: the last 7 days carry the extra work note. */
  today: string;
  /** The days a note may be about (`noteDays()`). */
  noteDays: NoteDay[];
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [noteDate, setNoteDate] = useState<string | null>(null);
  const open = days.find((day) => day.id === openId) ?? null;

  if (days.length === 0) {
    return (
      <EmptyState
        icon={CalendarCheckIcon}
        title={`Nothing recorded in ${monthName}`}
        description="A day appears here once you open MaxOff on it."
      />
    );
  }
  return (
    <>
      <ul data-slot="own-days" aria-label="Your attendance" className={APPROVAL_LIST}>
        <DayNames />
        {days.map((day) => (
          <Day key={day.id} day={day} today={today} onOpen={() => setOpenId(day.id)} />
        ))}
      </ul>
      <p data-slot="history-note" className="text-muted-foreground mt-3 text-xs">
        Something wrong with a day? Ask the Owner to correct it.
      </p>
      <ReviewSheet
        open={open !== null}
        onOpenChange={(next) => (next ? undefined : setOpenId(null))}
        title={open ? historyDate(open.workDate) : ""}
        description={open ? describeHistoryDay(open).standing : undefined}
        actions={
          open && takesNote(open, today, noteDays) ? (
            <Button variant="secondary" onClick={() => setNoteDate(open.workDate)}>
              {open.isDayOff ? "I worked that day" : "Add overtime note"}
            </Button>
          ) : null
        }
      >
        {open ? <DayTimeline day={open} viewpoint={SELF} today={today} /> : null}
      </ReviewSheet>
      {noteDate ? (
        <ExtraWorkNoteDialog
          days={noteDays}
          initialDate={noteDate}
          onClose={() => setNoteDate(null)}
          // Sent: the day's panel closes with its form.
          onSent={() => setOpenId(null)}
        />
      ) : null}
    </>
  );
}

/** Whether a day may still take a note: the last 7 days, never a day of leave (A1, v1.9 W4). */
function takesNote(day: HistoryDay, today: string, noteDays: readonly NoteDay[]): boolean {
  const status = day.finalStatus ?? day.submittedChoice;
  return (
    canAddNote(day.workDate, today) &&
    noteDays.some((option) => option.date === day.workDate) &&
    status !== "leave" &&
    status !== "comp_leave"
  );
}

function Day({ day, today, onOpen }: { day: HistoryDay; today: string; onOpen: () => void }) {
  const line = dayLine(day, today);
  return (
    <PlainRow slot="own-day" id={day.workDate} low onOpen={onOpen}>
      <span data-slot="day-label" className={DAY_CELL}>
        {line.day}
      </span>
      <span className={DAY_REST}>
        {line.times ? (
          <span data-slot="day-times" className={DAY_TIMES}>
            {line.times}
          </span>
        ) : (
          // Leave or a day off: no times to wait for. A phone has no column to keep.
          <span aria-hidden className={cn(DAY_TIMES, "max-md:hidden")}>
            —
          </span>
        )}
        <span className={DAY_WORDS}>
          {line.words.map((word) => (
            <Word key={word.text} word={word} />
          ))}
          {line.waiting ? <WaitingSign words="Waiting" /> : null}
        </span>
      </span>
    </PlainRow>
  );
}

function Word({ word }: { word: DayWord }) {
  return (
    <>
      {word.tone ? (
        <StatusDot
          status="none"
          tone={word.tone}
          label={word.text}
          className="max-w-full text-sm"
        />
      ) : (
        <span data-slot="day-word" className="max-w-full">
          {word.text}
        </span>
      )}
      {word.why ? (
        <span data-slot="day-why" className="text-muted-foreground min-w-0 break-words">
          {word.why}
        </span>
      ) : null}
    </>
  );
}
