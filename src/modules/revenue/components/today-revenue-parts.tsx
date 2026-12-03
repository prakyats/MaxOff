import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { DrillLink } from "@/core/ui/composites/drill-link";
import { Button } from "@/core/ui/primitives/button";
import { Skeleton } from "@/core/ui/primitives/skeleton";

/**
 * The Today row's boxes and its states before the figures, shared by the server row, the stand-in
 * drawn until the tap's code is in, and the loaded part, so each replaces the other in place
 * (ARCHITECTURE §14.1). No figure is ever passed here.
 *
 * v3.2.1 (owner-approved sample, 2 Dec): one row, two lines and a button. Line 1, one line on a
 * phone: "December · ₹ ••• of ₹ •••"; line 2, muted: "Revenue achieved". The words are a link to
 * Revenue (the row's tap); "Show" beside them is a real button that reveals the figures in place
 * ("Hide" masks them again).
 */
export const TODAY_REVENUE_CARD =
  "border-border bg-card shadow-raised flex min-h-16 items-center gap-3 overflow-hidden rounded-lg border pr-3 text-sm";
/** The same row inside the Owner's Reports list (v3.4): the list draws the border. */
export const TODAY_REVENUE_ROW = "flex min-h-16 items-center gap-3 overflow-hidden pr-3 text-sm";
/** The row's words: the link to Revenue across the free width, a 44 px target at least. */
const WORDS =
  "pressable-row focus-visible:ring-ring flex min-h-16 min-w-0 flex-1 items-center gap-2 py-2 pl-4 outline-none focus-visible:ring-2 focus-visible:ring-inset";

/** The two lines (or what stands in for line 1) as the link to Revenue. */
function RevenueWords({ line1, sub }: { line1: ReactNode; sub: string }) {
  return (
    <DrillLink href="/reports/revenue" className={WORDS} data-slot="today-revenue-open">
      <span className="flex min-w-0 flex-1 flex-col">
        {line1}
        <span className="text-muted-foreground truncate">{sub}</span>
      </span>
      <ChevronRightIcon aria-hidden className="text-muted-foreground size-4 shrink-0" />
    </DrillLink>
  );
}

/** The row: the words ("December · ₹ ••• of ₹ •••" / "Revenue achieved") and Show or Hide. */
export function TodayRevenueToggle({
  words,
  sub,
  shown,
  onPress,
}: {
  words: string;
  sub: string;
  shown: boolean;
  /** None on the server's stand-in: its wrapper hears the tap (`TodayRevenueShow`). */
  onPress?: () => void;
}) {
  return (
    <>
      <RevenueWords
        line1={
          <span
            data-slot={shown ? "today-revenue-figures" : "today-revenue-masked"}
            className="truncate font-medium tabular-nums"
          >
            {words}
          </span>
        }
        sub={sub}
      />
      <Button
        type="button"
        className="h-11 shrink-0 md:h-8"
        aria-expanded={shown}
        aria-label={shown ? "Hide the revenue figures" : "Show the revenue figures"}
        data-slot="today-revenue-toggle"
        onClick={onPress}
      >
        {shown ? "Hide" : "Show"}
      </Button>
    </>
  );
}

/** While the figures are on their way: a bar in line 1's place, the button waiting. */
export function TodayRevenueLoading() {
  return (
    <>
      <RevenueWords
        line1={
          <span
            className="flex h-5 items-center"
            role="status"
            aria-label="Loading revenue"
            data-slot="today-revenue-loading"
          >
            <Skeleton className="h-3.5 w-3/4" />
          </span>
        }
        sub="Revenue achieved"
      />
      <Button
        type="button"
        className="h-11 shrink-0 md:h-8"
        disabled
        data-slot="today-revenue-toggle"
      >
        Show
      </Button>
    </>
  );
}

/** The read failed: said in line 1's place, muted, no amount; the row still opens Revenue. */
export function TodayRevenueFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <>
      <RevenueWords
        line1={
          <span
            role="status"
            className="text-muted-foreground truncate"
            data-slot="today-revenue-failed"
          >
            Revenue couldn&apos;t load
          </span>
        }
        sub="Revenue achieved"
      />
      <Button
        type="button"
        className="h-11 shrink-0 md:h-8"
        data-slot="today-revenue-toggle"
        onClick={onRetry}
      >
        Show
      </Button>
    </>
  );
}

/**
 * The row on a loading screen (v3.4, the Reports list): line 1's masked words exactly as the row
 * draws them (they hold no figure), "Revenue achieved" and the Show button's place, with nothing
 * to tap and no client code, so nothing moves when the page arrives.
 */
export function TodayRevenueLineSkeleton({
  words,
  variant = "card",
}: {
  words: string;
  variant?: "card" | "row";
}) {
  return (
    <div aria-hidden className={variant === "row" ? TODAY_REVENUE_ROW : TODAY_REVENUE_CARD}>
      <span className="flex min-h-16 min-w-0 flex-1 items-center gap-2 py-2 pl-4">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-medium tabular-nums">{words}</span>
          <span className="text-muted-foreground truncate">Revenue achieved</span>
        </span>
        <ChevronRightIcon aria-hidden className="text-muted-foreground size-4 shrink-0" />
      </span>
      <Skeleton className="h-11 w-16 shrink-0 rounded-md md:h-8" />
    </div>
  );
}
