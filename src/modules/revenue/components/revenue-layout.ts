/**
 * The Revenue page's boxes, shared by the page and its skeleton so the skeleton traces it
 * (ARCHITECTURE §14.1): the month row, the category filter (one row of chips), the month's figures, and a client's card with its lines.
 */
export const REVENUE_PAGE = "flex min-w-0 flex-col gap-4";
/** The month row: spread on a phone; "‹ December 2026 ›" together at the left from `md` (`.laptop .pager`). */
export const REVENUE_PAGER =
  "flex min-h-11 items-center justify-between gap-2 md:justify-start md:gap-1";
/**
 * The category filter (corrected locked design, 3 Dec 2026, page 11): one row of chips that never
 * wraps (it scrolls sideways if the text is very large), 44 px on a phone, 36 px on a laptop.
 */
/**
 * v3.15 V2 (owner, 10 Dec 2026): the category chips are the app's segmented control (Reports'
 * Week · Month · Custom): a muted track, the chosen cell raised. Still one line; at large text it
 * scrolls sideways inside itself, never the page.
 */
export const REVENUE_FILTER =
  "bg-muted flex gap-1 overflow-x-auto rounded-lg p-1 [scrollbar-width:none] md:w-fit md:self-start";
export const REVENUE_FILTER_CELL =
  "flex min-h-11 flex-1 shrink-0 items-center justify-center rounded-segment px-3 text-sm font-medium whitespace-nowrap md:min-h-9 md:px-[22px]";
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
 * The locked design's bar row (`.hb`, v3.12): on a phone the name and the figure on one line and
 * the bar under them; from `xl` name · bar · figure in one line (260 px · the rest · the figure).
 * By category's rows and each By client card's head.
 * The figure's column holds "₹99,99,999 of ₹99,99,999" and grows with a longer one, so an amount is
 * never cut: at the drawn 110 px the card's edge took its last digits from ₹1 lakh on (22 Dec 2026).
 * Between `lg` and `xl` the page has two columns and this card no room for three cells (the bar was
 * 12 px at 1024), so the row stays as on a phone there.
 */
export const REVENUE_HB =
  "grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-2.5 xl:grid-cols-[minmax(0,260px)_minmax(0,1fr)_minmax(10rem,max-content)] xl:gap-x-4 xl:px-5";
/** The bar's place in `REVENUE_HB`: its own line below `xl`, the middle column from there. */
export const REVENUE_HB_BAR = "col-span-full xl:col-span-1 xl:col-start-2 xl:row-start-1";
/** The thin achieved bar (8 px track, the potential mark 2 × 14 px). */
export const REVENUE_BAR = "bg-neutral-soft relative block h-2 w-full rounded-full";
/** The page under the filter (v3.12, `.two13`): one column on a phone, 1.5 : 1 on a laptop. */
export const REVENUE_COLUMNS =
  "grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]";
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
