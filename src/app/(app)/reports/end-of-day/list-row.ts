/**
 * The End of day list's geometry, shared by the page and its loading screen (ARCHITECTURE §14.1:
 * a skeleton traces its own screen), so the two cannot drift apart: the bordered list, and each
 * row's height and padding around its two lines (the day, then live / saved / not saved).
 */
export const EOD_LIST_CLASS =
  "border-border divide-border divide-y overflow-hidden rounded-lg border";

export const EOD_ROW_CLASS = "flex min-h-14 items-center gap-3 px-4 py-3";

/**
 * v3.13 the page's two columns (locked design: today, yesterday and the pace card on the left, the
 * month calendar on the right; one column on a phone), the pace card, and the calendar's grid and
 * cells (44 px or more, text 12 px or more), shared by the page and its loading screen.
 */
export const EOD_COLUMNS_CLASS = "grid items-start gap-4 lg:grid-cols-2";

export const EOD_PACE_CLASS = "border-border rounded-lg border p-4";

/** The 14 bars' box under the pace figure. */
export const EOD_PACE_BARS_CLASS = "mt-3 flex h-12 items-end gap-1";

export const EOD_CALENDAR_CLASS = "grid grid-cols-7 gap-1";

export const EOD_WEEKDAY_CLASS = "text-muted-foreground py-1 text-center text-xs";

export const EOD_CELL_CLASS =
  "flex min-h-14 min-w-0 flex-col items-stretch gap-1 rounded-md border px-1 pt-1 pb-1.5";

/** The three bars' box inside a cell. */
export const EOD_CELL_BARS_CLASS = "flex h-6 items-end justify-center gap-0.5";

export const EOD_LEGEND_CLASS = "text-muted-foreground mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs";
