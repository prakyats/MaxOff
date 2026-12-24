"use client";

import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  type OnChangeFn,
  type Row,
  type RowSelectionState,
  type SortingState,
  useReactTable,
  type RowData,
} from "@tanstack/react-table";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  SearchIcon,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useMemo, useRef, useState } from "react";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/core/ui/primitives/sheet";

import { cn } from "@/core/lib/utils";
import { ICONS } from "@/core/ui/icons";
import { keyIntent } from "@/core/ui/keyboard/keys";
import { finePointer } from "@/core/ui/keyboard/pointer";
import { replaceViewAddress } from "@/core/ui/navigation/view-address";
import { closeOverlaysThen } from "@/core/ui/overlay/overlay-history";
import { Button } from "@/core/ui/primitives/button";
import { Checkbox } from "@/core/ui/primitives/checkbox";
import { Input } from "@/core/ui/primitives/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/core/ui/primitives/select";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { CARD_ROW_MIN_H, CARD_ROW_PADDING, CARD_ROW_TITLE, CARD_ROW_TRAILING } from "./row-metrics";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/core/ui/primitives/table";

import {
  applyView,
  type DataTableFilter,
  type DataTableSearch,
  type DataTableView,
  isNarrowed,
  carriesOldSearch,
  paramsForView,
  viewFromParams,
} from "./data-table-view";
import { DrillLink } from "./drill-link";
import { EmptyState } from "./empty-state";
import { LoadingState } from "./loading-state";

declare module "@tanstack/react-table" {
  // A column's own cell class, e.g. a long title that may wrap so the table fits its card
  // (All tasks' Type column was cut at 1280 px, the Owner's audit of 19 Dec 2026).
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- the generics must match TanStack's
  interface ColumnMeta<TData extends RowData, TValue> {
    cellClassName?: string;
  }
}

/**
 * A checkbox column for row selection. Spread it first in `columns` and pass
 * `rowSelection` / `onRowSelectionChange` to the table; render a `BulkBar` from the selection.
 */
export function selectionColumn<TData>(): ColumnDef<TData> {
  return {
    id: "select",
    header: ({ table }) => (
      <Checkbox
        checked={
          table.getIsAllPageRowsSelected() || (table.getIsSomePageRowsSelected() && "indeterminate")
        }
        onCheckedChange={(value) => table.toggleAllPageRowsSelected(value === true)}
        aria-label="Select all rows on this page"
      />
    ),
    cell: ({ row }) => (
      <Checkbox
        checked={row.getIsSelected()}
        onCheckedChange={(value) => row.toggleSelected(value === true)}
        aria-label="Select row"
      />
    ),
    enableSorting: false,
    size: 32,
  };
}

/**
 * How a row looks as a **card on a phone** (ARCHITECTURE §14.1: "Tables become cards below
 * 768px … horizontal scrolling inside a table is not acceptable").
 *
 * A card carries only what identifies the row and the one thing you need at a glance; every
 * other column — email, dates, secondary fields — lives in the detail sheet, where the actions
 * are too. Desktop and mobile are allowed to be different screens built from the same data.
 */
export type MobileCard<TData> = {
  /** The line that identifies the row: a name, a title. */
  title: (row: TData) => ReactNode;
  /** Before the title: a person's photo (People, V5b-D). Fixed size, so nothing moves. */
  leading?: (row: TData) => ReactNode;
  /** One quieter line beneath it: a job title, a client, a date. */
  subtitle?: (row: TData) => ReactNode;
  /** The glance: a `StatusDot`, or the one number that matters. */
  trailing?: (row: TData) => ReactNode;
  /** The rest of the row. Without it the card is not tappable and has no sheet. */
  detail?: (row: TData) => ReactNode;
  /** Heading for the sheet; defaults to `title`. */
  detailTitle?: (row: TData) => ReactNode;
  /** Actions inside the sheet, stacked full width. */
  actions?: (row: TData) => ReactNode;
  /**
   * A drill-down for the row (task 2.9): when it returns a path, tapping the card opens that
   * screen (`DrillLink`, it slides) and the sheet moves behind a trailing ⋯ button. `null` keeps
   * the card opening the sheet, as without it.
   */
  href?: (row: TData) => string | null;
  /** Accessible name of the ⋯ button, e.g. "More for Ravi". Required with `href`. */
  moreLabel?: (row: TData) => string;
};

export type DataTableProps<TData> = {
  columns: ColumnDef<TData>[];
  data: TData[];
  /** Stable id per row, needed for selection to survive sorting and paging. */
  getRowId?: (row: TData) => string;
  isLoading?: boolean;
  /** Shown when `data` is empty and not loading. Defaults to a plain "Nothing here yet". */
  emptyState?: ReactNode;
  /** Page size; `0` disables paging. */
  pageSize?: number;
  rowSelection?: RowSelectionState;
  onRowSelectionChange?: OnChangeFn<RowSelectionState>;
  onRowClick?: (row: Row<TData>) => void;
  /** Accessible summary of the table, e.g. "Pending approvals". */
  caption: string;
  /** The card shape used below `md`. Without it the table still scrolls sideways on a phone. */
  mobile?: MobileCard<TData>;
  /**
   * Cards shown before "Show more"; mobile shows fewer rows with a clearer next step (§14.1). `Infinity`:
   * all of them.
   */
  mobilePageSize?: number;
  /**
   * Columns that only sort: another column's heading offers their order in words (People's "Name · Status ·
   * Joined", owner 23 Dec 2026), and no cell of theirs is drawn. The same array across renders.
   */
  sortOnly?: readonly string[];
  /**
   * A search box over the rows (3.4), a view control (ARCHITECTURE §14.2 d). Its text stays in
   * this component's state, never in the URL (§18.2: request logs keep query strings).
   */
  search?: DataTableSearch<TData>;
  /** Filters as selects (3.4), view controls like the search; each keeps `?<id>=` in the URL. */
  filters?: readonly DataTableFilter<TData>[];
  /** What to say when the search and filters leave nothing, e.g. "No clients match". */
  noMatchTitle?: string;
  /**
   * A line under the rows that reads the current view and may change a filter, e.g. the Clients
   * list's "+2 other clients with open work (1 Draft, 1 Paused)" that shows every state (v4.7.2).
   * Shown under the rows and under the no-match state alike.
   */
  below?: (view: DataTableView, setFilter: (id: string, value: string) => void) => ReactNode;
  className?: string;
};

const NO_FILTERS: readonly DataTableFilter<never>[] = [];
const NO_COLUMNS: readonly string[] = [];

/**
 * Sortable, paged table on TanStack Table v8 with optional row selection. Server-side
 * paging is the pattern for large lists (ARCHITECTURE: indexed and paginated lists); this
 * component pages what it's given, which is right for inbox-sized lists.
 */
export function DataTable<TData>({
  columns,
  data,
  getRowId,
  isLoading = false,
  emptyState,
  pageSize = 25,
  rowSelection,
  onRowSelectionChange,
  onRowClick,
  caption,
  mobile,
  mobilePageSize = 10,
  sortOnly = NO_COLUMNS,
  search,
  filters = NO_FILTERS as readonly DataTableFilter<TData>[],
  noMatchTitle = "Nothing matches",
  below,
  className,
}: DataTableProps<TData>) {
  const params = useSearchParams();
  const hasView = search !== undefined || filters.length > 0;
  const [view, setView] = useState<DataTableView>(() => viewFromParams(params, filters));
  const rowsInView = useMemo(
    () => (hasView ? applyView(data, view, search, filters) : data),
    [data, view, search, filters, hasView],
  );

  // The view the URL should end on: a write deferred by an overlay backing out uses the latest.
  const latestView = useRef<DataTableView>(view);

  function changeView(next: DataTableView) {
    const filtersChanged = filters.some(
      (filter) => next.filters[filter.id] !== latestView.current.filters[filter.id],
    );
    setView(next);
    latestView.current = next;
    // Typing a search writes nothing: only a filter's id belongs in the URL (§18.2).
    if (!filtersChanged && !carriesOldSearch(window.location.search)) return;
    // A replace, never a push (§14.2 d), held while the router is fetching (`view-address.ts`);
    // Next keeps `useSearchParams` in step with it. A filter
    // is chosen inside its open select, whose layer owns the current history entry: that entry
    // is backed out first, so the page's own entry is the one that keeps the view.
    // A call made while a back is in flight is dropped, and the write already queued reads
    // `latestView`, so the URL still ends on the newest view.
    closeOverlaysThen(() => {
      const query = paramsForView(window.location.search, latestView.current, filters);
      replaceViewAddress(`${window.location.pathname}${query}`);
    });
  }

  const [sorting, setSorting] = useState<SortingState>([]);
  const columnVisibility = useMemo(
    () => Object.fromEntries(sortOnly.map((id) => [id, false])),
    [sortOnly],
  );
  const [internalSelection, setInternalSelection] = useState<RowSelectionState>({});
  const selection = rowSelection ?? internalSelection;
  const setSelection = onRowSelectionChange ?? setInternalSelection;

  // TanStack Table returns functions the React Compiler can't memoize; skipping this component is expected.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: rowsInView,
    columns,
    state: { sorting, rowSelection: selection, columnVisibility },
    onSortingChange: setSorting,
    onRowSelectionChange: setSelection,
    enableRowSelection:
      Boolean(rowSelection || onRowSelectionChange) || columns.some((c) => c.id === "select"),
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    ...(pageSize > 0
      ? {
          getPaginationRowModel: getPaginationRowModel(),
          initialState: { pagination: { pageSize } },
        }
      : {}),
    ...(getRowId ? { getRowId } : {}),
  });

  const rows = table.getRowModel().rows;
  const pageCount = table.getPageCount();
  const showPager = pageSize > 0 && pageCount > 1;

  if (!isLoading && data.length === 0) {
    return (
      <div className={className}>
        {emptyState ?? <EmptyState title="Nothing here yet" size="compact" />}
      </div>
    );
  }

  const toolbar = hasView ? (
    <ViewToolbar search={search} filters={filters} view={view} onChange={changeView} />
  ) : null;
  const footer = below
    ? below(view, (id, value) =>
        changeView({
          ...latestView.current,
          filters: { ...latestView.current.filters, [id]: value },
        }),
      )
    : null;

  if (hasView && rowsInView.length === 0) {
    return (
      <div className={cn("flex flex-col gap-3", className)}>
        {toolbar}
        <EmptyState
          size="compact"
          title={noMatchTitle}
          description="Try another search or filter."
          action={
            isNarrowed(view, filters) ? (
              <Button
                variant="secondary"
                data-slot="clear-view"
                onClick={() =>
                  changeView({
                    query: "",
                    filters: Object.fromEntries(
                      filters.map((filter) => [
                        filter.id,
                        filter.options[0]?.value ?? filter.defaultValue,
                      ]),
                    ),
                  })
                }
              >
                Show everything
              </Button>
            ) : undefined
          }
        />
        {footer}
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {toolbar}
      {mobile ? (
        <MobileCards
          rows={rows}
          card={mobile}
          isLoading={isLoading}
          pageSize={mobilePageSize}
          caption={caption}
        />
      ) : null}
      <div
        data-slot="data-table"
        className={cn(
          // L2: the page scrolls, not a box inside it. From `lg` the header row sticks under the
          // laptop's top bar (`overflow-clip` clips the corners without making a scroll box, which
          // would trap the sticky header); a tablet keeps side-scrolling for a table too wide for it.
          "border-border bg-card shadow-raised rounded-lg border md:overflow-x-auto lg:overflow-clip",
          // A phone gets the cards above instead; the table is never side-scrolled (§14.1).
          mobile && "hidden md:block",
        )}
      >
        <Table containerClassName="lg:overflow-visible">
          <caption className="sr-only">{caption}</caption>
          <TableHeader
            data-slot="data-table-header"
            className="bg-card hairline-b z-10 lg:sticky lg:top-(--app-top-bar-h)"
          >
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  const canSort = header.column.getCanSort();
                  const sorted = header.column.getIsSorted();
                  return (
                    <TableHead
                      key={header.id}
                      style={header.getSize() !== 150 ? { width: header.getSize() } : undefined}
                      aria-sort={
                        sorted === "asc"
                          ? "ascending"
                          : sorted === "desc"
                            ? "descending"
                            : undefined
                      }
                    >
                      {header.isPlaceholder ? null : canSort ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className="pressable-row hover:text-foreground focus-visible:ring-ring -mx-1 inline-flex items-center gap-1 rounded px-1 outline-none focus-visible:ring-2"
                        >
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          {sorted === "asc" ? (
                            <ArrowUpIcon className="size-3.5" aria-hidden />
                          ) : sorted === "desc" ? (
                            <ArrowDownIcon className="size-3.5" aria-hidden />
                          ) : null}
                        </button>
                      ) : (
                        flexRender(header.column.columnDef.header, header.getContext())
                      )}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {isLoading
              ? Array.from({ length: Math.min(pageSize || 5, 5) }, (_, i) => (
                  <TableRow key={`skeleton-${i}`} aria-hidden>
                    {columns.map((_, j) => (
                      <TableCell key={j}>
                        <Skeleton className="h-4 w-3/4" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              : rows.map((row) => (
                  <TableRow
                    key={row.id}
                    data-state={row.getIsSelected() ? "selected" : undefined}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={cn(onRowClick && "cursor-pointer")}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell
                        key={cell.id}
                        className={cell.column.columnDef.meta?.cellClassName}
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
          </TableBody>
        </Table>
      </div>
      {showPager ? (
        <div
          className={cn(
            "text-muted-foreground flex items-center justify-between gap-2 text-sm",
            // The cards have their own "Show more"; page arrows are a desktop control.
            mobile && "hidden md:flex",
          )}
        >
          <span className="tabular-nums">
            Page {table.getState().pagination.pageIndex + 1} of {pageCount}
          </span>
          <div className="flex items-center gap-1">
            <Button
              variant="secondary"
              size="icon-sm"
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
              aria-label="Previous page"
            >
              <ChevronLeftIcon aria-hidden />
            </Button>
            <Button
              variant="secondary"
              size="icon-sm"
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
              aria-label="Next page"
            >
              <ChevronRightIcon aria-hidden />
            </Button>
          </div>
        </div>
      ) : null}
      {footer}
    </div>
  );
}

/** The label of a filter's chosen option ("" for a value it does not offer). */
function optionLabel<TData>(filter: DataTableFilter<TData>, value: string): string {
  return filter.options.find((option) => option.value === value)?.label ?? "";
}

/**
 * The search box and the filters (3.4). On a phone the search takes the width and the filters
 * share the row beneath it; from `md` up they sit on one row. Every control is 44px tall on a
 * phone with a 16px font (§14.1).
 */
function ViewToolbar<TData>({
  search,
  filters,
  view,
  onChange,
}: {
  search: DataTableSearch<TData> | undefined;
  filters: readonly DataTableFilter<TData>[];
  view: DataTableView;
  onChange: (next: DataTableView) => void;
}) {
  return (
    <div
      data-slot="data-toolbar"
      className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center"
    >
      {search ? (
        <div className="relative md:w-72" data-slot="data-search">
          <SearchIcon
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
            aria-hidden
          />
          <Input
            type="search"
            inputMode="search"
            enterKeyHint="search"
            aria-label={search.label}
            placeholder={search.placeholder ?? search.label}
            value={view.query}
            onChange={(event) => onChange({ ...view, query: event.target.value })}
            onKeyDown={(event) => {
              // Enter applies (the rows already follow the text: the key only stays here), Escape
              // clears; an empty box lets Escape through (ARCHITECTURE §14.3 rule 6).
              const intent = keyIntent(event, {
                field: "search",
                finePointer: finePointer(),
                value: view.query,
              });
              if (intent === "apply" || intent === "clear") event.preventDefault();
              if (intent === "clear") onChange({ ...view, query: "" });
            }}
            className="h-11 pl-8 md:h-8"
          />
        </div>
      ) : null}
      {filters.length > 0 ? (
        <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap">
          {filters.map((filter) => (
            <Select
              key={filter.id}
              value={view.filters[filter.id] ?? filter.defaultValue}
              onValueChange={(value) =>
                onChange({ ...view, filters: { ...view.filters, [filter.id]: value } })
              }
            >
              <SelectTrigger
                aria-label={filter.label}
                data-filter={filter.id}
                className="h-11 w-full md:h-8 md:w-auto md:min-w-36"
              >
                {/* The label is written on the server too (Radix fills an empty value only once
                    it hydrates), so a filter never widens, and the bar never re-wraps, after the
                    page arrives (4C review M1: the loading screen traces the bar as it lands). */}
                <SelectValue>
                  {optionLabel(filter, view.filters[filter.id] ?? filter.defaultValue)}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {filter.options.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * The phone rendering of a table: a list of cards, and a bottom sheet for the row you tap.
 *
 * Ten cards with a clear next step rather than fifty dense rows — density follows the device
 * (ARCHITECTURE §14.1). The table and the cards are swapped by CSS rather than by a media-query
 * hook, so the server and the first client render agree and nothing flashes on load; the hidden
 * one is `display: none`, so it is out of the accessibility tree too.
 */
function MobileCards<TData>({
  rows,
  card,
  isLoading,
  pageSize,
  caption,
}: {
  rows: Row<TData>[];
  card: MobileCard<TData>;
  isLoading: boolean;
  pageSize: number;
  caption: string;
}) {
  const [shown, setShown] = useState(pageSize);
  const [openId, setOpenId] = useState<string | null>(null);

  const open = rows.find((row) => row.id === openId) ?? null;
  const visible = rows.slice(0, shown);
  const remaining = rows.length - visible.length;

  if (isLoading) {
    // The same component the route's loading.tsx uses, so the streamed fallback and the
    // in-place loading state are the same drawing (ARCHITECTURE §14.1).
    return (
      <LoadingState
        shape="cards"
        count={Math.min(pageSize, 4)}
        label={caption}
        className="md:hidden"
      />
    );
  }

  return (
    <div className="flex flex-col gap-3 md:hidden">
      <ul
        data-slot="data-cards"
        aria-label={caption}
        className="border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border"
      >
        {visible.map((row) => {
          const href = card.href?.(row.original) ?? null;
          // The truncation rule (DESIGN §Decisions): an ellipsis only on a card that opens
          // (the opened view shows the full text); a card that opens nothing wraps in full.
          const cut = href !== null || card.detail ? "truncate" : "break-words";
          const body = (
            <>
              {card.leading ? (
                <span className="flex shrink-0" data-slot="data-card-leading">
                  {card.leading(row.original)}
                </span>
              ) : null}
              <span className={cn("flex flex-col gap-0.5 text-left", CARD_ROW_TITLE)}>
                <span className={cn("text-sm font-medium", cut)}>{card.title(row.original)}</span>
                {card.subtitle ? (
                  <span className={cn("text-muted-foreground text-xs", cut)}>
                    {card.subtitle(row.original)}
                  </span>
                ) : null}
              </span>
              {/* `max-w-full`: a long status word ("Admin approved · needs you") wraps on its
                  own line at large system text instead of reaching past the edge (§14.2 i). */}
              {card.trailing ? (
                <span className={cn(CARD_ROW_TRAILING, "max-w-full")}>
                  {card.trailing(row.original)}
                </span>
              ) : null}
            </>
          );

          if (href !== null) {
            // The one row anatomy (FINAL 5, `ListRow`): chips, then ⋯, then ›. The link is
            // stretched over the card (its ::after), so a tap anywhere but ⋯ opens it, › too.
            return (
              <li key={row.id} data-slot="data-card" className="relative flex items-stretch">
                <DrillLink
                  href={href}
                  data-slot="data-card-link"
                  className={cn(
                    "active:bg-muted/60 focus-visible:ring-ring flex min-w-0 flex-1 flex-wrap items-center gap-3 text-left outline-none after:absolute after:inset-0 after:content-[''] focus-visible:ring-2 focus-visible:ring-inset",
                    CARD_ROW_MIN_H,
                    CARD_ROW_PADDING,
                    "pr-1",
                  )}
                >
                  {body}
                </DrillLink>
                {card.detail ? (
                  <button
                    type="button"
                    onClick={() => setOpenId(row.id)}
                    aria-label={card.moreLabel?.(row.original) ?? "More"}
                    data-slot="data-card-more"
                    className="pressable focus-visible:ring-ring text-muted-foreground relative z-10 flex w-11 shrink-0 items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-inset"
                  >
                    <ICONS.more className="size-5" aria-hidden />
                  </button>
                ) : null}
                <span className="flex shrink-0 items-center pr-4" aria-hidden>
                  <ChevronRightIcon className="text-muted-foreground size-4" />
                </span>
              </li>
            );
          }

          return (
            <li key={row.id} data-slot="data-card">
              {card.detail ? (
                <button
                  type="button"
                  onClick={() => setOpenId(row.id)}
                  className={cn(
                    "pressable-row",
                    "focus-visible:ring-ring flex w-full flex-wrap items-center gap-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset",
                    CARD_ROW_MIN_H,
                    CARD_ROW_PADDING,
                  )}
                >
                  {body}
                  <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
                </button>
              ) : (
                <div
                  className={cn(
                    "flex w-full flex-wrap items-center gap-3",
                    CARD_ROW_MIN_H,
                    CARD_ROW_PADDING,
                  )}
                >
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {remaining > 0 ? (
        <Button
          variant="secondary"
          onClick={() => setShown((current) => current + pageSize)}
          data-slot="data-cards-more"
        >
          Show {Math.min(remaining, pageSize)} more
        </Button>
      ) : null}

      <Sheet open={open !== null} onOpenChange={(next) => (next ? null : setOpenId(null))}>
        <SheetContent
          side="bottom"
          data-slot="detail-sheet"
          className="rounded-t-sheet max-h-[85dvh] gap-4 overflow-y-auto pb-[calc(1.5rem+var(--app-safe-bottom))]"
        >
          <div
            aria-hidden
            className="bg-border pointer-events-none absolute top-2 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full"
          />
          {open ? (
            <>
              <SheetHeader className="pt-3 pr-12 pb-0">
                <SheetTitle>{(card.detailTitle ?? card.title)(open.original)}</SheetTitle>
                <SheetDescription className="sr-only">Details and actions</SheetDescription>
              </SheetHeader>
              {card.detail ? (
                <div data-slot="detail-sheet-body" className="px-4 text-sm">
                  {card.detail(open.original)}
                </div>
              ) : null}
              {/*
                `card.actions` is a function, so testing it says nothing about whether this row
                has any: an Admin sees every card but may act on none (PERMISSIONS §2), and that
                rendered an empty bordered block.
              */}
              {card.actions?.(open.original) ? (
                // pressable: none (not a control: it only hears the sheet's own buttons to close it)
                <div
                  data-slot="detail-sheet-actions"
                  // Any action closes the sheet: the ones that go on to open a dialog would
                  // otherwise leave it stacked behind, and the rest are finished by then.
                  onClick={() => setOpenId(null)}
                  className="border-border flex flex-col gap-2 border-t px-4 pt-4 *:w-full *:justify-start"
                >
                  {card.actions(open.original)}
                </div>
              ) : null}
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
