import { cn } from "@/core/lib/utils";
import { CompactLine } from "@/core/ui/composites/compact-line";
import { APPROVAL_ROW_MIN_H, ROW_BUTTON } from "@/core/ui/composites/row-metrics";
import { Button } from "@/core/ui/primitives/button";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { type MonthTotals, revenueAmounts, todayRevenueNote } from "../domain/today";

export type ClientRevenueState =
  | { kind: "masked" }
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "shown"; totals: MonthTotals };

/**
 * One client's money, one line (v4.16, the calm Clients; the Owner only): "Revenue", its two amounts
 * masked until Show, and Show or Hide. Shared by the server's row, the stand-in drawn until the tap's
 * code is in, and the loaded part, so each replaces the other in place (ARCHITECTURE §14.1). Once
 * shown, what needs a look follows quietly, only above zero ("2 not priced"), as on Today's line. A
 * read that fails says so in the amounts' place, with no amount; Show asks again.
 */
export function ClientRevenueRow({
  state,
  onPress,
}: {
  state: ClientRevenueState;
  /** None on the server's stand-in: its wrapper hears the tap (`ClientRevenueShow`). */
  onPress?: (() => void) | undefined;
}) {
  const shown = state.kind === "shown";
  const note = shown ? todayRevenueNote(state.totals) : null;
  return (
    <div
      data-slot="client-revenue-row"
      className={cn("flex items-center gap-3 px-4 py-2", APPROVAL_ROW_MIN_H)}
    >
      <CompactLine
        title="Revenue"
        detail={
          state.kind === "loading" ? (
            <span
              role="status"
              aria-label="Loading revenue"
              data-slot="client-revenue-loading"
              className="flex h-5 items-center"
            >
              <Skeleton className="h-3.5 w-32 max-w-full" />
            </span>
          ) : state.kind === "failed" ? (
            <span role="status" data-slot="client-revenue-failed">
              Couldn&apos;t load
            </span>
          ) : (
            <span
              data-slot={shown ? "client-revenue-figures" : "client-revenue-masked"}
              className="tabular-nums"
            >
              {revenueAmounts(shown ? state.totals : null)}
              {note ? <span data-slot="client-revenue-note"> · {note}</span> : null}
            </span>
          )
        }
      />
      <Button
        type="button"
        size="sm"
        className={ROW_BUTTON}
        aria-expanded={shown}
        aria-label={shown ? "Hide the revenue figures" : "Show the revenue figures"}
        data-slot="client-revenue-toggle"
        disabled={state.kind === "loading"}
        onClick={onPress}
      >
        {shown ? "Hide" : "Show"}
      </Button>
    </div>
  );
}
