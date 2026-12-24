"use client";

import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "@/core/lib/utils";

import { groupStrips, stageGroupLook } from "../domain/deliverable";
import type { ItemStageView, ItemView } from "../domain/views";

const LINE =
  "focus-visible:ring-ring flex min-h-11 w-full items-center gap-3 px-3.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset";

/**
 * **A deliverable's stages, opened where the work is** (the calm Clients, owner 23 Dec 2026): a finished
 * group is one ✓ line ("Pre-production 6/6"), one still to come its name and count, and the group in
 * work shows its next stage, highlighted, and what follows. A tap on a group's line shows all of it, or
 * folds it back. A tick is one tap, for whoever may (`canTick`).
 *
 * **Nothing moves under the thumb:** what was ticked since this panel opened stays where it is, checked,
 * so a wrong tick is undone on the spot; it folds away the next time the panel opens. Mount it afresh
 * for each deliverable and each opening (its `key`).
 */
export function StageGroups({
  item,
  canTick,
  ticking,
  onTick,
}: {
  item: ItemView;
  canTick: boolean;
  /** The stage whose tick is on its way: every box waits. */
  ticking: string | null;
  onTick: (stage: ItemStageView) => void;
}) {
  // What was already ticked when the panel opened: the group in work starts after it.
  const [before] = useState<ReadonlySet<string>>(
    () => new Set(item.stages.filter((stage) => stage.done).map((stage) => stage.id)),
  );
  // A group the viewer opened, or folded, by hand.
  const [chosen, setChosen] = useState<Readonly<Record<string, boolean>>>({});
  const groups = item.groups.filter((group) => group.stages.length > 0);
  const strips = groupStrips(item);
  if (groups.length === 0) return null;
  return (
    <ul
      aria-label="Stages"
      data-slot="item-stages"
      data-held={item.onHold || undefined}
      className="border-border divide-border divide-y overflow-hidden rounded-lg border"
    >
      {groups.map((group, index) => {
        const strip = strips[index]!;
        const look = stageGroupLook(group.stages, item.nextStageId, before, chosen[strip.key]);
        const whole = strip.done === strip.total;
        return (
          <li key={strip.key} data-slot="item-stage-group" data-look={look.kind}>
            <button
              type="button"
              aria-expanded={look.kind === "all"}
              data-slot="item-stage-group-heading"
              className={cn("pressable-row", LINE)}
              onClick={() =>
                setChosen((current) => ({ ...current, [strip.key]: look.kind !== "all" }))
              }
            >
              {whole ? <CheckIcon className="text-success size-4 shrink-0" aria-hidden /> : null}
              <span
                className={cn(
                  "min-w-0 flex-1 break-words",
                  look.working ? "font-medium" : "text-muted-foreground",
                )}
              >
                {strip.label}
              </span>
              <span className="text-muted-foreground text-xs tabular-nums">
                {strip.done}/{strip.total}
                <span className="sr-only"> stages done</span>
              </span>
              <ChevronDownIcon
                className={cn(
                  "text-faint size-4 shrink-0 transition-transform motion-reduce:transition-none",
                  look.kind === "all" && "rotate-180",
                )}
                aria-hidden
              />
            </button>
            {look.shown.length > 0 ? (
              <ul
                aria-label={strip.label}
                className={cn(
                  "border-border divide-border divide-y border-t",
                  // Held: the stages read disabled, as a held task's do (the design pass).
                  item.onHold && "text-muted-foreground",
                )}
              >
                {look.shown.map((id) => {
                  const stage = group.stages.find((one) => one.id === id)!;
                  const next = stage.id === item.nextStageId;
                  return (
                    <li key={stage.id}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={stage.done}
                        disabled={!canTick || ticking !== null}
                        aria-busy={ticking === stage.id || undefined}
                        title={
                          canTick ? `${stage.done ? "Untick" : "Tick"} ${stage.name}` : undefined
                        }
                        data-slot="item-stage-tick"
                        data-next={next ? "" : undefined}
                        onClick={() => onTick(stage)}
                        className={cn(
                          "pressable-row",
                          LINE,
                          "hover:bg-muted/50",
                          next && "bg-muted font-medium",
                          // Held: dimmed once, by the list's muted colour, not faded again.
                          !item.onHold && "disabled:opacity-70",
                        )}
                      >
                        {/* Ticked is neutral (the checkbox's own look), never red (unit U). */}
                        <span
                          data-slot="item-stage-box"
                          className={cn(
                            "flex size-5 shrink-0 items-center justify-center rounded border",
                            stage.done
                              ? "border-strong bg-strong text-strong-foreground"
                              : "border-control-border",
                          )}
                        >
                          {stage.done ? <CheckIcon className="size-3.5" aria-hidden /> : null}
                        </span>
                        <span className="min-w-0 flex-1 break-words">{stage.name}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
