import { CalendarClockIcon, ChevronRightIcon } from "lucide-react";

import { cn } from "@/core/lib/utils";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import {
  closeHref,
  type MonthReminder,
  monthReminderAction,
  monthReminderLine,
} from "@/modules/revenue";

/**
 * The line's one box, whatever it says (and its skeleton): the footer of the Revenue row's list
 * item, a fixed height so nothing below moves when it streams in (advisor 3 Dec 2026). Each of its
 * two lines keeps to one line; the whole sentence is the link's accessible name.
 */
const LINE_BOX = "border-border flex h-16 items-center gap-3 border-t px-4 text-sm";
const LINE_LINK =
  "active:bg-muted/60 focus-visible:ring-ring font-medium outline-none focus-visible:ring-2 focus-visible:ring-inset";
const LINE_TEXT = "flex min-w-0 flex-1 flex-col gap-0.5";

/** The Revenue page: where the quiet line leads (no read of its own). */
const REVENUE_HREF = "/reports/revenue";

/**
 * The Owner's month close line on Reports (v3.5 U6; decision 19, v3.5 Q9; WORKFLOWS §7.3). Since
 * the v3.4 merge it is the footer of the Revenue row's list item, the place the locked landing
 * (v3.7) gives it in the Money card, and it is **always drawn** (advisor 3 Dec 2026):
 * - **due:** "September isn't closed yet" or "September and 1 more month aren't closed yet", with
 *   "Close September" under it, opening the close screen of the oldest month;
 * - **quiet:** "No month waiting to close", opening Revenue (v3.7 may enrich these words in the
 *   same box).
 * The month only, never an amount.
 */
export function MonthCloseLine({
  reminder,
  today,
}: {
  reminder: MonthReminder | null;
  today: string;
}) {
  if (!reminder) {
    return (
      <DrillLink
        href={REVENUE_HREF}
        data-slot="report-month-close"
        data-state="quiet"
        className={cn(LINE_BOX, LINE_LINK)}
      >
        <CalendarClockIcon aria-hidden className="text-muted-foreground size-4 shrink-0" />
        <span className={LINE_TEXT}>
          <span className="truncate" data-slot="report-month-close-text">
            No month waiting to close
          </span>
          <span className="text-muted-foreground truncate text-xs font-normal">Open Revenue</span>
        </span>
        <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
      </DrillLink>
    );
  }
  const line = monthReminderLine(reminder, today);
  const action = monthReminderAction(reminder, today);
  return (
    <DrillLink
      href={closeHref(reminder.month)}
      data-slot="report-month-close"
      data-state="due"
      data-month={reminder.month.slice(0, 7)}
      aria-label={`${line}. ${action}`}
      className={cn(LINE_BOX, LINE_LINK)}
    >
      <CalendarClockIcon aria-hidden className="text-attention size-4 shrink-0" />
      <span className={LINE_TEXT}>
        <span className="truncate" data-slot="report-month-close-text" title={line}>
          {line}
        </span>
        <span className="text-muted-foreground truncate text-xs font-normal">{action}</span>
      </span>
      <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
    </DrillLink>
  );
}

/**
 * The line's box while it loads: the same height, icon, two lines and chevron. `slot` tells the
 * page's own wait for the line (the default) from the route's loading screen's copy.
 */
export function MonthCloseLineSkeleton({ slot = "report-month-close-pending" }: { slot?: string }) {
  return (
    <div aria-hidden data-slot={slot} className={LINE_BOX}>
      <Skeleton className="size-4 shrink-0 rounded-sm" />
      <span className={LINE_TEXT}>
        <span className="flex h-5 items-center">
          <Skeleton className="h-3.5 w-40" />
        </span>
        <span className="flex h-4 items-center">
          <Skeleton className="h-3 w-24" />
        </span>
      </span>
      <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
    </div>
  );
}
