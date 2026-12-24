"use client";

import type { ReactNode } from "react";

import {
  type DataTableFilter,
  type DataTableSearch,
  type DataTableView,
  isNarrowed,
} from "./data-table-view";
import type { ToolbarShape } from "./list-toolbar-shape";
import { ListToolbar, NoMatch } from "./list-view";
import { useListView } from "./use-list-view";

/**
 * A searchable, filtered list drawn by its caller as plain rows (the calm Clients, owner 23 Dec
 * 2026): the same view controls, words and URL as `DataTable`, without the table. `children` draws
 * the rows the view shows, in the caller's order.
 */
export function FilteredRows<T>({
  data,
  search,
  filters,
  noMatchTitle,
  emptyState,
  below,
  shape = "list",
  end,
  children,
}: {
  data: readonly T[];
  search: DataTableSearch<T>;
  filters: readonly DataTableFilter<T>[];
  noMatchTitle: string;
  /** Shown when there is nothing at all to filter. */
  emptyState: ReactNode;
  /** Under the rows and under the no-match words alike (`DataTable`'s `below`). */
  below?: (view: DataTableView, setFilter: (id: string, value: string) => void) => ReactNode;
  shape?: ToolbarShape;
  /** At the bar's end on a laptop: the list's orders (`OrderWords`). */
  end?: ReactNode;
  children: (rows: readonly T[]) => ReactNode;
}) {
  const { view, rows, change, setFilter, showEverything } = useListView({ data, search, filters });
  if (data.length === 0) return <>{emptyState}</>;
  return (
    <div className="flex flex-col gap-4" data-slot="filtered-rows">
      <ListToolbar
        search={search}
        filters={filters}
        view={view}
        onChange={change}
        shape={shape}
        end={end}
      />
      {rows.length > 0 ? (
        children(rows)
      ) : (
        <NoMatch
          title={noMatchTitle}
          onShowEverything={isNarrowed(view, filters) ? showEverything : null}
        />
      )}
      {below ? below(view, setFilter) : null}
    </div>
  );
}
