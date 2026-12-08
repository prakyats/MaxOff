/**
 * The End of day list's geometry, shared by the page and its loading screen (ARCHITECTURE §14.1:
 * a skeleton traces its own screen), so the two cannot drift apart: the bordered list, and each
 * row's height and padding around its two lines (the day, then live / saved / not saved).
 */
export const EOD_LIST_CLASS =
  "border-border bg-card divide-border divide-y overflow-hidden rounded-lg border shadow-sm";

export const EOD_ROW_CLASS = "flex min-h-14 items-center gap-3 px-4 py-3";

/**
 * v3.13 the page's two columns (locked design: today, yesterday and the pace card on the left, the
 * month calendar on the right; one column on a phone), the pace card, and the calendar's grid and
 * cells (44 px or more, text 12 px or more), shared by the page and its loading screen.
 */
export const EOD_COLUMNS_CLASS = "grid items-start gap-4 lg:grid-cols-2";

export const EOD_PACE_CLASS = "border-border bg-card rounded-lg border p-4 shadow-sm lg:px-5";

/** The 14 bars' box under the pace figure. */
export const EOD_PACE_BARS_CLASS = "mt-2.5 flex h-16 items-end gap-[3px] px-1";

export const EOD_CALENDAR_CLASS = "grid grid-cols-7 gap-1";

export const EOD_WEEKDAY_CLASS = "text-muted-foreground text-center text-xs";

export const EOD_CELL_CLASS =
  "bg-card flex min-h-12 min-w-0 flex-col items-stretch justify-between rounded-md border px-[5px] py-1 lg:min-h-16 lg:px-2 lg:py-1.5";

/** The three bars' box inside a cell. */
export const EOD_CELL_BARS_CLASS = "flex h-4 items-end gap-0.5";

export const EOD_LEGEND_CLASS =
  "text-muted-foreground mt-2 flex flex-wrap gap-x-3.5 gap-y-1.5 text-xs";

/** The month pager: ‹ month › across the column on a phone, together on the left on a laptop. */
export const EOD_PAGER_CLASS =
  "mb-3 flex min-h-11 items-center justify-between gap-2 lg:justify-start lg:gap-1";

/**
 * The pace card's lines hold two lines' height on a phone, where the card sits above the calendar:
 * its words (the window, the rate, the note) wrap differently with the data, and the calendar below
 * must not move when the page arrives (§14.1; loading-screens trace, PR #212). Beside the calendar on a
 * laptop nothing sits below it, so the lines take their own height there.
 */
export const EOD_PACE_TWO_LINES = "min-h-8 lg:min-h-0";
export const EOD_PACE_FIGURE_LINES = "min-h-14 lg:min-h-0";

/**
 * Six weeks of places, always (owner walk, 8 Dec): a month that needs five or six rows keeps the same
 * height, so paging to another month never moves the page. Empty places hold a cell's height.
 */
export const EOD_CALENDAR_PLACES = 42;
export const EOD_CELL_SPACE_CLASS = "min-h-12 lg:min-h-16";
