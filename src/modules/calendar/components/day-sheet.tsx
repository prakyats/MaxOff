"use client";

import type { ReactNode } from "react";

import type { ISODate } from "@/core/time";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/core/ui/primitives/dialog";
import { useIsDesktop } from "@/core/ui/viewport/use-desktop";

import { type CalendarDay, type CalendarScope, dayHeading } from "../domain/calendar";
import { type CrewSource, crewOn } from "../domain/crew";
import { CrewDayBody } from "./crew-day";
import { DayAgenda } from "./day-agenda";
import { DayDetail } from "./day-detail";

/**
 * The day sheet (6.4b; Kickoff 6 decision 25 D): a day of the phone's full month, or of the
 * laptop's month or week, opened over the calendar: a bottom sheet on a phone, a dialog from `md`
 * up. A layer (ARCHITECTURE §14.2 a): back closes it; a task in it opens with the sheet's entry
 * backed out first (`OverlayLink`), so back from the task lands on the calendar. Loaded after the
 * page, on its first opening (§19).
 *
 * **The phone's sheet** is the day's detail (Crew's with its timeline; the Owner's and Admins',
 * since v6.0, `CrewDayBody`: rows and the Crew's Busy / On leave / Free), its body the sheet's one scroll and
 * the day's action pinned in a row under it (`pinned`, v1.9 W5: "+ New task on Fri 30 Oct", Crew's
 * "Suggest a task on Fri 30 Oct"), never a scroll away; no action, no row. **The laptop's dialog** (the
 * owner's 2026-10-08 changes) has no timeline: a compact agenda (`DayAgenda`) whose body is the
 * dialog's one scroll, used only when the day is very full, and a footer pinned under it with the
 * day's buttons ("+ New task on 8 Oct" or "Suggest a task", and "Open day").
 */
export function DaySheet({
  day,
  today,
  scope,
  crew,
  action,
  pinned,
  footer,
  onClose,
}: {
  day: CalendarDay;
  today: ISODate;
  scope: CalendarScope;
  /** The Crew of the days read (the Owner and Admins); null for Crew. */
  crew: CrewSource | null;
  action: ReactNode;
  /** The phone's pinned row for the day's action (v1.9 W5), or none. */
  pinned: ReactNode;
  /** "Open day" on the laptop. */
  footer?: ReactNode;
  onClose: () => void;
}) {
  // The sheet loads on its first opening, after hydration: the layout is known by then.
  const desktop = useIsDesktop() === true;
  const onDay = crew ? crewOn(crew, day.date) : null;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {desktop ? (
        <DialogContent
          // The width follows the content (owner, 19 Dec 2026): the live popup's 32 rem at least,
          // wider only when the Busy table needs it, up to 45 rem (720 px). Only the table sets it:
          // the agenda's wrapping text never widens it (`calendar-agenda`'s inline-size containment).
          className="flex flex-col gap-0 overflow-hidden p-0 md:w-fit md:max-w-[min(45rem,calc(100vw-2rem))] md:min-w-[min(32rem,calc(100vw-2rem))] md:p-0"
          data-calendar="day-sheet"
          data-layout="laptop"
          data-date={day.date}
        >
          <DialogHeader className="shrink-0 px-4 pt-4 pb-3 md:pr-12">
            <DialogTitle>{dayHeading(day.date, today)}</DialogTitle>
            <DialogDescription className="sr-only">
              What is on this day, and what you can do on it.
            </DialogDescription>
          </DialogHeader>
          <div data-slot="calendar-day-body" className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
            <DayAgenda day={day} today={today} scope={scope} crew={onDay} />
          </div>
          {action || footer ? (
            <div
              data-slot="calendar-day-footer"
              className="border-border flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-4 py-3"
            >
              {/* The sample's order: "Open day", then the day's own action at the end. */}
              {footer}
              {action}
            </div>
          ) : null}
        </DialogContent>
      ) : (
        // One column no wider than the sheet (the surface is a grid; a one-line row's min-content
        // must not widen it past the screen at large text): the title, the body as the sheet's one
        // scroll, and the day's action pinned under it (v1.9 W5).
        <DialogContent
          className="flex flex-col overflow-hidden md:max-w-lg"
          data-calendar="day-sheet"
          data-date={day.date}
        >
          <DialogHeader className="shrink-0">
            <DialogTitle>{dayHeading(day.date, today)}</DialogTitle>
            <DialogDescription className="sr-only">
              What is on this day, and what you can do on it.
            </DialogDescription>
          </DialogHeader>
          <div
            data-slot="calendar-day-body"
            // The sheet's colour, for the words the timeline's now line passes behind.
            className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain [--timeline-ground:var(--popover)]"
          >
            {onDay ? (
              <CrewDayBody
                day={day}
                today={today}
                scope={scope}
                crew={onDay}
                headingId={`sheet-${day.date}`}
              />
            ) : (
              <DayDetail
                day={day}
                today={today}
                action={null}
                timeline
                heading={false}
                headingId={`sheet-${day.date}`}
              />
            )}
          </div>
          {/* The row spans the sheet; its words line up with the day's rows above. */}
          {pinned ? <div className="-mx-4 flex shrink-0">{pinned}</div> : null}
        </DialogContent>
      )}
    </Dialog>
  );
}
