/**
 * Month's "Expenses to pay" card boxes (v3.12), shared by the card and the route's skeleton so
 * the skeleton traces it (ARCHITECTURE §14.1). No `"use client"`: the loading screen imports it.
 */
export const PAY_CARD =
  "border-border bg-card shadow-raised divide-border flex flex-col divide-y overflow-hidden rounded-xl border text-sm";
export const PAY_HEAD = "flex min-h-16 items-center justify-between gap-3 px-4 py-3 sm:px-5";
export const PAY_ROW = "flex min-h-16 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 sm:px-5";
/** A person's name and amount: at least 10rem, so at large text Mark paid wraps under it. */
export const PAY_WHO = "flex min-w-[min(10rem,100%)] flex-1 items-center gap-3";
/**
 * The people list's fixed height (rule 2, every card a fixed height): the four drawn rows (Owner,
 * 8 Dec: never a scroll inside the card); more people are behind "+ n more" (`PAY_MORE`).
 */
/**
 * The people list: four rows' room on a laptop (beside the Team card); on a phone, where the card
 * comes last, it is as tall as its rows (owner's phone walk, 10 Dec 2026).
 */
export const PAY_LIST = "divide-border divide-y lg:min-h-64";
/** The "+ n more" line under the four rows, or a quiet spacer of its height. */
export const PAY_MORE = "flex min-h-12 items-center gap-3 px-4 py-2 sm:px-5";
