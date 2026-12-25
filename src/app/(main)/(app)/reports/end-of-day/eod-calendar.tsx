import { cn } from "@/core/lib/utils";
import { DrillLink } from "@/core/ui/composites/drill-link";
import {
  eodBarHeight,
  eodHref,
  type EodCalendarCell,
  type EodScales,
  eodScales,
} from "@/modules/reports";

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
 * carries three bars (deliverables done, tasks completed, overdue at close): since v3.15 E2 done and
 * completed on the month's busiest day's scale, overdue on its own, with the day's overdue number in
 * red above its bar; today is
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
  const scales = eodScales(cells);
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
          <Cell key={cell.date} cell={cell} scales={scales} />
        ))}
        {Array.from({ length: EOD_CALENDAR_PLACES - blanks - cells.length }, (_, i) => (
          <span key={`after-${i}`} aria-hidden className={EOD_CELL_SPACE_CLASS} />
        ))}
      </div>
      <EodCalendarLegend />
    </>
  );
}

function Cell({ cell, scales }: { cell: EodCalendarCell; scales: EodScales }) {
  const overdue = cell.bars?.overdue ?? 0;
  const body = (
    <>
      <span className="flex items-baseline gap-1 text-xs leading-4 font-medium tabular-nums">
        {cell.day}
        {cell.state === "today" ? (
          <span className="text-muted-foreground hidden font-normal lg:inline">Live</span>
        ) : null}
        {/* v3.15 E2: the day's overdue number above its bar (the bar is the cell's last), red:
            overdue is the only red (colour rule); 12 px, the type scale's smallest step. */}
        {overdue > 0 ? (
          <span
            aria-hidden
            data-slot="eod-day-overdue"
            className="text-danger ml-auto text-xs leading-4 font-semibold"
          >
            {overdue}
          </span>
        ) : null}
      </span>
      {cell.bars ? (
        <span aria-hidden className={EOD_CELL_BARS_CLASS}>
          <Bar value={cell.bars.done} full={scales.work} colour={EOD_BAR_COLOURS.done} />
          <Bar value={cell.bars.tasks} full={scales.work} colour={EOD_BAR_COLOURS.tasks} />
          <Bar value={overdue} full={scales.overdue} colour={EOD_BAR_COLOURS.overdue} />
        </span>
      ) : (
        <span className="text-muted-foreground flex h-4 items-end text-xs leading-4">
          {cell.off ? (
            // On a faded day ahead the word takes the number's colour, or it could not be read (v7.2).
            <span aria-hidden className={cell.state === "future" ? "text-foreground" : undefined}>
              Off
            </span>
          ) : null}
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
        className={cn(EOD_CELL_CLASS, "border-border opacity-60")}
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

function Bar({ value, full, colour }: { value: number; full: number; colour: string }) {
  return (
    <span
      className={cn("min-h-0.5 flex-1 rounded-none", colour)}
      style={{ height: `${eodBarHeight(value, full)}%` }}
    />
  );
}
