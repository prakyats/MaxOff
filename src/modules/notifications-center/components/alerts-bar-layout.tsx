import { cn } from "@/core/lib/utils";
import { Skeleton } from "@/core/ui/primitives/skeleton";

/**
 * The boxes of Alerts' row of controls (`AlertsBar`) and its loading outline: the same filter with nothing
 * chosen yet and a bar for the number. A file of its own with no "use client", so the loading screen draws
 * it without the bar's code.
 */
export const ALERTS_BAR = "mb-5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2";
export const FILTER = "bg-muted inline-flex gap-1 rounded-lg p-1";

export function alertsCell(on: boolean): string {
  return cn(
    "focus-visible:ring-ring flex min-h-11 items-center justify-center rounded-segment px-4 text-center text-sm font-medium outline-none select-none focus-visible:ring-2 md:min-h-9",
    on
      ? "bg-segment text-foreground shadow-sm"
      : "text-muted-foreground hover:text-foreground active:bg-background/60",
  );
}

export function AlertsBarSkeleton() {
  return (
    <div aria-hidden data-slot="loading-alerts-bar" className={ALERTS_BAR}>
      <span data-slot="alerts-filter" className={FILTER}>
        <span className={alertsCell(false)}>All</span>
        <span className={alertsCell(false)}>
          Unread <Skeleton className="ml-1.5 h-3.5 w-2" />
        </span>
      </span>
    </div>
  );
}
