"use client";

import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { OverlayLink } from "@/core/ui/composites/overlay-link";
import { formatTime, type ISODate } from "@/core/time";

import { type CalendarDay, type DueItem, dueLate } from "../domain/calendar";
import { type DayLine, wholeNames, wholeTime } from "../domain/crew";
import { DoneTick, HeldWord, TypeDot } from "./calendar-chip";
import { eventLink } from "./day-detail";

/**
 * A day as lines for the Owner and Admins (the calm Calendar, owner 22 Dec 2026): when, what, who,
 * the same line as the Week's, then what is due that day ("Due 6 pm"); quietly under a title, its
 * client and its place. A line opens its task. One line, two widths, by the list's own width (owner's
 * recheck, 20 Dec 2026: never a squeezed title column):
 * - **wide** (38 rem: the laptop's Day): columns, as wide as the day's longest time (subgrid), so the
 *   titles start in one line;
 * - **narrow** (a phone; the Day beside its card on a small laptop): the title on the full width, then
 *   "11 am – 1 pm · Ravi K, Meera". Narrower than 15 rem (very large text) the sides give way first.
 */

const FOCUS = "focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset";
/** When · the type's dot · what · who · ›. */
const COLUMNS =
  "@min-[38rem]:grid @min-[38rem]:grid-cols-[max-content_0.5rem_minmax(0,2.4fr)_minmax(6.5rem,1fr)_2rem] @min-[38rem]:gap-x-4";
const ROW = "@min-[38rem]:col-span-full @min-[38rem]:grid @min-[38rem]:grid-cols-subgrid";
const LINE =
  "grid min-h-14 grid-cols-[0.5rem_minmax(0,1fr)_1rem] content-center items-baseline gap-x-3 gap-y-0.5 px-4 py-2.5 text-sm @max-[15rem]:gap-x-2 @max-[15rem]:px-3 @min-[38rem]:col-span-full @min-[38rem]:min-h-11 @min-[38rem]:grid-cols-subgrid @min-[38rem]:gap-x-4";

function Line({
  when,
  tone,
  dot,
  what,
  who,
  place = "",
  client = "",
  held,
}: {
  when: string;
  tone?: string | undefined;
  dot: ReactNode;
  what: string;
  who: string;
  place?: string;
  /** After the people, where a line has no third one for the place (`short`). */
  client?: string;
  held?: boolean | undefined;
}) {
  // The columns beside a title with a place under it stand beside both.
  const beside = place && "@min-[38rem]:row-span-2";
  return (
    <>
      <span className="flex justify-center @min-[38rem]:col-start-2 @min-[38rem]:row-start-1 @min-[38rem]:-mr-1.5">
        {dot}
      </span>
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 @min-[38rem]:col-start-3 @min-[38rem]:row-start-1">
        <span data-slot="calendar-event-title" className="min-w-0 font-medium break-words">
          {what}
        </span>
        {held ? <HeldWord /> : null}
      </span>
      <span className="col-start-2 row-start-2 min-w-0 text-xs break-words @min-[38rem]:contents @min-[38rem]:text-sm">
        <span
          data-slot="calendar-event-time"
          className={cn(
            "tabular-nums @min-[38rem]:col-start-1 @min-[38rem]:row-start-1 @min-[38rem]:whitespace-nowrap",
            beside,
            tone ?? "text-foreground/80 @min-[38rem]:text-foreground",
          )}
        >
          {wholeTime(when)}
        </span>
        {who ? <span className="@min-[38rem]:hidden"> · </span> : null}
        <span
          data-slot="calendar-event-people"
          className={cn(
            "text-foreground/80 @min-[38rem]:text-muted-foreground @min-[38rem]:col-start-4 @min-[38rem]:row-start-1",
            beside,
          )}
        >
          {wholeNames(who)}
        </span>
        {client ? <span className="text-muted-foreground"> · {client}</span> : null}
      </span>
      {place ? (
        <span
          data-slot="calendar-event-place"
          className="text-muted-foreground col-start-2 row-start-3 min-w-0 text-xs break-words @min-[38rem]:col-start-3 @min-[38rem]:row-start-2"
        >
          {place}
        </span>
      ) : null}
      <ChevronRightIcon
        className={cn(
          "text-faint col-start-3 row-start-1 size-4 shrink-0 self-center @min-[38rem]:col-start-auto @min-[38rem]:-col-end-1",
          place ? "row-span-3" : "row-span-2 @min-[38rem]:row-span-1",
          beside,
        )}
        aria-hidden
      />
    </>
  );
}

export function DayLines({
  day,
  lines,
  today,
  nameOf,
  short = false,
}: {
  day: Pick<CalendarDay, "date" | "due">;
  /** The events the viewer reads (`dayLines`), each opening its task. */
  lines: readonly DayLine[];
  today: ISODate;
  nameOf: (name: string) => string;
  /** Two lines a task, the client after the people and no place: the laptop's pop-up. */
  short?: boolean;
}) {
  const row = cn(FOCUS, LINE, short && "min-h-12 py-1.5");
  const events = lines.flatMap((line) => (line.event ? [{ line, event: line.event }] : []));
  if (events.length + day.due.length === 0) return null;
  const late = (item: DueItem) => dueLate(item, day.date, today);
  return (
    <div className="@container min-w-0">
      <ul
        aria-label="On this day"
        data-slot="calendar-events"
        className={cn(
          "border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border",
          COLUMNS,
        )}
      >
        {events.map(({ line, event }) => (
          <li key={line.key} className={ROW}>
            {eventLink(
              event,
              <Line
                when={line.when}
                dot={
                  event.completed ? (
                    <DoneTick />
                  ) : (
                    <TypeDot color={event.color} className="size-2" />
                  )
                }
                what={line.what}
                who={line.who}
                {...(short ? { client: event.clientName ?? "" } : { place: line.place })}
              />,
              cn(row, event.completed && "text-muted-foreground"),
              {},
            )}
          </li>
        ))}
        {day.due.map((item) => (
          <li key={item.id} className={ROW}>
            <OverlayLink
              href={`/tasks/${item.id}`}
              data-slot="calendar-due"
              data-task={item.id}
              data-tone={late(item) ? "overdue" : "due"}
              className={row}
            >
              <Line
                when={`Due ${formatTime(item.dueAt)}`}
                tone={late(item) ? "text-danger" : undefined}
                dot={<TypeDot color={item.color} className="size-2" />}
                what={item.title}
                who={nameOf(item.owner)}
                held={item.held}
              />
            </OverlayLink>
          </li>
        ))}
      </ul>
    </div>
  );
}
