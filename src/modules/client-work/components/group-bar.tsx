import { cn } from "@/core/lib/utils";

import { groupStrips, itemProgress, type RowItem } from "../domain/deliverable";

/**
 * How far a deliverable is, on one line (the calm Clients, owner 23 Dec 2026): **one bar cut where a
 * group ends** (each piece as long as its group has stages), then "4/15" in a column of its own, so the
 * bars of a list line up. Hovering names the groups ("Pre-production 4/6 · Production 0/3"). Nothing for
 * a deliverable without stages. Server-safe.
 */
export function GroupBar({ item, className }: { item: RowItem; className?: string }) {
  const strips = groupStrips(item);
  const { done, total } = itemProgress(item);
  if (total === 0) return null;
  return (
    <span
      data-slot="group-bar"
      data-done={done}
      data-total={total}
      title={strips.map((strip) => `${strip.label} ${strip.done}/${strip.total}`).join(" · ")}
      className={cn("flex shrink-0 items-center gap-2 text-xs tabular-nums", className)}
    >
      <span
        role="img"
        aria-label={`${done} of ${total} stages done`}
        className="flex w-16 gap-1 md:w-28"
      >
        {strips.map((strip) => (
          <span
            key={strip.key}
            data-slot="group-bar-part"
            className="bg-neutral-soft h-1.5 min-w-0 overflow-hidden rounded-full"
            style={{ flex: strip.total }}
          >
            <span
              className="bg-success block h-full rounded-full"
              style={{ width: `${(strip.done / strip.total) * 100}%` }}
            />
          </span>
        ))}
      </span>
      <span aria-hidden className="text-muted-foreground w-9 text-right">
        {done}/{total}
      </span>
    </span>
  );
}
