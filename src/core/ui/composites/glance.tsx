import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";

/**
 * Reports at a glance (owner 1–2 Dec 2026, `docs/design/reports-at-a-glance-sample.html`): one
 * visual language for the progress of a whole, shared by every module that draws one (the
 * deliverables in `modules/reports`, money in `modules/revenue`). A ring with a short label inside,
 * and a bar of parts that adds up to the whole. Server-safe (no hooks); the tones are the caller's,
 * so the colour rule (DESIGN.md: red only for overdue or lost, never decorative) stays with the
 * meaning.
 */

/**
 * The ring's size (owner 2 Dec 2026): 88 px on a phone so it shares one band with what sits beside
 * it, 112 px from `sm` up. Shared with the skeletons that trace it.
 */
export const RING_SIZE = "size-[5.5rem] sm:size-28";

/** The ring's circle in its 100-unit box: the label keeps at least 8 px clear of the stroke. */
const RING_R = 44;
const RING_STROKE = 8;

/**
 * A ring filled to `value` (0–100), green, with `children` as its label: the big figure over a
 * small "of N" line (owner 2 Dec 2026: the label never touches the stroke at any width or text
 * size). `label` is what assistive tech reads.
 */
export function GlanceRing({
  value,
  label,
  slot,
  className,
  children,
}: {
  value: number;
  label: string;
  slot: string;
  className?: string | undefined;
  children: ReactNode;
}) {
  const filled = Math.min(100, Math.max(0, value));
  return (
    <div
      role="img"
      aria-label={label}
      data-slot={slot}
      className={cn("relative shrink-0", RING_SIZE, className)}
    >
      <svg viewBox="0 0 100 100" aria-hidden className="size-full -rotate-90">
        <circle
          cx="50"
          cy="50"
          r={RING_R}
          fill="none"
          strokeWidth={RING_STROKE}
          className="stroke-neutral-soft"
        />
        <circle
          cx="50"
          cy="50"
          r={RING_R}
          fill="none"
          strokeWidth={RING_STROKE}
          pathLength={100}
          strokeDasharray={`${filled} ${100 - filled}`}
          strokeLinecap={filled > 0 && filled < 100 ? "round" : "butt"}
          className="stroke-success"
          data-slot={`${slot}-stroke`}
        />
      </svg>
      <span className="absolute inset-0 grid place-content-center text-center">
        <span
          aria-hidden
          data-slot={`${slot}-label`}
          className="flex flex-col items-center gap-0.5 leading-none"
        >
          {children}
        </span>
      </span>
    </div>
  );
}

/** One part of a glance bar: its share of the whole (0–100) and its fill class. */
export type GlancePart = { part: string; share: number; fill: string };

/**
 * The parts in order, with a hair of space between them; each is drawn only above zero. They add
 * up to the whole (the caller's shares).
 */
export function GlanceBar({
  parts,
  label,
  className,
  slot,
}: {
  parts: readonly GlancePart[];
  label?: string | undefined;
  className?: string | undefined;
  slot: string;
}) {
  return (
    <div
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-slot={slot}
      className={cn("bg-neutral-soft flex w-full gap-px overflow-hidden rounded-full", className)}
    >
      {parts.map((part) =>
        part.share > 0 ? (
          <span
            key={part.part}
            data-part={part.part}
            className={cn("h-full", part.fill)}
            style={{ width: `${part.share}%` }}
          />
        ) : null,
      )}
    </div>
  );
}
