import { cn } from "@/core/lib/utils";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { GhostWords } from "@/core/ui/composites/ghost-words";
import { Button } from "@/core/ui/primitives/button";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { type MonthTotals, todayRevenueLine, todayRevenueNote } from "../domain/today";

/**
 * The Today line's box and its states, shared by the server's row, the stand-in drawn until the
 * tap's code is in, and the loaded part, so each replaces the other in place (ARCHITECTURE §14.1).
 * No figure is passed here before the Owner's tap.
 */
export const TODAY_REVENUE_ROW =
  "flex min-h-14 items-center gap-3 overflow-hidden pr-4 text-sm md:min-h-(--row-h)";
/** The words: the link to Revenue across the free width, a 44 px target at least. */
const WORDS =
  "flex min-h-12 min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 py-2 pl-4";

export type TodayRevenueState =
  | { kind: "masked" }
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "shown"; totals: MonthTotals };

/**
 * One line: the month on the left, its two amounts on the right (masked until Show), then Show or
 * Hide. On a phone, amounts too long for the line go under the month, in the same box. Once shown,
 * what needs a look follows on a line of its own ("On hold ₹12,000 · 2 not priced"), only when
 * there is something. A read that fails says so in the amounts' place, muted, with no amount; Show
 * asks again and the words still open Revenue.
 */
export function TodayRevenueRow({
  today,
  state,
  onPress,
}: {
  /** Today's IST date: the masked line's month (no figure). */
  today: string;
  state: TodayRevenueState;
  /** None on the server's stand-in: its wrapper hears the tap (`TodayRevenueShow`). */
  onPress?: (() => void) | undefined;
}) {
  const shown = state.kind === "shown";
  const line = todayRevenueLine(today, shown ? state.totals : null);
  const note = shown ? todayRevenueNote(state.totals) : null;
  return (
    <>
      <DrillLink
        href="/reports/revenue"
        data-slot="today-revenue-open"
        className={cn(
          "focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset",
          WORDS,
        )}
      >
        <span className="text-name">{line.label}</span>
        {state.kind === "loading" ? (
          <span
            role="status"
            aria-label="Loading revenue"
            data-slot="today-revenue-loading"
            className="flex h-5 items-center"
          >
            <Skeleton className="h-3.5 w-32" />
          </span>
        ) : state.kind === "failed" ? (
          <span role="status" data-slot="today-revenue-failed" className="text-muted-foreground">
            Couldn&apos;t load
          </span>
        ) : (
          <span
            data-slot={shown ? "today-revenue-figures" : "today-revenue-masked"}
            className={cn("tabular-nums", !shown && "text-muted-foreground")}
          >
            {line.amounts}
          </span>
        )}
        {note ? (
          <span data-slot="today-revenue-note" className="text-muted-foreground w-full text-xs">
            {note}
          </span>
        ) : null}
      </DrillLink>
      <Button
        type="button"
        className="h-11 shrink-0 md:h-(--button-h)"
        aria-expanded={shown}
        aria-label={shown ? "Hide the revenue figures" : "Show the revenue figures"}
        data-slot="today-revenue-toggle"
        disabled={state.kind === "loading"}
        onClick={onPress}
      >
        {shown ? "Hide" : "Show"}
      </Button>
    </>
  );
}

/**
 * The line on Today's loading screen: its own words (they hold no figure) and the button's place,
 * with nothing to tap and no client code, so nothing moves when the page arrives.
 */
export function TodayRevenueLineSkeleton({ today }: { today: string }) {
  const line = todayRevenueLine(today, null);
  return (
    <li aria-hidden data-slot="loading-today-revenue" className={TODAY_REVENUE_ROW}>
      <span className={WORDS}>
        <span className="text-name">
          <GhostWords>{line.label}</GhostWords>
        </span>
        <span className="tabular-nums">
          <GhostWords>{line.amounts}</GhostWords>
        </span>
      </span>
      <Skeleton className="h-11 w-15 shrink-0 rounded-lg md:h-(--button-h)" />
    </li>
  );
}
