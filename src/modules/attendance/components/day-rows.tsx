"use client";

import { cn } from "@/core/lib/utils";
import { PlainRow, WaitingSign } from "@/core/ui/composites/plain-list";
import { APPROVAL_LIST } from "@/core/ui/composites/row-metrics";
import { StatusDot } from "@/core/ui/composites/status-badge";

import { dayLine, type DayWord, type HistoryDay, SELF, type Viewpoint } from "../domain/history";

import { DAY_CELL, DAY_REST, DAY_TIMES, DAY_WORDS, DayNames } from "./own-attendance-layout";

/**
 * A person's month, a line a day (owner 23 Dec 2026): the day and its times, and a word only when it was not
 * an ordinary one (`dayLine`). Each opens its day. Their own (`OwnAttendanceDays`) and the Owner's of them
 * (`AttendanceHistory`) are these rows.
 */
export function DayRows({
  slot,
  label,
  days,
  today,
  viewpoint = SELF,
  onOpen,
}: {
  /** One row's `data-slot`; the list's is its plural. */
  slot: "own-day" | "person-day";
  label: string;
  days: readonly HistoryDay[];
  /** The IST date: today's open day has no end yet, not a missing one. */
  today: string;
  viewpoint?: Viewpoint;
  onOpen: (id: string) => void;
}) {
  return (
    <ul data-slot={`${slot}s`} aria-label={label} className={APPROVAL_LIST}>
      <DayNames />
      {days.map((day) => (
        <Day
          key={day.id}
          slot={slot}
          day={day}
          today={today}
          viewpoint={viewpoint}
          onOpen={() => onOpen(day.id)}
        />
      ))}
    </ul>
  );
}

function Day({
  slot,
  day,
  today,
  viewpoint,
  onOpen,
}: {
  slot: string;
  day: HistoryDay;
  today: string;
  viewpoint: Viewpoint;
  onOpen: () => void;
}) {
  const line = dayLine(day, today, viewpoint);
  return (
    <PlainRow slot={slot} id={day.workDate} low onOpen={onOpen}>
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
          {line.waiting ? (
            <WaitingSign words={viewpoint.kind === "owner" ? "Waiting for you" : "Waiting"} />
          ) : null}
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
