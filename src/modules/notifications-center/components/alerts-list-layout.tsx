import { CARD_ROW_TITLE, CARD_ROW_TRAILING } from "@/core/ui/composites/row-metrics";
import { LineBar } from "@/core/ui/composites/plain-list";
import { cn } from "@/core/lib/utils";
import { Skeleton } from "@/core/ui/primitives/skeleton";

/**
 * The boxes both Alerts lists stand in, and their loading outlines, in a file of its own with no
 * "use client": the loading screen draws them without the lists' code. The Crew's alert keeps its whole
 * text (`NotificationList`); the Owner's and an Admin's is one line (`AlertLines`, owner 23 Dec 2026).
 */

/** A day's name: one fixed line above its card. */
export const DAY_HEADING =
  "text-muted-foreground mb-2 h-5 text-xs leading-5 font-semibold tracking-wide uppercase";
/** The space between two days. */
export const DAY = "not-first:mt-5";
export const ALERT_LIST =
  "border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border";
/** The unread dot's slot: always its width, so read and unread rows line up (V5b-D). */
export const DOT_SLOT = "flex w-[7px] shrink-0 items-center";

/** The Crew's alert: the title and its time, then its text under them. */
export const WHOLE_ALERT = "flex min-h-16 w-full min-w-0 items-start gap-3 px-4 py-3 text-left";
/** The Owner's and an Admin's: 48 px on a laptop, 56 px on a phone, as every calm row. */
export const LINE =
  "flex min-h-14 w-full min-w-0 items-center gap-3 px-4 py-2 text-left md:min-h-(--row-h)";
/** Its words: the title, then its detail beside it on a laptop where both fit, else under it, as on a phone. */
export const LINE_WORDS =
  "flex min-w-0 flex-1 flex-col md:flex-row md:flex-wrap md:items-baseline md:gap-x-4";

/** The first day's name and its rows while the alerts load, traced from the list this role has. */
export function AlertsSkeleton({ calm, rows = 5 }: { calm: boolean; rows?: number }) {
  return (
    <div
      data-slot="loading-notifications"
      role="status"
      aria-busy="true"
      aria-label="Loading your alerts"
    >
      <div aria-hidden className={DAY_HEADING}>
        <LineBar width="w-12" />
      </div>
      <ul aria-hidden className={ALERT_LIST}>
        {Array.from({ length: rows }, (_, index) =>
          calm ? (
            <li key={index} className={LINE}>
              <span className={DOT_SLOT} />
              <Skeleton className="soft:size-8.5 size-7 shrink-0 rounded-full" />
              <span className={LINE_WORDS}>
                <LineBar width="w-48" />
                <span className="flex h-4 min-w-0 items-center md:h-5">
                  <Skeleton className="h-3 w-24 max-w-full" />
                </span>
              </span>
              <LineBar width="w-12" className="shrink-0" />
            </li>
          ) : (
            <li key={index} className={WHOLE_ALERT}>
              <span className={cn(DOT_SLOT, "h-7")} />
              <Skeleton className="soft:size-8.5 mt-0.5 size-7 shrink-0 rounded-full" />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-1">
                  <LineBar width="w-48" className={cn("h-(--name-line)", CARD_ROW_TITLE)} />
                  <LineBar width="w-14" className={CARD_ROW_TRAILING} />
                </span>
                <span className="flex h-4 min-w-0 items-center">
                  <Skeleton className="h-3 w-60 max-w-full" />
                </span>
              </span>
            </li>
          ),
        )}
      </ul>
      <span className="sr-only">Loading your alerts</span>
    </div>
  );
}
