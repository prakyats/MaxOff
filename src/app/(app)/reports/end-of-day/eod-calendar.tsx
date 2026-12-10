import { cn } from "@/core/lib/utils";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { eodBarHeight, eodHref, type EodCalendarCell } from "@/modules/reports";

import { EOD_BAR_COLOURS, EodCalendarLegend, EOD_WEEKDAYS } from "./eod-key";
import {
  EOD_CALENDAR_CLASS,
  EOD_CALENDAR_PLACES,
  EOD_CELL_SPACE_CLASS,
  EOD_CELL_BARS_CLASS,
  EOD_CELL_CLASS,
  EOD_WEEKDAY_CLASS,
} from "./list-row";

/**
 * v3.13 the month calendar (locked design, page 9): a cell a day, Monday first. A saved working day
 * carries three bars on one scale (deliverables done, tasks completed, overdue at close); today is
 * "Live"; a day off says "Off"; a day saved before v3.1 is a plain cell. Every past day and today
 * opens that day's report (a drill-down); a day still to come is not a link.
 */
export function EodCalendar({
  blanks,
  cells,
}: {
  blanks: number;
  cells: readonly EodCalendarCell[];
}) {
  return (
    <>
      <div data-slot="eod-calendar" className={EOD_CALENDAR_CLASS}>
        {EOD_WEEKDAYS.map((name) => (
          <span key={name} aria-hidden className={EOD_WEEKDAY_CLASS}>
            {name}
          </span>
        ))}
        {Array.from({ length: blanks }, (_, i) => (
          <span key={`blank-${i}`} aria-hidden />
        ))}
        {cells.map((cell) => (
          <Cell key={cell.date} cell={cell} />
        ))}
        {Array.from({ length: EOD_CALENDAR_PLACES - blanks - cells.length }, (_, i) => (
          <span key={`after-${i}`} aria-hidden className={EOD_CELL_SPACE_CLASS} />
        ))}
      </div>
      <EodCalendarLegend />
    </>
  );
}

function Cell({ cell }: { cell: EodCalendarCell }) {
  const body = (
    <>
      <span className="flex items-baseline gap-1 text-xs leading-4 font-medium tabular-nums">
        {cell.day}
        {cell.state === "today" ? (
          <span className="text-muted-foreground hidden font-normal lg:inline">Live</span>
        ) : null}
      </span>
      {cell.bars ? (
        <span aria-hidden className={EOD_CELL_BARS_CLASS}>
          <Bar value={cell.bars.done} colour={EOD_BAR_COLOURS.done} />
          <Bar value={cell.bars.tasks} colour={EOD_BAR_COLOURS.tasks} />
          <Bar value={cell.bars.overdue} colour={EOD_BAR_COLOURS.overdue} />
        </span>
      ) : (
        <span className="text-muted-foreground flex h-4 items-end text-xs leading-4">
          {cell.off ? <span aria-hidden>Off</span> : null}
          {/* Phone: "Live" under the day number, as the drawing's phone frame (owner walk, 8 Dec). */}
          {cell.state === "today" ? (
            <span aria-hidden className="lg:hidden">
              Live
            </span>
          ) : null}
        </span>
      )}
    </>
  );
  const shared = {
    "data-slot": "eod-day",
    "data-date": cell.date,
    "data-state": cell.state,
    ...(cell.off ? { "data-off": "" } : {}),
  };
  if (cell.state === "future") {
    return (
      <span
        {...shared}
        aria-label={cell.label}
        className={cn(EOD_CELL_CLASS, "border-border opacity-35")}
      >
        {body}
      </span>
    );
  }
  return (
    <DrillLink
      {...shared}
      href={eodHref(cell.date)}
      aria-label={cell.label}
      className={cn(
        EOD_CELL_CLASS,
        cell.state === "today"
          ? "border-foreground ring-foreground ring-1 ring-inset"
          : "border-border",
        "active:bg-muted/60 focus-visible:ring-ring outline-none focus-visible:ring-2",
      )}
    >
      {body}
    </DrillLink>
  );
}

function Bar({ value, colour }: { value: number; colour: string }) {
  return (
    <span
      className={cn("min-h-0.5 flex-1 rounded-none", colour)}
      style={{ height: `${eodBarHeight(value)}%` }}
    />
  );
}
