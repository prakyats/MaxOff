"use client";

import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import type { ISODate } from "@/core/time";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/core/ui/primitives/dialog";
import { useIsDesktop } from "@/core/ui/viewport/use-desktop";
import { useSoftLook } from "@/core/ui/viewport/use-soft-look";

import { type CalendarDay, dayHeading } from "../domain/calendar";
import { crewNames, type CrewSource, crewOn } from "../domain/crew";
import { CalmDay } from "./calm-day";
import { DayAgenda } from "./day-agenda";
import { DayDetail } from "./day-detail";
import { DaySoft, hasTwoParts } from "./day-soft";

/**
 * The day sheet (6.4b; Kickoff 6 decision 25 D): a day of the phone's full month, or of the
 * laptop's month or week, opened over the calendar: a bottom sheet on a phone, a dialog from `md`
 * up. A layer (ARCHITECTURE §14.2 a): back closes it; a task in it opens with the sheet's entry
 * backed out first (`OverlayLink`), so back from the task lands on the calendar. Loaded after the
 * page, on its first opening (§19).
 *
 * **For the Owner and Admins** it holds the calm Day (`CalmDay`, owner 23 Dec 2026): the day's lines, client
 * work, then "Booked · n" with who booked whom, who is away and who is free, by first name, on the laptop as on
 * the phone. **For the Crew** it is their own day: on the phone its detail with the timeline (`DayDetail`), on
 * the laptop a compact agenda (`DayAgenda`). **A laptop in the Soft look** has a window of its own for all
 * three (`DaySoft`).
 *
 * On the phone the body is the sheet's one scroll and the day's action is pinned in a row under it (`pinned`,
 * v1.9 W5: "+ New task on Fri 30 Oct", Crew's "Suggest a task on Fri 30 Oct"), never a scroll away; no action,
 * no row. The laptop's dialog is 32 rem wide, scrolls its body only when the day is very full, and has a footer
 * pinned under it with the day's buttons ("+ New task on 8 Oct" or "Suggest a task", and "Open day").
 */
export function DaySheet({
  day,
  today,
  crew,
  action,
  pinned,
  footer,
  onClose,
}: {
  day: CalendarDay;
  today: ISODate;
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
  const soft = useSoftLook();
  const onDay = crew ? crewOn(crew, day.date) : null;
  const calm = crew ? (
    <CalmDay
      day={day}
      today={today}
      crew={crewOn(crew, day.date)}
      nameOf={crewNames(crew, [day])}
      filtered={false}
      layout={desktop ? "laptop" : "phone"}
      popup
      headingId={`sheet-${day.date}`}
    />
  ) : null;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {desktop ? (
        <DialogContent
          // In Soft the work and the people stand side by side, and the window is as wide as they
          // need, never over 60 % of the screen (owner, 24 Dec 2026); a day with little keeps 32 rem.
          className={cn(
            "flex flex-col gap-0 overflow-hidden p-0 md:p-0",
            soft
              ? "md:w-max md:max-w-[60vw] md:min-w-[min(32rem,60vw)]"
              : "md:w-[min(32rem,calc(100vw-2rem))] md:max-w-none",
          )}
          data-calendar="day-sheet"
          data-layout="laptop"
          data-date={day.date}
        >
          <DialogHeader className="soft:px-5 soft:pt-5 soft:pb-4 soft:pr-14 shrink-0 px-4 pt-4 pb-3 md:pr-12">
            <DialogTitle>{dayHeading(day.date, today)}</DialogTitle>
            <DialogDescription className="sr-only">
              What is on this day, and what you can do on it.
            </DialogDescription>
          </DialogHeader>
          <div
            data-slot="calendar-day-body"
            className="soft:px-5 soft:pb-5 min-h-0 flex-1 overflow-y-auto px-4 pb-4"
          >
            {soft ? (
              <DaySoft
                day={day}
                today={today}
                crew={onDay}
                twoParts={onDay !== null && hasTwoParts(day, onDay)}
              />
            ) : (
              (calm ?? <DayAgenda day={day} today={today} />)
            )}
          </div>
          {action || footer ? (
            <div
              data-slot="calendar-day-footer"
              className="soft:px-5 soft:py-3.5 border-border flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-4 py-3"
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
            {calm ?? (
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
