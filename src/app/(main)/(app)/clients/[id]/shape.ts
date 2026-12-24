/** What a client's Work and its loading outline share, so the outline cannot drift from the page. */

/** The work, then the client's own column beside it from `lg`; on a phone one after the other. */
export const WORK_COLUMNS_CLASS =
  "flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(15rem,19rem)] lg:items-start lg:gap-8";

/** How many deliverables Work shows before "All 7 open". */
export const WORK_ROWS_SHOWN = 5;

/** About's two columns, equal from `lg`. */
export const ABOUT_COLUMNS_CLASS =
  "flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8";
