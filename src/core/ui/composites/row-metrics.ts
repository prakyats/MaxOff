/**
 * Row geometry shared between real content and the skeleton that stands in for it
 * (ARCHITECTURE §14.1: "skeletons trace their own screen").
 *
 * These exist so a card and its loading placeholder cannot drift apart. If a card's height
 * changes here, the skeleton changes with it; `loading-state.test.tsx` fails if either side
 * stops using the constant.
 */

/** Height of one mobile card row in `DataTable`, and of one `shape="cards"` skeleton row. */
export const CARD_ROW_MIN_H = "min-h-16";

/** Horizontal and vertical padding inside a mobile card row. */
export const CARD_ROW_PADDING = "px-4 py-3";

/**
 * Large system text (§14.2 i, 2.7b): a card row wraps instead of squeezing its title to nothing.
 * The row is `flex-wrap`; the title keeps at least 6rem (rem, so it grows with the text), and
 * once the trailing part no longer fits beside it, that part moves to a second line, right-aligned.
 * At the default text size every row stays on one line, so the skeletons still trace it.
 */
export const CARD_ROW_TITLE = "min-w-0 flex-[1_1_6rem]";
export const CARD_ROW_TRAILING = "ml-auto shrink-0";

/**
 * One row of a Settings list (`ListRowActions` inside it; owner 23 Dec 2026): 56 px, its words on the left,
 * its actions on the right, and a tint under the pointer when the row opens. `group/row` is what the row's
 * icons look at; the ends follow the list's rounded corners.
 */
export const SETTINGS_ROW =
  "group/row relative flex min-h-14 flex-wrap items-center justify-between gap-2 px-3 py-2.5 transition-colors first:rounded-t-lg last:rounded-b-lg has-data-[slot=row-open]:hover:bg-muted/50 sm:px-4";

/** Height of one settings / grouped-list row. */
export const LIST_ROW_MIN_H = "min-h-11";

/**
 * Height of one compact approval row (`ApprovalGroup` with `layout="rows"`, the Owner's Today):
 * v3.2 (one truth spec §A): beside a 44px button, 6px above and below it: 56px (the 44px tap
 * target with room, spec rule 6). From `md` one line beside a 32px button: 48px (owner 22 Dec 2026).
 */
export const APPROVAL_ROW_MIN_H = "min-h-14 md:min-h-(--row-h)";

/**
 * A compact approval row at large system text (v3.2; CI 46833728229, `mobile.spec` /today at 130 %
 * and 200 %): the row wraps (`APPROVAL_ROW_WRAP` on the row), its words keep at least 10 rem or the
 * whole width (`APPROVAL_ROW_WORDS`), so when the button no longer fits beside them it moves under
 * them, right-aligned (`APPROVAL_ROW_BUTTON`), instead of squeezing the name to a sliver. At the
 * default text size the words stay beside the button (6px above and below the 44px target).
 */
export const APPROVAL_ROW_WRAP = "flex-wrap";
export const APPROVAL_ROW_WORDS = "min-w-[min(100%,10rem)] flex-1";
export const APPROVAL_ROW_BUTTON = "ms-auto my-1.5 shrink-0 md:my-1";

/**
 * A button inside a row (Show, Call, beside Next: ‹stage›), with `size="sm"`: a 44 px target on a phone,
 * the small control's own height from `md`. One place, so a row's buttons change together (the calm
 * Clients, owner 23 Dec 2026).
 */
export const ROW_BUTTON = "h-11 shrink-0 md:h-7";

/** A group on the Owner's Approvals: its heading's line, its card, and "Show all n" as its last row. */
export const APPROVAL_LIST_HEADING =
  "flex min-h-11 flex-wrap items-center justify-between gap-3 md:mb-1 md:min-h-9";
/** Its quiet batch button's place, beside the heading ("Approve all…", "Approve 5 on time…"). */
export const APPROVAL_LIST_ACTION = "ml-auto -me-1 shrink-0 text-sm";
export const APPROVAL_LIST =
  "border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border";
export const APPROVAL_SHOW_ALL =
  "text-muted-foreground flex min-h-11 w-full items-center justify-between gap-3 px-4 text-left text-sm";
