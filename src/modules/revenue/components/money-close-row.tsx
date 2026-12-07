import { captureException } from "@/core/observability/capture";
import { LandingRow, LandingRowSkeleton } from "@/core/ui/composites/landing-card";

import { closeHref } from "../domain/month-close-view";
import {
  type MonthCloseLine,
  monthClosedLine,
  monthReminderAction,
  monthReminderLine,
} from "../domain/month-reminder";

/**
 * The Money card's month close row (v3.5; WORKFLOWS §7.3; the locked Reports design, page 1: the
 * row v3.7 reserved), streamed from `month_close_line()`, the landing's one read for it:
 * - **due:** "November isn't closed yet" (or "November and 1 more month aren't closed yet"),
 *   opening the oldest due month's close screen;
 * - **quiet:** "November closed 3 Dec · v1", opening that month's close screen, so Month close
 *   always has its way in from the landing; before any close (or when the read fails, captured)
 *   "No month waiting to close", opening Revenue.
 * The month only, never an amount. One line of words, cut short with the whole sentence as the
 * link's name, so the row keeps the card's 48 px row and nothing in the card moves.
 */
export async function MoneyCloseRow({
  read,
  today,
}: {
  read: Promise<MonthCloseLine>;
  /** The IST date (`YYYY-MM-DD`), for the month's name ("December 2026" in another year). */
  today: string;
}) {
  const line = await read.catch((error: unknown) => {
    captureException(error);
    return null;
  });
  if (line?.due) {
    const words = monthReminderLine(line.due, today);
    return (
      <LandingRow
        href={closeHref(line.due.month)}
        slot="report-month-close"
        page="Month close"
        label={`${words}. ${monthReminderAction(line.due, today)}`}
        data={{ "data-state": "due", "data-month": line.due.month.slice(0, 7) }}
      >
        <span className="text-attention block truncate" data-slot="report-month-close-text">
          {words}
        </span>
      </LandingRow>
    );
  }
  const closed = line?.lastClosed ?? null;
  const words = line ? monthClosedLine(line, today) : "No month waiting to close";
  return (
    <LandingRow
      href={closed ? closeHref(closed.month) : "/reports/revenue"}
      slot="report-month-close"
      page={closed ? "Month close" : "Revenue"}
      quiet
      label={words}
      data={{ "data-state": "quiet" }}
    >
      <span className="block truncate" data-slot="report-month-close-text">
        {words}
      </span>
    </LandingRow>
  );
}

/** The row while it reads: the footer row's box (`LandingRowSkeleton`), under its own marker. */
export function MoneyCloseRowSkeleton({ slot }: { slot?: string }) {
  return (
    <div data-slot={slot} className="flex flex-col">
      <LandingRowSkeleton width="w-48" />
    </div>
  );
}
