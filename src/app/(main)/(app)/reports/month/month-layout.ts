/**
 * Month's layout (v3.12; the locked Reports design; owner's phone walk, 10 Dec 2026): on a laptop the
 * Team card and Expenses to pay side by side (wider Team card), By person under both; on a phone one
 * column, Team, By person, then Expenses to pay (sized to its content, so it moves nothing). Shared
 * with the loading screen.
 */
export const MONTH_GRID =
  "grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]";
/** The Team card: first at every width. */
export const MONTH_TEAM = "min-w-0 lg:col-start-1 lg:row-start-1";
/** Expenses to pay: last on a phone, beside the Team card on a laptop. */
export const MONTH_EXPENSES = "order-last min-w-0 lg:order-none lg:col-start-2 lg:row-start-1";
/** By person: under the Team card on a phone, across both columns on a laptop. */
export const MONTH_PEOPLE = "min-w-0 lg:col-span-2 lg:row-start-2";
