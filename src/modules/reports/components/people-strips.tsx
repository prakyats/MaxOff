import { ChevronRightIcon } from "lucide-react";

import { cn } from "@/core/lib/utils";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { type DayStatus, type PersonDays, stripWords } from "../domain/people-days";

/**
 * The People report's day strips (v3.6 "Reports at a glance" part 2, the owner-approved sample):
 * one row per person in name order, nothing ranked. Each IST day of the period is a cell: green in,
 * amber late start, red absent, grey leave, a lighter green half day, outlined amber waiting for
 * you, faint for a day off, and empty for a day with nothing or still ahead. The row's end says
 * what needs a word and the tasks; the row opens the person. A server component; counts only.
 */
const CELL: Record<DayStatus, string> = {
  in: "bg-success",
  late: "bg-attention",
  half: "bg-success/50",
  leave: "bg-neutral/40",
  absent: "bg-danger",
  waiting: "bg-card outline-attention outline-2 -outline-offset-2",
  off: "bg-muted/40",
  none: "bg-neutral-soft",
  ahead: "border-border border border-dashed",
};

export const STRIP_KEY: [DayStatus, string][] = [
  ["in", "In"],
  ["late", "Late start"],
  ["absent", "Absent"],
  ["leave", "Leave"],
  ["waiting", "Waiting for you"],
];

const ROW =
  "grid min-h-11 grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)_minmax(0,15rem)] items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm max-sm:grid-cols-[minmax(0,1fr)_auto]";

export function PeopleStrips({
  strips,
  names,
  tasks,
}: {
  strips: readonly PersonDays[];
  names: ReadonlyMap<string, string>;
  tasks: ReadonlyMap<string, { completed: number; onTime: number }>;
}) {
  const rows = strips
    .map((strip) => ({ ...strip, name: names.get(strip.memberId) ?? "Someone" }))
    .sort((a, b) => a.name.localeCompare(b.name, "en-IN"));
  return (
    <div className="flex min-w-0 flex-col gap-2" data-slot="people-strips">
      <ul className="border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border">
        {rows.map((row) => {
          const words = stripWords(row.days, tasks.get(row.memberId) ?? null);
          return (
            <li key={row.memberId} data-slot="people-strip-row">
              <DrillLink
                href={`/people/${row.memberId}`}
                className={cn(
                  ROW,
                  "active:bg-muted/60 focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset",
                )}
              >
                <span className="truncate font-medium">{row.name}</span>
                <span
                  role="img"
                  aria-label={`${row.name}: ${words}`}
                  data-slot="people-strip"
                  className="grid min-w-0 gap-0.5 max-sm:order-last max-sm:col-span-2"
                  style={{ gridTemplateColumns: `repeat(${row.days.length}, minmax(0, 1fr))` }}
                >
                  {row.days.map((day) => (
                    <span
                      key={day.date}
                      data-status={day.status}
                      className={cn("h-4 rounded-sm", CELL[day.status])}
                    />
                  ))}
                </span>
                <span className="text-muted-foreground flex items-center justify-end gap-2 text-right text-xs">
                  <span data-slot="people-strip-words">{words}</span>
                  <ChevronRightIcon aria-hidden className="size-4 shrink-0" />
                </span>
              </DrillLink>
            </li>
          );
        })}
      </ul>
      <ul
        className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs"
        data-slot="people-strip-key"
      >
        {STRIP_KEY.map(([status, label]) => (
          <li key={status} className="flex items-center gap-1.5">
            <span aria-hidden className={cn("size-2.5 rounded-sm", CELL[status])} />
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The strips while they read: `rows` rows in the rows' own boxes, then the key's line. */
export function PeopleStripsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div aria-hidden className="flex min-w-0 flex-col gap-2" data-slot="people-strips-loading">
      <div className="border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border">
        {/* Each row in its own box, as the list item's: the divider sits outside the row's 44 px. */}
        {Array.from({ length: rows }, (_, row) => (
          <div key={row}>
            <div className={ROW}>
              <span className="flex h-5 items-center">
                <Skeleton className="h-3.5 w-20" />
              </span>
              <Skeleton className="h-4 w-full rounded-sm max-sm:order-last max-sm:col-span-2" />
              <span className="flex h-4 items-center justify-end gap-2">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="size-4 rounded-sm" />
              </span>
            </div>
          </div>
        ))}
      </div>
      <div className="flex h-4 items-center gap-4">
        <Skeleton className="h-3 w-12" />
        <Skeleton className="h-3 w-16" />
        <Skeleton className="h-3 w-14" />
      </div>
    </div>
  );
}
