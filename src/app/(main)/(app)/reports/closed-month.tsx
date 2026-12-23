import { DrillLink } from "@/core/ui/composites/drill-link";
import { PAGER_LINE_CLASS } from "@/core/ui/composites/pager-middle";
import { closeHref, type SavedReport, savedReportLine } from "@/modules/revenue";

/** A part of a closed month's saved report, already here; without one, the live read of it. */
export function savedOr<T>(saved: T | undefined, live: () => Promise<T>): Promise<T> {
  return saved === undefined ? live() : Promise.resolve(saved);
}

/**
 * "Closed 2 Dec · saved figures" (owner 22 Dec 2026, "a closed month stays as you closed it"):
 * what Month, Tasks by person and Client work say with a closed month's name. It opens Month
 * close, whose Back returns to the page it was tapped on. `month` is any date of the month.
 */
export function ClosedMonthLink({ month, saved }: { month: string; saved: SavedReport }) {
  return (
    <DrillLink
      href={closeHref(month)}
      data-slot="closed-month-link"
      data-saved={saved.report === null ? undefined : ""}
      className={PAGER_LINE_CLASS}
    >
      {savedReportLine(saved)}
    </DrillLink>
  );
}
