"use client";

import { useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";

import { replaceViewAddress } from "@/core/ui/navigation/view-address";
import { closeOverlaysThen } from "@/core/ui/overlay/overlay-history";

import {
  applyView,
  carriesOldSearch,
  type DataTableFilter,
  type DataTableSearch,
  type DataTableView,
  paramsForView,
  viewFromParams,
} from "./data-table-view";

/**
 * A list's search and filters as **view controls** (3.4, ARCHITECTURE §14.2 d), apart from any
 * table: `DataTable` uses them, and so do the lists drawn as plain rows (`FilteredRows`; the calm
 * Clients, owner 23 Dec 2026), which never load the table's code. A filter keeps `?<id>=` in the URL
 * by a replace; the search text stays in state (`data-table-view.ts`).
 */
export function useListView<T>({
  data,
  search,
  filters,
}: {
  data: readonly T[];
  search: DataTableSearch<T> | undefined;
  filters: readonly DataTableFilter<T>[];
}): {
  view: DataTableView;
  rows: T[];
  change: (next: DataTableView) => void;
  setFilter: (id: string, value: string) => void;
  /** Every filter at its widest and no search. */
  showEverything: () => void;
} {
  const params = useSearchParams();
  const [view, setView] = useState<DataTableView>(() => viewFromParams(params, filters));
  const rows = useMemo(
    () => (search || filters.length > 0 ? applyView(data, view, search, filters) : [...data]),
    [data, view, search, filters],
  );

  // The view the URL should end on: a write deferred by an overlay backing out uses the latest.
  const latestView = useRef<DataTableView>(view);

  function change(next: DataTableView) {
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

  return {
    view,
    rows,
    change,
    setFilter: (id, value) =>
      change({
        ...latestView.current,
        filters: { ...latestView.current.filters, [id]: value },
      }),
    showEverything: () =>
      change({
        query: "",
        filters: Object.fromEntries(
          filters.map((filter) => [filter.id, filter.options[0]?.value ?? filter.defaultValue]),
        ),
      }),
  };
}
