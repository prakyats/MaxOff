import { ghostText } from "@/core/lib/ghost-text";
import { cn } from "@/core/lib/utils";

import { REVENUE_BAR, REVENUE_HB_BAR } from "./revenue-layout";

/** Words drawn unseen in a skeleton: the same text, so they take the same room at any size. */
const GHOST =
  "bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse";

/**
 * The cells of the locked design's bar row (`.hb`, v3.12), in `REVENUE_HB`'s order: the name (and
 * one small note), "₹x of ₹y", the bar with an optional mark at potential. Shared by the page and
 * its skeleton (`ghost`: the same words unseen, the bar a plain track), so the skeleton has the
 * page's own boxes and nothing moves when the data arrives (ARCHITECTURE §14.1). Server-safe.
 */
export function RevenueHbCells({
  name,
  note,
  achieved,
  potential,
  fill = 0,
  mark,
  label = "",
  slots = {},
  ghost = false,
}: {
  name: string;
  note?: string | undefined;
  /** "₹10,000". */
  achieved: string;
  /** "₹30,000" (the cell says "of ₹30,000"). */
  potential: string;
  /** The achieved share of the bar (0–100). */
  fill?: number;
  /** Where potential sits on the bar (0–100), or none. */
  mark?: number | undefined;
  label?: string;
  slots?: { figure?: string; achieved?: string; bar?: string; note?: string };
  ghost?: boolean;
}) {
  const word = (text: string) => (ghost ? <span className={GHOST}>{ghostText(text)}</span> : text);
  return (
    <>
      <span className="min-w-0">
        <span className="block break-words">{word(name)}</span>
        {note ? (
          <span
            className="text-muted-foreground block text-xs break-words tabular-nums"
            data-slot={ghost ? undefined : slots.note}
          >
            {word(note)}
          </span>
        ) : null}
      </span>
      <span
        className="text-right whitespace-nowrap tabular-nums"
        data-slot={ghost ? undefined : slots.figure}
      >
        <span className="font-medium" data-slot={ghost ? undefined : slots.achieved}>
          {word(achieved)}
        </span>{" "}
        <span className="text-muted-foreground text-xs">{word(`of ${potential}`)}</span>
      </span>
      {ghost ? (
        <span aria-hidden className={cn(REVENUE_BAR, REVENUE_HB_BAR, "bg-muted")} />
      ) : (
        <span
          role="img"
          aria-label={label}
          data-slot={slots.bar}
          className={cn(REVENUE_BAR, REVENUE_HB_BAR)}
        >
          <span
            className="bg-success absolute inset-y-0 left-0 rounded-full"
            style={{ width: `${fill}%` }}
          />
          {mark !== undefined && mark > 0 ? (
            <span
              aria-hidden
              className="bg-foreground absolute -inset-y-0.5 w-0.5 rounded-full"
              style={{ left: `calc(${mark}% - 1px)` }}
            />
          ) : null}
        </span>
      )}
    </>
  );
}
