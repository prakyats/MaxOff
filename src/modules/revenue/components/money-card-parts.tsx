import { formatRupees, formatRupeesShort } from "@/core/lib/rupees";
import { GlanceBar } from "@/core/ui/composites/glance";
import { LANDING_CELLS, LandingCell } from "@/core/ui/composites/landing-card";
import { Button } from "@/core/ui/primitives/button";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { moneyGlance } from "../domain/revenue";
import { MASKED_AMOUNT, type MonthTotals } from "../domain/today";

import { MONEY_FILLS, MONEY_NAMES } from "./revenue-layout";

/**
 * The Money card's body on the Owner's Reports landing (v3.7, owner-approved 3 Dec 2026): the
 * Today line's masked figures moved into the card. "₹ ••• of ₹ •••" with Show; the tap reads the
 * month once (`GET /api/revenue/month-totals`, `finance.view`) and the same boxes then hold
 * Achieved of Potential, the money bar and two cells, On hold and Not priced. Masked, loading,
 * failed and shown all draw the same boxes, so the card never moves. No figure is ever passed while
 * masked. Shared by the server stand-in and the loaded part (`money-card-reveal.tsx`).
 */

const HERO = "flex min-h-11 items-center justify-between gap-3";

function Toggle({
  shown,
  disabled,
  onPress,
  label,
}: {
  shown: boolean;
  disabled?: boolean;
  onPress?: (() => void) | undefined;
  label?: string;
}) {
  return (
    <Button
      type="button"
      variant="secondary"
      className="h-11 shrink-0 md:h-8"
      aria-expanded={shown}
      aria-label={shown ? "Hide the revenue figures" : "Show the revenue figures"}
      data-slot="money-toggle"
      disabled={disabled}
      onClick={onPress}
    >
      {label ?? (shown ? "Hide" : "Show")}
    </Button>
  );
}

/** The figures: masked (`totals` null) or shown, with Show or Hide. */
export function MoneyFigures({
  month,
  totals,
  shown,
  onPress,
}: {
  /** "December". */
  month: string;
  totals: MonthTotals | null;
  shown: boolean;
  onPress?: (() => void) | undefined;
}) {
  const visible = shown && totals !== null;
  const glance = visible ? moneyGlance(totals) : null;
  return (
    <div className="flex flex-col gap-3" data-slot={visible ? "money-shown" : "money-masked"}>
      <div className="flex flex-col gap-1.5">
        <div className={HERO}>
          <p className="min-w-0 text-sm" data-slot="money-hero">
            <strong className="text-2xl leading-8 font-semibold tabular-nums">
              {visible ? formatRupeesShort(totals.achieved) : MASKED_AMOUNT}
            </strong>{" "}
            <span className="tabular-nums">
              of {visible ? formatRupeesShort(totals.potential) : MASKED_AMOUNT}
            </span>
          </p>
          <Toggle shown={visible} onPress={onPress} />
        </div>
        {glance && glance.parts.length > 0 ? (
          <GlanceBar
            slot="money-bar"
            className="h-1.5"
            label={glance.parts
              .map((part) => `${MONEY_NAMES[part.part]} ${Math.round(part.share)}%`)
              .join(", ")}
            parts={glance.parts.map((part) => ({ ...part, fill: MONEY_FILLS[part.part] }))}
          />
        ) : (
          <div aria-hidden className="bg-neutral-soft h-1.5 w-full rounded-full" />
        )}
        <p className="text-muted-foreground text-sm">Achieved of potential, {month}</p>
      </div>
      <div className={LANDING_CELLS}>
        <LandingCell
          slot="money-on-hold"
          figure={visible ? formatRupees(totals.onHold) : MASKED_AMOUNT}
          label="On hold"
          second="Waiting on held projects"
        />
        <LandingCell
          slot="money-not-priced"
          figure={visible ? totals.notPriced : "•"}
          label="Not priced"
          second={
            visible && totals.noAmount > 0
              ? `${totals.noAmount} with no amount set`
              : "Deliverables without a price"
          }
          tone={visible && totals.notPriced > 0 ? "warn" : undefined}
        />
      </div>
    </div>
  );
}

/** While the figures are on their way: the same boxes, a bar in the hero's place, Show waiting. */
export function MoneyLoading({ month }: { month: string }) {
  return (
    <div className="flex flex-col gap-3" data-slot="money-loading">
      <div className="flex flex-col gap-1.5">
        <div className={HERO}>
          <span
            className="flex h-8 min-w-0 flex-1 items-center"
            role="status"
            aria-label="Loading revenue"
          >
            <Skeleton className="h-5 w-40 max-w-full" />
          </span>
          <Toggle shown={false} disabled />
        </div>
        <Skeleton aria-hidden className="h-1.5 w-full rounded-full" />
        <p className="text-muted-foreground text-sm">Achieved of potential, {month}</p>
      </div>
      <MaskedCells />
    </div>
  );
}

/** The read failed: said in the hero's place, no amount; Try again asks once more. */
export function MoneyFailed({ month, onRetry }: { month: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col gap-3" data-slot="money-failed">
      <div className="flex flex-col gap-1.5">
        <div className={HERO}>
          <p role="status" className="text-muted-foreground min-w-0 text-sm leading-8">
            Revenue couldn&apos;t load
          </p>
          <Toggle shown={false} onPress={onRetry} label="Try again" />
        </div>
        <div aria-hidden className="bg-neutral-soft h-1.5 w-full rounded-full" />
        <p className="text-muted-foreground text-sm">Achieved of potential, {month}</p>
      </div>
      <MaskedCells />
    </div>
  );
}

function MaskedCells() {
  return (
    <div className={LANDING_CELLS}>
      <LandingCell
        slot="money-on-hold"
        figure={MASKED_AMOUNT}
        label="On hold"
        second="Waiting on held projects"
      />
      <LandingCell
        slot="money-not-priced"
        figure="•"
        label="Not priced"
        second="Deliverables without a price"
      />
    </div>
  );
}

/** The card's body on a loading screen: the masked boxes exactly (no figure), nothing to tap. */
export function MoneyFiguresSkeleton({ month }: { month: string }) {
  return (
    <div inert>
      <MoneyFigures month={month} totals={null} shown={false} />
    </div>
  );
}
