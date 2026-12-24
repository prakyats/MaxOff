"use client";

import { SearchIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { keyIntent } from "@/core/ui/keyboard/keys";
import { finePointer } from "@/core/ui/keyboard/pointer";
import { Button } from "@/core/ui/primitives/button";
import { Input } from "@/core/ui/primitives/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/core/ui/primitives/select";

import type { DataTableFilter, DataTableSearch, DataTableView } from "./data-table-view";
import { EmptyState } from "./empty-state";
import { TOOLBAR_CONTROL, TOOLBAR_SHAPE, type ToolbarShape } from "./list-toolbar-shape";

/** The label of a filter's chosen option ("" for a value it does not offer). */
function optionLabel<T>(filter: DataTableFilter<T>, value: string): string {
  return filter.options.find((option) => option.value === value)?.label ?? "";
}

/**
 * The search box and the filters (3.4). On a phone the search takes the width and the filters
 * share the row beneath it (`shape`, `list-toolbar-shape.ts`); from `md` up they sit on one row.
 * Every control is 44px tall on a phone with a 16px font (§14.1). `ListToolbarSkeleton` traces it.
 */
export function ListToolbar<T>({
  search,
  filters,
  view,
  onChange,
  shape = "table",
  end = null,
}: {
  search: DataTableSearch<T> | undefined;
  filters: readonly DataTableFilter<T>[];
  view: DataTableView;
  onChange: (next: DataTableView) => void;
  shape?: ToolbarShape;
  /** At the bar's end on a laptop: the list's orders (`OrderWords`). */
  end?: ReactNode;
}) {
  const classes = TOOLBAR_SHAPE[shape];
  return (
    <div data-slot="data-toolbar" className={classes.bar}>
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
            className={cn(TOOLBAR_CONTROL, "pl-8")}
          />
        </div>
      ) : null}
      {filters.length > 0 ? (
        <div className={classes.filters(filters.length)}>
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
                className={cn(TOOLBAR_CONTROL, "w-full md:w-auto md:min-w-36")}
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
      {end}
    </div>
  );
}

/** What a list says when its search and filters leave nothing, with the way back to everything. */
export function NoMatch({
  title,
  onShowEverything,
}: {
  title: string;
  /** Null when the view is not narrowed (nothing to widen). */
  onShowEverything: (() => void) | null;
}) {
  return (
    <EmptyState
      size="compact"
      title={title}
      description="Try another search or filter."
      action={
        onShowEverything ? (
          <Button variant="secondary" data-slot="clear-view" onClick={onShowEverything}>
            Show everything
          </Button>
        ) : undefined
      }
    />
  );
}
