"use client";

import {
  type CSSProperties,
  type FocusEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";

import dynamic from "next/dynamic";

import { cn } from "@/core/lib/utils";
import { formatIST, formatTime, type ISODate, istDayStart, systemClock } from "@/core/time";

import { timeWords, type CalendarDay, type EventItem } from "../domain/calendar";
import { blockShowsClient } from "../domain/laptop";
import {
  DAY_MINUTES,
  hourLabel,
  minutesInDay,
  openingMinute,
  placeBlocks,
  spanOf,
  VISIBLE_FROM_HOUR,
  VISIBLE_TO_HOUR,
} from "../domain/timeline";
import type { Hovered } from "./block-details";
import { DoneTick, TypeDot, typeTint } from "./calendar-chip";

/**
 * The hour timeline (6.4b; Kickoff 6 decision 25 E): one column (the phone's day detail, the
 * laptop's Day) or seven (the laptop's Week). The all-day row on top holds what has no time (the
 * holiday, leave, all-day events, each task due by name); under it the hours, opening at the
 * working day's start (08:00 when none is given) with the rest a scroll away, scrolled to now on
 * today, where a "now" line crosses the day, behind the words of the booking it crosses, never over
 * them (22 Dec 2026: it covered a booking's name for its first minutes). An event is a block
 * at its time (an hour when it has no end) in its type's colour, opening its task; an Admin's
 * others are grey dotted "Busy" blocks. An hour is `--hour` tall: 2.75rem on a phone (a block of
 * an hour is a 44px target), 3rem from `md` up.
 *
 * **On the laptop** (Week and Day, the owner's 2026-10-08 changes) the timeline fills the height
 * it is given (the viewport below the page's header) with one scroll, its hours; the day headings
 * and the all-day row reserve the same scrollbar gutter, so their columns line up with the hours'
 * exactly. A block shows the client under its title when it has room, and hovering (or focusing)
 * it shows its details beside it; a click opens the task.
 *
 * **On the phone's week and compact month** (`span`, PP-light-4, V5b: the day area never scrolls
 * inside the page) the timeline is part of the page: it draws only the hours around the day's
 * timed blocks (an hour either side, two at least, `spanOf`), with no scroll of its own, and the
 * page scrolls. The day's other rows follow it in the page.
 *
 * Every timeline opens 8 px above its opening hour (a whole hour), so that hour's label shows
 * whole at the top.
 */

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const FULL_DAY = { from: 0, to: DAY_MINUTES };

/** The visible window's height and a minute's offset, in `--hour` units. */
const WINDOW_HOURS = VISIBLE_TO_HOUR - VISIBLE_FROM_HOUR;
function at(minutes: number): string {
  return `calc(var(--hour) * ${minutes / 60})`;
}

/**
 * A block's details beside it on the laptop (a mouse's look before the click): loaded on the
 * first hover, after the page (ARCHITECTURE §19; SCOPE §6 made room on /calendar this way).
 */
const BlockDetails = dynamic(
  () => import("./block-details").then((module) => module.BlockDetails),
  { ssr: false },
);

/**
 * Whether the now line crosses a block as it is drawn: a short one is drawn at least an hour tall on
 * a phone (a 44 px target).
 */
function nowCrosses(block: { start: number; end: number }, now: number | null): boolean {
  return now !== null && now >= block.start && now <= Math.max(block.end, block.start + 60);
}

/**
 * A line of words in a block the now line crosses: its own ground (the block's tint on the page's
 * colour, a sheet's where one says so), as wide as the words and a hair more, so the line passes
 * behind them.
 */
function wordsGround(color: string): CSSProperties {
  const ground = `color-mix(in srgb, ${color} 15%, var(--timeline-ground, var(--background)))`;
  return {
    backgroundColor: ground,
    boxShadow: `4px 0 0 ${ground}`,
    // On the laptop's look the page is light, not one colour: soft.css draws the same light here.
    "--words-tint": color,
  } as CSSProperties;
}

/** The IST minute of now, read after hydration (the server's now is not the phone's). */
function useNowMinute(today: ISODate): number | null {
  const [minute, setMinute] = useState<number | null>(null);
  useEffect(() => {
    const read = () => setMinute(minutesInDay(systemClock().toISOString(), today));
    read();
    const timer = window.setInterval(read, 60_000);
    return () => window.clearInterval(timer);
  }, [today]);
  return minute;
}

export type TimelineEventLink = (
  event: EventItem,
  children: ReactNode,
  className: string,
  style: CSSProperties,
) => ReactNode;

export function Timeline({
  days,
  today,
  openingHour,
  allDay,
  header,
  eventLink,
  laptop = false,
  span = false,
  footer,
  className,
}: {
  days: readonly CalendarDay[];
  today: ISODate;
  /** The hour a timeline that scrolls opens at on another day (the working day's start). */
  openingHour?: number;
  /**
   * Each day's all-day row content (holiday, leave, all-day events, "Due · N"); none where the
   * day's detail shows them above the timeline (the phone, the sheet).
   */
  allDay?: (day: CalendarDay) => ReactNode;
  /** The Week's day headings, one per column; none for a single day. */
  header?: (day: CalendarDay) => ReactNode;
  /** How an event block opens its task (a drill-down, or out of a sheet first). */
  eventLink: TimelineEventLink;
  /**
   * The laptop's Week and Day: fills the height it is given with one scroll, aligned gutters,
   * the client line and the hover details.
   */
  laptop?: boolean;
  /** The phone's week and compact month: only the hours around the blocks, in the page. */
  span?: boolean;
  /**
   * A row pinned under the hours' scroll (the laptop's Day: the day's action, v1.9 W5), never
   * scrolled to.
   */
  footer?: ReactNode;
  className?: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const hoursGrid = useRef<HTMLDivElement>(null);
  const now = useNowMinute(today);
  const first = days[0]?.date ?? today;
  const showsToday = days.some((day) => day.date === today);
  const scrolledFor = useRef<string | null>(null);

  const [hovered, setHovered] = useState<Hovered | null>(null);

  // Scrolled to now on today, else to 08:00, once per set of days (never under the person). Only
  // once the hours are laid out and taller than their window: a copy drawn hidden (the other
  // layout's) or not yet sized would take the scroll at 00:00 and keep it there, so the scroll
  // waits for the first size that can hold it.
  const key = days.map((day) => day.date).join(",");
  useEffect(() => {
    const element = scroller.current;
    const grid = hoursGrid.current;
    if (!element || !grid || scrolledFor.current === key) return;
    if (showsToday && now === null) return;
    const minute = openingMinute(showsToday ? today : first, today, now ?? 0, openingHour);
    const apply = (): boolean => {
      if (element.clientHeight === 0 || element.scrollHeight <= element.clientHeight) return false;
      scrolledFor.current = key;
      // 8 px (half a label's height) above the hour, so the opening hour's own label shows whole.
      // The hours' own box, not the scroll's: rows may follow them (`after`).
      const hour = grid.offsetTop + (grid.offsetHeight / DAY_MINUTES) * minute;
      element.scrollTop = Math.max(0, hour - 8);
      return true;
    };
    if (apply()) return;
    const observer = new ResizeObserver(() => {
      if (apply()) observer.disconnect();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [key, showsToday, now, today, first, openingHour]);

  // The laptop's look before the click: a mouse over a block (a touch never hovers), or the
  // keyboard's focus on it.
  // A move counts as well as an entry: a view switched under a resting mouse puts a block under
  // it without any entry, and the first move then shows the details.
  const show = (pointer: PointerEvent<HTMLDivElement>, event: EventItem) => {
    if (pointer.pointerType !== "mouse" || hovered?.event.id === event.id) return;
    setHovered({ event, rect: pointer.currentTarget.getBoundingClientRect() });
  };
  const look = (event: EventItem) => ({
    onPointerEnter: (pointer: PointerEvent<HTMLDivElement>) => show(pointer, event),
    onPointerMove: (pointer: PointerEvent<HTMLDivElement>) => show(pointer, event),
    onPointerLeave: () => setHovered(null),
    onFocus: (focus: FocusEvent<HTMLDivElement>) => {
      if (!focus.currentTarget.querySelector(":focus-visible")) return;
      setHovered({ event, rect: focus.currentTarget.getBoundingClientRect() });
    },
    onBlur: () => setHovered(null),
  });
  // A wheel scrolls the blocks away: the details close rather than float off theirs. Only the
  // wheel: a scroll the page makes itself (a block brought into view) must not close them.
  const closeLook = hovered ? () => setHovered(null) : undefined;

  // The hours drawn: the whole day, or on the phone only those around the blocks (`span`).
  const range = span ? spanOf(days.flatMap((day) => placeBlocks(day))) : FULL_DAY;
  const hours = HOURS.filter((hour) => hour * 60 >= range.from && hour * 60 < range.to);
  const columns = days.length;
  const grid = { gridTemplateColumns: `3rem repeat(${columns}, minmax(0, 1fr))` };
  // The same gutter as the hours' scrollbar on the rows above them, so every column lines up.
  const gutter = laptop ? "overflow-hidden [scrollbar-gutter:stable]" : undefined;
  return (
    <div
      data-slot="calendar-timeline"
      data-days={columns}
      data-fill={laptop ? "" : undefined}
      className={cn(
        "flex min-w-0 flex-col [--hour:2.75rem] md:[--hour:3rem]",
        laptop && "min-h-0 flex-1",
        className,
      )}
    >
      {header ? (
        <div
          data-slot="calendar-timeline-header"
          className={cn("border-border grid border-b", gutter)}
          style={grid}
        >
          <span />
          {days.map((day) => (
            <div key={day.date} className="min-w-0">
              {header(day)}
            </div>
          ))}
        </div>
      ) : null}
      {allDay ? (
        <div
          data-slot="calendar-all-day-row"
          className={cn("border-border grid border-b", gutter)}
          style={grid}
        >
          <span className="text-muted-foreground py-1 pr-1 text-right text-xs leading-4">
            All day
          </span>
          {days.map((day) => (
            <div
              key={day.date}
              data-date={day.date}
              className="border-border flex min-w-0 flex-col gap-0.5 border-l p-0.5"
            >
              {allDay(day)}
            </div>
          ))}
        </div>
      ) : null}
      <div
        ref={scroller}
        data-slot="calendar-hours"
        onWheel={closeLook}
        className={cn(
          "relative",
          !span && "overflow-y-auto overscroll-contain",
          laptop && "min-h-0 flex-1 [scrollbar-gutter:stable]",
        )}
        style={laptop || span ? undefined : { height: `calc(var(--hour) * ${WINDOW_HOURS})` }}
      >
        {/* In the page (span), room under the last hour for the "now" dot and the last hour's
            label, which sit across the line: the day never overflows its own box, so nothing
            in it scrolls (PP-light-4; "now" at 11:57 on a day drawn to 12:00 stuck out 4 px). */}
        <div className={cn(span && "pb-2")}>
          <div
            ref={hoursGrid}
            className="relative grid"
            style={{ ...grid, height: at(range.to - range.from) }}
          >
            <div className="relative">
              {hours.map((hour) => (
                <span
                  key={hour}
                  className="text-muted-foreground absolute right-1 -translate-y-1/2 text-xs leading-4 tabular-nums"
                  style={{ top: at(hour * 60 - range.from) }}
                >
                  {hour * 60 === range.from ? "" : hourLabel(hour)}
                </span>
              ))}
            </div>
            {days.map((day) => (
              <div
                key={day.date}
                data-slot="calendar-hours-day"
                data-date={day.date}
                // Its own layers: the now line, the booking it crosses, the line's dot.
                className="border-border relative isolate min-w-0 border-l"
              >
                {hours.map((hour) => (
                  <span
                    key={hour}
                    aria-hidden
                    className="border-border/60 absolute inset-x-0 border-t"
                    style={{ top: at(hour * 60 - range.from) }}
                  />
                ))}
                {placeBlocks(day).map((block) => {
                  const style: CSSProperties = {
                    top: at(block.start - range.from),
                    height: at(block.end - block.start),
                    left: `${(block.column / block.columns) * 100}%`,
                    width: `${100 / block.columns}%`,
                  };
                  if (block.item.kind === "busy") {
                    return (
                      <div
                        key={`busy-${block.item.memberId}-${block.item.startAt}`}
                        data-slot="calendar-busy"
                        data-member={block.item.memberId}
                        className="text-muted-foreground border-muted-foreground/70 bg-background absolute min-h-6 truncate rounded-md border border-dotted px-1.5 py-0.5 text-xs leading-4"
                        style={style}
                      >
                        <span className="font-medium">{block.item.name}</span> busy ·{" "}
                        {timeWords(block.item.startAt, block.item.endAt)}
                      </div>
                    );
                  }
                  const event = block.item;
                  const client =
                    laptop && blockShowsClient(block.end - block.start, event.clientName);
                  const crossed = day.date === today && nowCrosses(block, now);
                  const words = cn("block truncate", crossed && "w-fit max-w-full");
                  const ground = crossed ? wordsGround(event.color) : undefined;
                  return (
                    <div
                      key={event.id}
                      className={cn("absolute p-px", crossed && "z-20")}
                      style={style}
                      {...(laptop ? look(event) : {})}
                    >
                      {eventLink(
                        event,
                        <>
                          {/* One line each, ellipsised (SCOPE §6): the task, opened, shows it in full. */}
                          <span
                            data-slot="calendar-event-title"
                            className={cn(words, "font-medium")}
                            style={ground}
                            data-now-words={crossed ? "" : undefined}
                          >
                            {event.completed ? (
                              <DoneTick className="mr-0.5" />
                            ) : (
                              <TypeDot color={event.color} className="mr-1" />
                            )}
                            {event.title}
                          </span>
                          {client ? (
                            <span
                              data-slot="calendar-event-client"
                              className={words}
                              style={ground}
                              data-now-words={crossed ? "" : undefined}
                            >
                              {event.clientName}
                            </span>
                          ) : null}
                          <span
                            className={cn(words, "text-foreground/80")}
                            style={ground}
                            data-now-words={crossed ? "" : undefined}
                          >
                            {[
                              timeWords(event.startAt, event.endAt),
                              event.location,
                              event.people.join(", "),
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </>,
                        cn(
                          "focus-visible:ring-ring block h-full min-h-11 overflow-hidden rounded-md px-1.5 py-0.5 text-xs leading-4 outline-none focus-visible:ring-2 md:min-h-6",
                          event.completed && "opacity-60",
                        ),
                        typeTint(event.color),
                      )}
                    </div>
                  );
                })}
                {day.date === today && now !== null && now >= range.from && now <= range.to ? (
                  <>
                    <span
                      data-slot="calendar-now"
                      aria-label={`Now, ${formatTime(systemClock())}`}
                      className="bg-foreground pointer-events-none absolute inset-x-0 z-10 h-0.5"
                      style={{ top: at(now - range.from) }}
                    />
                    <span
                      aria-hidden
                      className="bg-foreground pointer-events-none absolute -left-1 z-30 -mt-1 size-2.5 rounded-full"
                      style={{ top: at(now - range.from) }}
                    />
                  </>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </div>
      {footer}
      {hovered ? <BlockDetails hovered={hovered} /> : null}
    </div>
  );
}

/** "Thu 8", the Week's column heading. */
export function weekdayHeading(date: ISODate): { weekday: string; day: string } {
  return {
    weekday: formatIST(istDayStart(date), "EEE"),
    day: formatIST(istDayStart(date), "d"),
  };
}
