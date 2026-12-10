import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

import { addISTDays, type ISODate } from "@/core/time";
import { ViewLink } from "@/core/ui/composites/view-link";
import { Button } from "@/core/ui/primitives/button";

/**
 * The day's note under its date (the live note or "Saved …"): two lines' room on a phone, where a
 * long live note wraps beside the arrows, one line from `sm`; never more than two lines.
 */
export const EOD_NOTE_CLASS = "text-muted-foreground line-clamp-2 min-h-10 text-sm sm:min-h-5";

/**
 * The day's ‹ › at the top right, bordered square buttons (locked drawing "End of day · a day",
 * `.btn.sq`; owner 8 Dec 2026): the
 * neighbouring day replaces this one (`ViewLink`: paging never adds history, §14.2). No day after
 * today; 44 px at every width.
 */
export function EodDayArrows({ date, today }: { date: ISODate; today: ISODate }) {
  const previous = `/reports/end-of-day/${addISTDays(date, -1)}`;
  const next = date < today ? `/reports/end-of-day/${addISTDays(date, 1)}` : null;
  return (
    <div data-slot="eod-day-arrows" className="flex shrink-0 items-center gap-2">
      <Button variant="secondary" size="icon" className="size-11" asChild>
        <ViewLink href={previous} aria-label="Previous day" icon>
          <ChevronLeftIcon aria-hidden />
        </ViewLink>
      </Button>
      {next ? (
        <Button variant="secondary" size="icon" className="size-11" asChild>
          <ViewLink href={next} aria-label="Next day" icon>
            <ChevronRightIcon aria-hidden />
          </ViewLink>
        </Button>
      ) : (
        <Button
          variant="secondary"
          size="icon"
          disabled
          aria-label="Next day"
          className="size-11 disabled:opacity-30"
        >
          <ChevronRightIcon aria-hidden />
        </Button>
      )}
    </div>
  );
}
