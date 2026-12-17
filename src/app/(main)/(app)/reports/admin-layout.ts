import { formatIST, istDayStart, type ISODate } from "@/core/time";
import { type Period, periodLabel } from "@/modules/reports";

/**
 * The Admin's Reports' layout and words (v3.14, locked page 13), shared by the page and its
 * loading screen so nothing moves when the page arrives: one column on a phone, two from `lg`
 * (the clients card and where its deliverables sit; the task tiles and who is loaded).
 */
export const ADMIN_GRID_CLASS =
  "grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]";
export const ADMIN_COLUMN_CLASS = "grid min-w-0 gap-4";

/** "December" for a month, "this week" / "Week of 28 Sep", "1 Oct – 15 Oct" (the card's title). */
export function adminPeriodName(period: Period, today: ISODate): string {
  if (period.kind === "month") return formatIST(istDayStart(period.from), "MMMM");
  const label = periodLabel(period, today);
  return period.kind === "week" && label === "This week" ? "this week" : label;
}

/** "vs the same point in November", "vs the same point last week", "vs the days before". */
export function tasksVersusWords(period: Period, before: Period, today: ISODate): string {
  const running = today >= period.from && today < period.to;
  if (period.kind === "month") {
    const month = formatIST(istDayStart(before.from), "MMMM");
    return running ? `vs the same point in ${month}` : `vs ${month}`;
  }
  if (period.kind === "week") return running ? "vs the same point last week" : "vs the week before";
  return "vs the days before";
}
