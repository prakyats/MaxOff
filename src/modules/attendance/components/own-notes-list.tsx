"use client";

import { type ReactNode, useState } from "react";

import { cn } from "@/core/lib/utils";
import { formatDateTime } from "@/core/time";
import { PlainGroup, PlainRow, WaitingSign } from "@/core/ui/composites/plain-list";
import { ReviewFacts, ReviewSheet } from "@/core/ui/composites/review-sheet";
import { StatusDot } from "@/core/ui/composites/status-badge";

import { type ExtraWorkNote, noteAnswer, noteDay } from "../domain/notes";

import { OWN_NOTES_COLUMNS } from "./own-notes-layout";

/**
 * The member's extra work, the newest day first (Claims → Extra work, 3b.2; owner 23 Dec 2026): what they
 * did, then the day, then what the Owner answered; an hourglass while it waits. The day to use a comp
 * leave by is said once, on the line above; here it is in the note's own panel.
 */
export function OwnNotesList({
  notes,
  today,
  action,
}: {
  notes: ExtraWorkNote[];
  /** The IST date. */
  today: string;
  /** Add note, beside the list's name. */
  action: ReactNode;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = notes.find((note) => note.id === openId) ?? null;
  return (
    <>
      <PlainGroup
        id="extra-work"
        title="Extra work"
        note={notes.length}
        action={action}
        columns={OWN_NOTES_COLUMNS}
      >
        {notes.map((note) => {
          const answer = noteAnswer(note);
          return (
            <PlainRow
              key={note.id}
              slot="extra-work-note"
              id={note.id}
              onOpen={() => setOpenId(note.id)}
              inColumns
            >
              <span className="flex min-w-0 flex-1 flex-col @min-[38rem]/list:contents">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="text-name min-w-0 break-words">{note.note}</span>
                  {answer ? null : <WaitingSign />}
                </span>
                <span
                  data-slot="note-day"
                  className="text-muted-foreground min-w-0 text-(length:--fact-size) leading-(--fact-line) break-words"
                >
                  {noteDay(note, today)}
                </span>
                {answer ? (
                  <span data-slot="note-answer" className="min-w-0 break-words">
                    <StatusDot
                      status={answer.granted ? "approved" : "none"}
                      label={answer.short}
                      className={cn(
                        "max-w-full align-top text-sm",
                        !answer.granted && "text-muted-foreground",
                      )}
                    />
                  </span>
                ) : (
                  // Its place in the columns, so the › keeps to its own.
                  <span aria-hidden className="hidden @min-[38rem]/list:block" />
                )}
              </span>
            </PlainRow>
          );
        })}
      </PlainGroup>

      <ReviewSheet
        open={open !== null}
        onOpenChange={(next) => (next ? undefined : setOpenId(null))}
        title={open?.note ?? ""}
        description={open ? noteDay(open, today) : undefined}
      >
        {open ? (
          <ReviewFacts
            facts={[
              {
                label: "The Owner",
                value: noteAnswer(open)?.full ?? <WaitingSign words="Waiting" />,
              },
              ...(open.dayMarkedWorked
                ? [{ label: "The day", value: "Counted as a day worked" }]
                : []),
              { label: "Added", value: formatDateTime(open.createdAt, "EEE d MMM") },
            ]}
          />
        ) : null}
      </ReviewSheet>
    </>
  );
}
