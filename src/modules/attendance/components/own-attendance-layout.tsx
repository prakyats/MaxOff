import { LineBar, PlainRowsSkeleton } from "@/core/ui/composites/plain-list";

/**
 * A day's line (`DayRows`) and its loading outline, in a file of their own with no "use client":
 * the loading screen draws them without the list's code. The day, its times, then what was not ordinary: a
 * column of its own on a laptop, and under the times on a phone when it does not fit beside them.
 */
export const DAY_CELL = "text-name w-13 shrink-0 tabular-nums md:w-20";
export const DAY_REST =
  "flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-0.5 md:flex-nowrap";
export const DAY_TIMES =
  "text-muted-foreground min-w-0 text-(length:--fact-size) leading-(--fact-line) tabular-nums md:w-44 md:shrink-0";
export const DAY_WORDS =
  "contents md:flex md:min-w-0 md:flex-1 md:flex-wrap md:items-center md:gap-x-4 md:gap-y-0.5";

/** What a line holds, over the first one on a laptop, as a table says it. */
export function DayNames() {
  return (
    <li
      data-slot="plain-names"
      className="text-muted-foreground hidden items-center gap-3 px-4 py-1.5 text-xs md:flex"
    >
      <span className="w-20 shrink-0">Date</span>
      <span className="flex min-w-0 flex-1 gap-x-4">
        <span className="w-44 shrink-0">Start · end</span>
        <span>Attendance · notes</span>
      </span>
      <span className="sr-only">Opens the day</span>
    </li>
  );
}

export function OwnAttendanceDaysSkeleton({
  label = "Loading your attendance",
}: {
  label?: string;
}) {
  return (
    <>
      <PlainRowsSkeleton rows={8} low head={<DayNames />}>
        <span className={DAY_CELL}>
          <LineBar width="w-11" />
        </span>
        <span className={DAY_REST}>
          <LineBar width="w-32" className={DAY_TIMES} />
        </span>
      </PlainRowsSkeleton>
      <span className="sr-only">{label}</span>
    </>
  );
}
