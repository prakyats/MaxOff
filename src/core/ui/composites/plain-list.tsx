import { ChevronDownIcon, ChevronRightIcon, HourglassIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { markLive } from "@/core/ui/navigation/attributes";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { APPROVAL_LIST, APPROVAL_SHOW_ALL } from "./row-metrics";

/**
 * A calm list (Attendance, Claims and Alerts, owner 23 Dec 2026): a group's name, its card, and rows that
 * open. A row says what one needs and nothing more; the rest is in its panel (`ReviewSheet`), where its
 * actions are, so no row has a button. Heights as the calm Today's: 48 px on a laptop, 56 px on a phone.
 *
 * **Columns** are the list's own, never the viewport's (`@container/list`): from 38 rem every row shares
 * them (a subgrid), so a column is as wide as its longest cell and all rows line up; narrower, a row's
 * lines stand under each other. Several groups share one set (`PlainGroups`), so they line up under each other
 * too. Its own file with no "use client", so a loading screen can draw it.
 */

/** A row's line, and its place in the list's columns. */
export const PLAIN_ROW =
  "flex min-h-14 w-full min-w-0 items-center gap-3 px-4 py-2 text-left text-sm md:min-h-(--row-h)";
export const PLAIN_ROW_COLUMNS =
  "@min-[38rem]/list:col-span-full @min-[38rem]/list:grid @min-[38rem]/list:grid-cols-subgrid @min-[38rem]/list:gap-x-6";
/** The row's ›: 12 px after its last cell, as where it isn't in columns (their gap is 24 px). */
const OPENS_SIGN = "size-4 shrink-0";
const OPENS_SIGN_COLUMNS = "@min-[38rem]/list:-ml-3";
const OPENS = "focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset";
const HEADING = "col-span-full mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2";
/** The heading's height beside the tab's button (44 px on a phone, 32 px on a laptop), and alone. */
const HEADING_WITH_ACTION = "min-h-11 md:min-h-(--button-h)";
const HEADING_ALONE = "min-h-5";
const GROUP = "@container/list min-w-0 not-first:mt-6";
/** A group whose columns are the list's (`PlainGroups`): from 38 rem it hands them on to its card. */
const GROUP_IN_COLUMNS = cn("min-w-0 not-first:mt-6", PLAIN_ROW_COLUMNS);

/**
 * Several groups in the same columns: each as wide as its longest cell in any of them. A group with columns
 * of its own would size them by its own cells, and stand a few pixels beside the next.
 */
export function PlainGroups({ columns, children }: { columns: string; children: ReactNode }) {
  return (
    <div className={GROUP}>
      <div className={columns}>{children}</div>
    </div>
  );
}

export function PlainGroup({
  id,
  title,
  note,
  action,
  columns,
  inColumns = false,
  names,
  children,
}: {
  id: string;
  title: string;
  /** After the name, quietly: a sum. */
  note?: ReactNode;
  /** The tab's one button, beside its first group. */
  action?: ReactNode;
  /** The list's columns from 38 rem (`@min-[38rem]/list:grid …`); without them a row lays itself out. */
  columns?: string;
  /** One of several in `PlainGroups`: its rows stand in their columns. */
  inColumns?: boolean;
  /** What the columns hold, said once: only the first of several groups has them. */
  names?: ColumnNames | undefined;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={`${id}-title`}
      data-slot={id}
      className={inColumns ? GROUP_IN_COLUMNS : GROUP}
    >
      <div className={cn(HEADING, action ? HEADING_WITH_ACTION : HEADING_ALONE)}>
        <h2 id={`${id}-title`} className="text-group font-semibold">
          {title}
          {note ? (
            <span className="text-muted-foreground font-normal tabular-nums"> · {note}</span>
          ) : null}
        </h2>
        {action}
      </div>
      <ul className={cn(APPROVAL_LIST, inColumns ? PLAIN_ROW_COLUMNS : columns)}>
        {names ? <PlainNames {...names} /> : null}
        {children}
      </ul>
    </section>
  );
}

/** A card under the groups with no name on it: what it holds belongs to none of them ("2 withdrawn"). */
export function PlainCard({
  slot,
  label,
  inColumns = false,
  children,
}: {
  slot: string;
  /** What a screen reader hears it is. */
  label: string;
  /** Under the groups of `PlainGroups`: its rows stand in their columns. */
  inColumns?: boolean;
  children: ReactNode;
}) {
  return (
    <div data-slot={slot} className={inColumns ? GROUP_IN_COLUMNS : GROUP}>
      <ul aria-label={label} className={cn(APPROVAL_LIST, inColumns && PLAIN_ROW_COLUMNS)}>
        {children}
      </ul>
    </div>
  );
}

/** A list's column names in their order, and what opening a row does (for a screen reader). */
export type ColumnNames = { names: readonly string[]; opens: string };

/** The columns' names over the first row, quietly, as a table says them: only where there are columns. */
function PlainNames({ names, opens }: ColumnNames) {
  return (
    <li
      data-slot="plain-names"
      className={cn(
        "text-muted-foreground hidden px-4 py-1.5 text-xs @min-[38rem]/list:grid",
        PLAIN_ROW_COLUMNS,
      )}
    >
      {names.map((name) => (
        <span key={name}>{name}</span>
      ))}
      <span className="sr-only">{opens}</span>
    </li>
  );
}

/** A row that opens what it says. */
export function PlainRow({
  slot,
  id,
  onOpen,
  inColumns = false,
  low = false,
  children,
}: {
  slot: string;
  /** The record it opens: names the row, so a tap made before the page is ready is kept (§14.2 l). */
  id: string;
  onOpen: () => void;
  /** Its cells stand in the list's columns. */
  inColumns?: boolean;
  /** One short line at every width (a day): 48 px on a phone too. */
  low?: boolean;
  children: ReactNode;
}) {
  return (
    <li className={cn(inColumns && PLAIN_ROW_COLUMNS)}>
      <button
        type="button"
        ref={markLive}
        data-slot={slot}
        data-hold-tap={`${slot}:${id}`}
        onClick={onOpen}
        className={cn(
          "pressable-row",
          PLAIN_ROW,
          OPENS,
          low && "min-h-12 md:min-h-12",
          inColumns && PLAIN_ROW_COLUMNS,
        )}
      >
        {children}
        <ChevronRightIcon
          className={cn("text-muted-foreground", OPENS_SIGN, inColumns && OPENS_SIGN_COLUMNS)}
          aria-hidden
        />
      </button>
    </li>
  );
}

/**
 * The last line of a card, holding what is folded ("2 withdrawn"). Opening it is a view: it unfolds in
 * place, adds no history, and starts folded again on the next visit.
 */
export function FoldRow({
  slot,
  open,
  onToggle,
  children,
}: {
  slot: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <li className="col-span-full">
      <button
        type="button"
        ref={markLive}
        data-slot={slot}
        data-hold-tap={slot}
        aria-expanded={open}
        onClick={onToggle}
        className={cn("pressable-row", APPROVAL_SHOW_ALL, OPENS)}
      >
        {children}
        <ChevronDownIcon
          className={cn("size-4 shrink-0 motion-safe:transition-transform", open && "rotate-180")}
          aria-hidden
        />
      </button>
    </li>
  );
}

/**
 * The one sign for waiting, on every screen (owner 22 Dec 2026): the amber hourglass. Alone beside a name
 * it says "Waiting" on hover and to a screen reader; with `words`, where someone reads one request.
 */
export function WaitingSign({ words, className }: { words?: string; className?: string }) {
  return (
    <span
      data-slot="waiting-sign"
      title={words ? undefined : "Waiting"}
      className={cn("inline-flex shrink-0 items-center gap-1.5", className)}
    >
      <HourglassIcon aria-hidden className="text-attention size-3.5 shrink-0" />
      {words ?? <span className="sr-only">Waiting</span>}
    </span>
  );
}

/**
 * A group while its screen loads: the same heading, the same card, `rows` rows of the caller's own cells
 * (bars on the real line heights) and the row's ›, so nothing moves when the words arrive.
 */
export function PlainGroupSkeleton({
  rows,
  title = "w-20",
  action,
  columns,
  inColumns = false,
  names,
  low = false,
  children,
}: {
  rows: number;
  /** The name's width. */
  title?: string;
  /** The tab's button, traced by the caller. */
  action?: ReactNode;
  columns?: string;
  /** One of several in `PlainGroups`, as the groups it stands for. */
  inColumns?: boolean;
  names?: ColumnNames;
  low?: boolean;
  /** One row's cells. */
  children: ReactNode;
}) {
  return (
    <div
      aria-hidden
      data-slot="loading-plain-group"
      className={inColumns ? GROUP_IN_COLUMNS : GROUP}
    >
      <div className={cn(HEADING, action ? HEADING_WITH_ACTION : HEADING_ALONE)}>
        <Skeleton className={cn("h-3.5", title)} />
        {action}
      </div>
      <PlainRowsSkeleton
        rows={rows}
        columns={inColumns ? PLAIN_ROW_COLUMNS : columns}
        names={names}
        low={low}
      >
        {children}
      </PlainRowsSkeleton>
    </div>
  );
}

/** The card and its rows alone, for a list with no name of its own (a month's days). */
export function PlainRowsSkeleton({
  rows,
  columns,
  names,
  head,
  low = false,
  children,
}: {
  rows: number;
  columns?: string | undefined;
  names?: ColumnNames | undefined;
  /** The names over a list whose rows lay themselves out. */
  head?: ReactNode;
  low?: boolean;
  children: ReactNode;
}) {
  return (
    <ul aria-hidden data-slot="loading-plain-rows" className={cn(APPROVAL_LIST, columns)}>
      {names ? <PlainNames {...names} /> : null}
      {head}
      {Array.from({ length: rows }, (_, index) => (
        <li
          key={index}
          className={cn(PLAIN_ROW, low && "min-h-12 md:min-h-12", columns && PLAIN_ROW_COLUMNS)}
        >
          {children}
          <ChevronRightIcon
            className={cn("text-faint", OPENS_SIGN, columns && OPENS_SIGN_COLUMNS)}
          />
        </li>
      ))}
    </ul>
  );
}

/** One line of a row while it loads: a bar on the 20 px line it stands for. */
export function LineBar({ width, className }: { width: string; className?: string }) {
  return (
    <span className={cn("flex h-5 min-w-0 items-center", className)}>
      <Skeleton className={cn("h-3.5 max-w-full", width)} />
    </span>
  );
}
