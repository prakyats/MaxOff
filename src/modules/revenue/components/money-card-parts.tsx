import { formatRupees } from "@/core/lib/rupees";
import { Fact, FactLine, FactLineSkeleton } from "@/core/ui/composites/fact-line";
import { GhostWords } from "@/core/ui/composites/ghost-words";
import { LANDING_CELLS, LandingBar, LandingCell } from "@/core/ui/composites/landing-card";
import { Button } from "@/core/ui/primitives/button";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { MASKED_AMOUNT, type MonthTotals } from "../domain/today";

/**
 * The Money card's body on the Owner's Reports landing (v3.7, owner-approved 3 Dec 2026): the
 * Today line's masked figures moved into the card. "₹ ••• of ₹ •••" with Show; the tap reads the
 * month once (`GET /api/revenue/month-totals`, `finance.view`) and the same boxes then hold
 * Achieved of Potential, the share achieved and two cells, On hold and Not priced. Masked, loading,
 * failed and shown all draw the same boxes, so the card never moves. No figure is ever passed while
 * masked. Shared by the server stand-in and the loaded part (`money-card-reveal.tsx`).
 */

/** The hero row: the figure over its words on the left, Show on the right (44 px on a phone). */
const HERO = "flex items-center gap-3";

/** "Revenue achieved · December": what the hero's figure is. */
function HeroWords({ month }: { month: string }) {
  return <p className="text-muted-foreground text-sm">Revenue achieved · {month}</p>;
}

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
      className="h-11 shrink-0 md:h-(--button-h)"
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

/**
 * The figures (the corrected locked design, 3 Dec 2026): "₹ ••• of ₹ •••" over "Revenue achieved ·
 * December" with Show beside it, a thin bar of the share achieved (green once shown), then the
 * pair On hold · Not priced. Masked (`totals` null) or shown.
 */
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
  const share = visible && totals.potential > 0 ? (totals.achieved / totals.potential) * 100 : 0;
  return (
    <div className="flex flex-col gap-3" data-slot={visible ? "money-shown" : "money-masked"}>
      <div className="flex flex-col gap-1.5">
        <div className={HERO}>
          <div className="min-w-0 flex-1">
            <p className="text-sm" data-slot="money-hero">
              <strong className="text-xl leading-7 font-semibold tabular-nums">
                {visible ? formatRupees(totals.achieved) : MASKED_AMOUNT}
              </strong>{" "}
              <span className="text-muted-foreground tabular-nums">
                of {visible ? formatRupees(totals.potential) : MASKED_AMOUNT}
              </span>
            </p>
            <HeroWords month={month} />
          </div>
          <Toggle shown={visible} onPress={onPress} />
        </div>
        <LandingBar
          slot="money-bar"
          share={share}
          fill="bg-success"
          label={visible ? `${Math.round(share)}% of potential achieved` : undefined}
        />
      </div>
      <MoneyLine
        onHold={visible ? formatRupees(totals.onHold) : MASKED_AMOUNT}
        notPriced={visible ? totals.notPriced : "•"}
      />
      <div className={LANDING_CELLS}>
        <LandingCell
          slot="money-on-hold"
          figure={visible ? formatRupees(totals.onHold) : MASKED_AMOUNT}
          label="On hold"
        />
        <LandingCell
          slot="money-not-priced"
          figure={visible ? totals.notPriced : "•"}
          label="Not priced"
        />
      </div>
    </div>
  );
}

/** While the figures are on their way: the same boxes, a bar in the figure's place, Show waiting. */
export function MoneyLoading({ month }: { month: string }) {
  return (
    <div className="flex flex-col gap-3" data-slot="money-loading">
      <div className="flex flex-col gap-1.5">
        <div className={HERO}>
          <div className="min-w-0 flex-1">
            <span className="flex h-7 items-center" role="status" aria-label="Loading revenue">
              <Skeleton className="h-5 w-40 max-w-full" />
            </span>
            <HeroWords month={month} />
          </div>
          <Toggle shown={false} disabled />
        </div>
        <LandingBar slot="money-bar" share={0} />
      </div>
      <MaskedCells />
    </div>
  );
}

/** The read failed: said in the figure's place, no amount; Try again asks once more. */
export function MoneyFailed({ month, onRetry }: { month: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col gap-3" data-slot="money-failed">
      <div className="flex flex-col gap-1.5">
        <div className={HERO}>
          <div className="min-w-0 flex-1">
            <p role="status" className="text-muted-foreground text-sm leading-7">
              Revenue couldn&apos;t load
            </p>
            <HeroWords month={month} />
          </div>
          <Toggle shown={false} onPress={onRetry} label="Try again" />
        </div>
        <LandingBar slot="money-bar" share={0} />
      </div>
      <MaskedCells />
    </div>
  );
}

/** On hold · Not priced on a phone: the two cells in one quiet line, masked as they are. */
function MoneyLine({ onHold, notPriced }: { onHold: string; notPriced: number | string }) {
  return (
    <FactLine slot="money-line" className="-mt-1.5 gap-x-4 text-xs md:hidden">
      <Fact figure={onHold}> on hold</Fact>
      <Fact figure={notPriced}> not priced</Fact>
    </FactLine>
  );
}

function MaskedCells() {
  return (
    <>
      <MoneyLine onHold={MASKED_AMOUNT} notPriced="•" />
      <div className={LANDING_CELLS}>
        <LandingCell slot="money-on-hold" figure={MASKED_AMOUNT} label="On hold" />
        <LandingCell slot="money-not-priced" figure="•" label="Not priced" />
      </div>
    </>
  );
}

/** The card's body on a loading screen: the masked boxes exactly, a grey bar for every word. */
export function MoneyFiguresSkeleton({ month }: { month: string }) {
  return (
    <div aria-hidden className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <div className={HERO}>
          <div className="min-w-0 flex-1">
            <p className="text-sm">
              <strong className="text-xl leading-7 font-semibold tabular-nums">
                <GhostWords>{MASKED_AMOUNT}</GhostWords>
              </strong>{" "}
              <GhostWords>{`of ${MASKED_AMOUNT}`}</GhostWords>
            </p>
            <p className="text-sm">
              <GhostWords>{`Revenue achieved · ${month}`}</GhostWords>
            </p>
          </div>
          <Skeleton className="h-11 w-15 shrink-0 rounded-lg md:h-(--button-h)" />
        </div>
        <LandingBar slot="loading-bar" share={0} />
      </div>
      <FactLineSkeleton
        words={[`${MASKED_AMOUNT} on hold`, "• not priced"]}
        className="-mt-1.5 gap-x-4 text-xs md:hidden"
      />
      <div className={LANDING_CELLS}>
        <LandingCell
          slot="loading-cell"
          figure={<GhostWords>{MASKED_AMOUNT}</GhostWords>}
          label={<GhostWords>On hold</GhostWords>}
        />
        <LandingCell
          slot="loading-cell"
          figure={<GhostWords>•</GhostWords>}
          label={<GhostWords>Not priced</GhostWords>}
        />
      </div>
    </div>
  );
}
