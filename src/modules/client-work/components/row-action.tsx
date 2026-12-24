"use client";

import { Button } from "@/core/ui/primitives/button";

import { type ItemView, rowAction } from "../domain/views";

/**
 * N5: "Next: ‹stage›" (outlined, ticks it with Undo) until every stage is ticked, then Mark
 * done, neutral, or green on a project's first ready row (`green`, as since 21 Oct 2026); a deliverable without stages has Mark done only. Nothing for one the viewer may not
 * tick.
 */
export function RowAction({
  view,
  waiting,
  ticking,
  onTick,
  onMarkDone,
  green = false,
}: {
  view: ItemView;
  waiting: boolean;
  ticking: string | null;
  onTick: (stage: ItemView["stages"][number]) => void;
  onMarkDone: () => void;
  /** The layer's one solid commit (ADR-0015): a project's first row whose every stage is ticked. */
  green?: boolean;
}) {
  const next = rowAction(view);
  if (next === "done") {
    return (
      <Button
        variant={green ? "approve" : "secondary"}
        size="sm"
        className="ml-auto shrink-0"
        disabled={waiting}
        data-slot="today-item-done"
        onClick={onMarkDone}
      >
        Mark done
      </Button>
    );
  }
  if (!next) return null;
  return (
    <Button
      variant="secondary"
      size="sm"
      className="ml-auto max-w-[min(14rem,100%)] shrink-0"
      disabled={waiting || ticking !== null}
      aria-busy={ticking === next.id || undefined}
      data-slot="today-item-next"
      aria-label={`Tick ${next.name}`}
      title={`Tick ${next.name}`}
      onClick={() => onTick(next)}
    >
      <span className="text-muted-foreground shrink-0">Next:</span>
      <span className="min-w-0 truncate">{next.name}</span>
    </Button>
  );
}
