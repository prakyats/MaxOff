import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import type { ComponentProps } from "react";

import { cn } from "@/core/lib/utils";
import { buttonVariants } from "@/core/ui/primitives/button-variants";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { CompactLine } from "./compact-line";
import {
  APPROVAL_LIST,
  APPROVAL_LIST_HEADING,
  APPROVAL_ROW_BUTTON,
  APPROVAL_ROW_MIN_H,
  APPROVAL_ROW_WORDS,
  APPROVAL_ROW_WRAP,
  APPROVAL_SHOW_ALL,
  LIST_ROW_MIN_H,
} from "./row-metrics";

/**
 * The Owner's approval rows (`ApprovalGroup` with `layout="rows"`, Today) while the screen loads: the
 * same list box, the same row height and the same line (`CompactLine`): the photo, the name and its one
 * fact, on one line from 26 rem and the fact under the name on a phone, then the one outlined button
 * (44px on a phone, 32px from `md`).
 */
export function ApprovalRowsSkeleton({
  rows = 2,
  avatars = false,
}: {
  rows?: number;
  /** The person's 28 px photo before the name (#89). */
  avatars?: boolean;
}) {
  return (
    <ul aria-hidden data-slot="loading-approval-rows" className={APPROVAL_LIST}>
      <ApprovalRowSkeletons rows={rows} avatars={avatars} />
    </ul>
  );
}

/** A group of the Owner's Approvals (`layout="list"`) while the screen loads: its heading, its rows. */
export function ApprovalListSkeleton({
  rows,
  action = false,
  opens = false,
  more = false,
}: {
  rows: number;
  /** "Approve all…" beside the heading. */
  action?: boolean;
  /** Its rows only open (Extra work, Expenses): › in the button's place. */
  opens?: boolean;
  /** "Show all n" under its oldest three. */
  more?: boolean;
}) {
  return (
    <div aria-hidden data-slot="loading-approval-group">
      <div className={APPROVAL_LIST_HEADING}>
        <Skeleton className="h-3.5 w-24" />
        {action ? <Skeleton className="h-3.5 w-20" /> : null}
      </div>
      <ul className={APPROVAL_LIST}>
        <ApprovalRowSkeletons rows={rows} avatars opens={opens} />
        {more ? (
          <li className={APPROVAL_SHOW_ALL}>
            <Skeleton className="h-3.5 w-20" />
            <ChevronDownIcon className="text-faint size-4 shrink-0" />
          </li>
        ) : null}
      </ul>
    </div>
  );
}

/** What a row will say and its button (none: it only opens), where the page already knows them. */
export type ApprovalRowWords = Pick<
  ComponentProps<typeof CompactLine>,
  "kind" | "title" | "marker" | "detail" | "waiting" | "person"
> & { button?: string };

/** `CompactLine`'s words as the skeleton's bars: hidden, each keeping its own place and lines. */
const WORDS_AS_BARS = cn(
  "motion-safe:animate-pulse **:text-transparent! **:aria-hidden:bg-transparent!",
  "**:data-[slot=approval-title]:skeleton-words **:data-[slot=approval-waiting]:skeleton-words",
  "**:data-[slot=approval-kind]:skeleton-words",
  "**:data-[slot=approval-detail]:skeleton-words **:data-[slot=approval-detail]:box-decoration-clone",
);

/**
 * The rows alone, for a list that is already drawn: Today's Needs you, where each group's rows
 * come in their own chunk (X5, `owner-today.tsx`). The server knows what each group's rows will say,
 * so its boundary's fallback is those rows' own words as bars: a name or a fact that wraps on a phone
 * keeps its lines (22 Dec 2026), the card has its final height from the first paint, and the rows
 * replace these in place. A loading screen, which knows no words, asks for a number of rows.
 */
export function ApprovalRowSkeletons({
  rows,
  avatars = false,
  opens = false,
}: {
  rows: number | readonly ApprovalRowWords[];
  avatars?: boolean;
  /** A number of rows that only open: › in the button's place (known words say so themselves). */
  opens?: boolean;
}) {
  const each: readonly (ApprovalRowWords | null)[] =
    typeof rows === "number" ? Array.from({ length: rows }, () => null) : rows;
  const photo = avatars ? <Skeleton className="size-7 shrink-0 rounded-full" /> : null;
  return each.map((words, i) => {
    const onlyOpens = words ? words.button === undefined : opens;
    return (
      <li
        key={i}
        aria-hidden
        data-slot="loading-approval-row"
        className={cn(
          "flex min-w-0 items-center gap-x-3",
          !onlyOpens && "pr-4",
          APPROVAL_ROW_MIN_H,
          APPROVAL_ROW_WRAP,
        )}
      >
        <div
          className={cn(
            "flex items-center gap-2 py-2 pl-4",
            APPROVAL_ROW_WORDS,
            onlyOpens && "pr-4",
          )}
        >
          {words ? (
            <span className={cn("flex min-w-0 flex-1", WORDS_AS_BARS)}>
              <CompactLine
                lead={photo}
                kind={words.kind}
                title={words.title}
                marker={words.marker}
                detail={words.detail}
                waiting={words.waiting}
                person={words.person ?? false}
              />
            </span>
          ) : (
            <span className="@container/line flex min-w-0 flex-1 items-center gap-3">
              {photo}
              <span className="flex min-w-0 flex-1 flex-col @min-[26rem]/line:flex-row @min-[26rem]/line:justify-between">
                <span className="flex h-5 min-w-0 items-center">
                  <Skeleton className="h-3.5 w-20 max-w-full" />
                </span>
                <span className="flex h-5 min-w-0 items-center">
                  <Skeleton className="h-3.5 w-36 max-w-full" />
                </span>
              </span>
            </span>
          )}
          {onlyOpens ? <ChevronRightIcon className="text-faint size-4 shrink-0" /> : null}
        </div>
        {onlyOpens ? null : words ? (
          // The button's own width, so the words beside it wrap where they will.
          <span
            className={cn(
              buttonVariants(),
              "bg-muted text-transparent motion-safe:animate-pulse",
              "h-11 border-transparent md:h-8",
              APPROVAL_ROW_BUTTON,
            )}
          >
            {words.button}
          </span>
        ) : (
          <Skeleton className={cn("h-11 w-21 rounded-lg md:h-8 md:w-18", APPROVAL_ROW_BUTTON)} />
        )}
      </li>
    );
  });
}

// Its own file, with no "use client" (6.0): a loading screen that draws it must not pull the
// group's client code (the confirmation, the dialogs) into its route's first load.
/**
 * An Admin's Approvals (`ApprovalGroup` with `layout="group"`) while the screen loads (ARCHITECTURE
 * §14.1): the same header row, the same two-line rows led by a 20 px photo and the same two buttons,
 * stacked under the text on a phone and beside it from `md` up, so nothing moves when the data
 * arrives.
 */
export function ApprovalGroupSkeleton({ rows }: { rows: number }) {
  return (
    <div aria-hidden data-slot="loading-approval-group">
      <div className="mb-2 flex min-h-11 items-center justify-between gap-3">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="h-11 w-28 rounded-md md:h-7" />
      </div>
      <ul className="border-border divide-border bg-card shadow-raised divide-y rounded-lg border">
        {Array.from({ length: rows }, (_, i) => (
          <li
            key={i}
            className={cn(
              "flex flex-col gap-2 px-4 py-3 md:flex-row md:items-center md:gap-4",
              LIST_ROW_MIN_H,
            )}
          >
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <Skeleton className="size-5 shrink-0 rounded-full" />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-3.5 w-1/3" />
                {/* How long it has waited (B4 context, V3). */}
                <Skeleton className="h-3 w-20" />
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2 *:flex-1 md:*:flex-none">
              {/* The state chip (V5b: the one row anatomy's chips, then the actions). */}
              <Skeleton className="h-5 w-24 flex-none! self-center rounded-full" />
              <Skeleton className="h-11 rounded-md md:h-8 md:w-20" />
              <Skeleton className="h-11 rounded-md md:h-8 md:w-20" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
