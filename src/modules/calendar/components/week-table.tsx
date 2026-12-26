"use client";

import { cn } from "@/core/lib/utils";
import { LeaveWaiting } from "@/core/ui/composites/leave-waiting";
import type { ISODate } from "@/core/time";
import { markLive } from "@/core/ui/navigation/attributes";

import { type CalendarDay, dueNames } from "../domain/calendar";
import {
  type CrewDay,
  dayLines,
  shortDayName,
  weekEvents,
  wholeNames,
  wholeTime,
} from "../domain/crew";
import { dayLabel } from "../domain/strips";
import { DoneTick } from "./calendar-chip";

/**
 * The laptop's **Week** for the Owner and Admins (v6.0 "Admin calendar"; calmer since the owner's
 * approval of 22 Dec 2026, version A): a table, one row a day, each booking said **once**. **Day**
 * ("Sat 14", "Today" under today's, whose row is tinted); **What's on** (a line each, in time
 * order: the whole time, the event, the people on it, a finished one quiet with its tick), then what is
 * due by name, or the day off it is; **On leave** (one line a person: who is away, then who has asked, with
 * the month's amber hourglass, which someone away who asks for more has too); **Free**, by name for one or
 * two, else how many. **Everyone booked is always said** (owner, 23 Dec 2026): a booking an Admin may not
 * read, or one a filter leaves out, is a quiet line, the time, "booked by Vikram" and the people, so nobody
 * who is booked looks free. People go by their first name, and names are never cut: they take the lines they
 * need. Where What's on has no room for its three columns (a narrow window, an upright
 * tablet, large text) a line is two: what, then when and who. A click anywhere on a row, or Enter on
 * its day, opens that day's Day view (view state: replace, never history, ARCHITECTURE §14.2 d).
 */

/** When, what and who: three columns, or two lines where there is no room for them. */
const COLUMNS =
  "grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-2 @min-[22rem]:gap-x-3 @min-[22rem]:grid-cols-[7.5rem_minmax(0,2.4fr)_minmax(6.5rem,1fr)]";
const HEAD = "px-3 py-2.5 text-left text-xs font-semibold tracking-wide uppercase";
const CELL = "px-3 py-3 align-top break-words";
/** The hourglass of someone away who has asked for more that day. */
const waiting = (person: { waiting?: true }) => (person.waiting ? <LeaveWaiting /> : null);
/**
 * An empty cell is left empty (owner, 19 Dec 2026: no placeholder for what was not entered); a
 * screen reader still hears "None".
 */
const NONE = <span className="sr-only">None</span>;

export function WeekTable({
  days,
  today,
  label,
  crewOf,
  nameOf,
  onDay,
}: {
  days: readonly CalendarDay[];
  today: ISODate;
  /** "9 – 15 Nov 2026": the table's name. */
  label: string;
  crewOf: (date: ISODate) => CrewDay;
  /** A person as the table names them: the first name (`crewNames`). */
  nameOf: (name: string) => string;
  onDay: (date: ISODate) => void;
}) {
  return (
    <div data-slot="calendar-week-view" className="flex min-w-0 flex-col gap-3">
      <div className="border-border soft:bg-card soft:border-edge soft:shadow-raised overflow-hidden rounded-xl border">
        <table
          aria-label={`Week of ${label}`}
          data-slot="calendar-week-table"
          className="w-full table-fixed text-sm"
        >
          <colgroup>
            {/* What's on takes the room; On leave holds a first name and "Half day" on one line, Free a
                first name. */}
            <col className="w-20" />
            <col />
            <col className="w-36" />
            <col className="w-28" />
          </colgroup>
          <thead className="bg-muted/50 text-muted-foreground">
            <tr>
              <th scope="col" className={HEAD}>
                Day
              </th>
              <th scope="col" className={HEAD}>
                What&apos;s on
              </th>
              <th scope="col" className={HEAD}>
                On leave
              </th>
              <th scope="col" className={HEAD}>
                Free
              </th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {days.map((day) => {
              const crew = crewOf(day.date);
              const cell = weekEvents({ ...day, due: dueNames(day, today) });
              // A day off with nobody booked or away: nothing to say about the Crew.
              const quiet =
                cell.off !== null &&
                crew.busy.length === 0 &&
                crew.onLeave.length === 0 &&
                crew.requested.length === 0;
              const lines = dayLines(day, crew, { every: true, nameOf });
              return (
                <tr
                  key={day.date}
                  data-slot="calendar-week-row"
                  data-date={day.date}
                  data-today={day.date === today ? "" : undefined}
                  onClick={() => onDay(day.date)}
                  className={cn(
                    "pressable-row hover:bg-muted/60 cursor-pointer",
                    day.date === today && "bg-today",
                    cell.off !== null && "text-muted-foreground",
                  )}
                >
                  <th scope="row" className={cn(CELL, "text-left font-semibold")}>
                    <button
                      type="button"
                      ref={markLive}
                      data-hold-tap={`week:${day.date}`}
                      data-slot="calendar-week-day"
                      data-date={day.date}
                      aria-label={`Open ${dayLabel(day, today)}`}
                      aria-current={day.date === today ? "date" : undefined}
                      className="pressable focus-visible:ring-ring -mx-1 rounded-md px-1 text-left font-semibold outline-none focus-visible:ring-2"
                    >
                      {shortDayName(day.date)}
                      {day.date === today ? (
                        <span className="text-muted-foreground block text-xs font-normal">
                          Today
                        </span>
                      ) : null}
                    </button>
                  </th>
                  <td data-slot="calendar-week-events" className={CELL}>
                    <div className="@container">
                      {cell.off ? <span className="block truncate">{cell.off}</span> : null}
                      {lines.length > 0 ? (
                        <ul className="flex flex-col gap-2.5 @min-[22rem]:gap-1">
                          {lines.map((line) => (
                            <li
                              key={line.key}
                              data-slot={line.event ? "calendar-week-event" : "calendar-booking"}
                              data-completed={line.event?.completed ? "" : undefined}
                              className={cn(
                                COLUMNS,
                                line.event?.completed && "text-muted-foreground",
                              )}
                            >
                              <span className="text-muted-foreground col-start-1 row-start-2 text-xs tabular-nums @min-[22rem]:row-start-1 @min-[22rem]:text-sm @min-[22rem]:whitespace-nowrap">
                                {wholeTime(line.when)}
                              </span>
                              <span
                                title={line.what}
                                className={cn(
                                  "col-span-2 row-start-1 truncate @min-[22rem]:col-span-1 @min-[22rem]:col-start-2",
                                  line.event ? "font-medium" : "text-muted-foreground",
                                )}
                              >
                                {line.event?.completed ? (
                                  <>
                                    <DoneTick className="mr-1" />
                                    <span className="sr-only">Done: </span>
                                  </>
                                ) : null}
                                {line.what}
                              </span>
                              <span
                                data-slot="calendar-week-people"
                                className={cn(
                                  "col-start-2 row-start-2 text-xs break-words @min-[22rem]:col-start-3 @min-[22rem]:row-start-1 @min-[22rem]:text-sm",
                                  line.event && "text-muted-foreground",
                                )}
                              >
                                {wholeNames(line.who)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      {cell.due ? (
                        <span
                          className={cn(
                            "text-muted-foreground not-first:mt-2.5 @min-[22rem]:not-first:mt-1",
                            COLUMNS,
                          )}
                        >
                          <span>Due</span>
                          <span className="truncate @min-[22rem]:col-span-2" title={cell.due}>
                            {cell.due}
                          </span>
                        </span>
                      ) : null}
                      {!cell.off && !cell.due && lines.length === 0 ? NONE : null}
                    </div>
                  </td>
                  <td data-slot="calendar-week-leave" className={CELL}>
                    {crew.onLeave.length + crew.requested.length === 0 ? (
                      NONE
                    ) : (
                      <ul className="flex flex-col gap-1">
                        {crew.onLeave.map((person) => (
                          <li key={person.memberId} data-slot="calendar-week-away">
                            <span className="whitespace-nowrap">
                              {nameOf(person.name)}
                              {person.kind === "full" ? (
                                waiting(person)
                              ) : (
                                <span className="text-muted-foreground">{"\u00a0·"}</span>
                              )}
                            </span>
                            {person.kind === "full" ? null : (
                              <span className="text-muted-foreground whitespace-nowrap">
                                {person.kind === "half" ? " Half day" : " Comp leave"}
                                {waiting(person)}
                              </span>
                            )}
                          </li>
                        ))}
                        {crew.requested.map((person) => (
                          <li
                            key={person.memberId}
                            data-slot="calendar-week-requested"
                            className="whitespace-nowrap"
                          >
                            {nameOf(person.name)}
                            <LeaveWaiting />
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td data-slot="calendar-week-free" className={cn(CELL, "tabular-nums")}>
                    {quiet || crew.people === 0 ? (
                      NONE
                    ) : crew.free.length === crew.people &&
                      crew.onLeave.length + crew.requested.length === 0 ? (
                      // Never beside someone away: who has since left can be, with everyone here free.
                      "All"
                    ) : crew.free.length === 0 ? (
                      // A dash in a table cell, never words (owner, 19 Dec 2026); heard in full.
                      <>
                        <span aria-hidden className="text-muted-foreground">
                          —
                        </span>
                        <span className="sr-only">Nobody free</span>
                      </>
                    ) : crew.free.length <= 2 ? (
                      <ul className="flex flex-col gap-1">
                        {crew.free.map((person) => (
                          <li key={person.memberId}>{wholeNames(nameOf(person.name))}</li>
                        ))}
                      </ul>
                    ) : (
                      <>
                        {crew.free.length}
                        <span className="sr-only"> free</span>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
