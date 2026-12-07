import { cn } from "@/core/lib/utils";

import { EOD_LEGEND_CLASS } from "./list-row";

/**
 * v3.13 the calendar's weekdays, bar colours and key: plain server markup, shared by the page and
 * its loading screen (a loading screen imports no client file, must-know "Budgets and bundle").
 */

/** Monday first, Sunday (the usual day off) last. */
export const EOD_WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/** The three bars' colours: done (good), tasks completed (neutral), overdue at close (red). */
export const EOD_BAR_COLOURS = {
  done: "bg-success",
  tasks: "bg-neutral/60",
  overdue: "bg-danger",
} as const;

export function EodCalendarLegend({ slot = "eod-calendar-key" }: { slot?: string }) {
  return (
    <p data-slot={slot} className={EOD_LEGEND_CLASS}>
      <Key colour={EOD_BAR_COLOURS.done}>Deliverables done</Key>
      <Key colour={EOD_BAR_COLOURS.tasks}>Tasks completed</Key>
      <Key colour={EOD_BAR_COLOURS.overdue}>Overdue at close</Key>
      <span>One scale for all three: full height = 8.</span>
    </p>
  );
}

function Key({ colour, children }: { colour: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className={cn("size-2.5 rounded-sm", colour)} />
      {children}
    </span>
  );
}
