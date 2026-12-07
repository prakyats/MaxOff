/**
 * The Revenue page's boxes, shared by the page and its skeleton so the skeleton traces it
 * (ARCHITECTURE §14.1): the month row, the category filter (one row of chips), the month's figures, and a client's card with its lines.
 */
export const REVENUE_PAGE = "flex min-w-0 flex-col gap-4";
export const REVENUE_PAGER = "flex min-h-11 items-center justify-between gap-2";
/**
 * The category filter (corrected locked design, 3 Dec 2026, page 11): one row of chips that never
 * wraps (it scrolls sideways if the text is very large), 44 px on a phone, 36 px on a laptop.
 */
export const REVENUE_FILTER = "flex gap-2 overflow-x-auto [scrollbar-width:none]";
export const REVENUE_FILTER_CELL =
  "rounded-control border-border flex min-h-11 shrink-0 items-center justify-center border px-3.5 text-sm font-medium whitespace-nowrap md:min-h-9";
export const REVENUE_CARD =
  "border-border bg-card shadow-raised divide-border divide-y overflow-hidden rounded-lg border text-sm";
export const REVENUE_FIGURES = "grid grid-cols-3 gap-3 px-4 py-3";
/**
 * v3.4 part 2, at a glance: the ring and the three figures in one band, then the bar and its key.
 * The figures sit beside the ring, one under another on a narrow phone, three across from 420 px.
 */
export const REVENUE_GLANCE = "flex flex-col gap-3 px-4 py-4";
export const REVENUE_GLANCE_BAND = "flex flex-wrap items-center gap-3 sm:gap-4";
/** The money ring's four figures, one a line (the locked Reports design): they are the bar's key. */
export const REVENUE_GLANCE_FIGURES = "grid min-w-0 flex-1 basis-48 grid-cols-1 gap-y-0.5";
export const REVENUE_SECTION = "flex min-w-0 flex-col gap-2";
/**
 * A client's own head (v3.12, locked design): name and achieved of potential, the bar with a mark
 * at potential, then Remaining and the notes.
 */
export const REVENUE_CLIENT_HEAD = "flex min-h-24 flex-col justify-center gap-1.5 px-4 py-3";
/** The thin achieved bar of a category row and a client head. */
export const REVENUE_BAR = "bg-neutral-soft relative block h-2 w-full rounded-full";
/** A category row in the summary card (v3.12): name and achieved of potential over its bar. */
export const REVENUE_CATEGORY_ROW = "flex min-h-14 flex-col justify-center gap-1.5 px-4 py-2";
/** One line (a cycle or a one-time project): two lines of text beside its figure. */
export const REVENUE_LINE = "flex min-h-16 items-center gap-3 px-4 py-2";
export const REVENUE_LINE_TEXT = "flex min-w-0 flex-1 flex-col gap-0.5";
export const REVENUE_LINE_FIGURE = "flex shrink-0 flex-col items-end gap-0.5 text-right";

/** The money bar's parts (v3.6 Revenue, v3.7 the Money card), in the locked design's colours. */
export const MONEY_FILLS = {
  achieved: "bg-success",
  remaining: "bg-neutral/40",
  onHold: "held-stripes",
  // The locked Reports design (3 Dec 2026): closed, not achieved is neutral, never red.
  notAchieved: "bg-neutral-soft",
} as const;
export const MONEY_NAMES = {
  achieved: "Achieved",
  remaining: "Remaining",
  onHold: "On hold",
  notAchieved: "Closed, not achieved",
} as const;
