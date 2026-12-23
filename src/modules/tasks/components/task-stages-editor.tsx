"use client";

import { XIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { useOnline } from "@/core/ui/connection/online";
import { AfterPage } from "@/core/ui/lazy/after-page";
import { menuStandInPress } from "@/core/ui/lazy/menu-stand-in";
import { Button } from "@/core/ui/primitives/button";
import { DragHandle, ReorderItem, ReorderList } from "@/core/ui/reorder/reorder";
import { moveItem } from "@/core/ui/reorder/reorder-math";
import { type Reorder, useReorder } from "@/core/ui/reorder/use-reorder";

import { StageMoveTrigger } from "./task-stage-move-trigger";
import { STAGE_LIST, STAGE_ROW, type StageRow } from "./task-stages";

/**
 * The stages' list while it is edited (`TaskStages`, "Edit stages"): what each row is otherwise, and at its end
 * Move up / Move down, ✕ on one that isn't ticked, and the drag handle (6b.18). It loads after the page
 * (ARCHITECTURE §19), and only for whoever may edit: most people who open a task never do.
 */
export function StagesEditor({
  stages,
  label,
  pending,
  onOrder,
  onRemove,
}: {
  stages: readonly StageRow[];
  /** A row's own part: the tick and the name. */
  label: (stage: StageRow) => ReactNode;
  /** A tick or a move is on its way. */
  pending: boolean;
  /** Moved behind `afterStageId` (null: to the top); `order`: every stage's id as they stand now. */
  onOrder: (stageId: string, afterStageId: string | null, order: string[]) => void;
  onRemove: (stage: StageRow) => void;
}) {
  const online = useOnline();
  const still = pending || !online;
  const reorder = useReorder({
    count: stages.length,
    labelOf: (index) => stages[index]?.name ?? "the stage",
    onMove: (from, to) => {
      const stage = stages[from];
      if (!stage) return;
      const order = moveItem(stages, from, to).map((one) => one.id);
      onOrder(stage.id, to === 0 ? null : (order[to - 1] ?? null), order);
    },
    disabled: still,
  });
  return (
    <ReorderList reorder={reorder} label="Stages" className={STAGE_LIST}>
      {stages.map((stage, index) => (
        <ReorderItem
          key={stage.id}
          reorder={reorder}
          index={index}
          data-slot="task-stage"
          data-done={stage.done ? "true" : "false"}
          className={STAGE_ROW}
        >
          {label(stage)}
          {stages.length > 1 ? (
            <StageMove name={stage.name} disabled={still} reorder={reorder} index={index} />
          ) : null}
          {stage.done ? null : (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-11 shrink-0"
              aria-label={`Remove stage ${stage.name}`}
              disabled={pending}
              onClick={() => onRemove(stage)}
            >
              <XIcon aria-hidden />
            </Button>
          )}
          <DragHandle reorder={reorder} index={index} />
        </ReorderItem>
      ))}
    </ReorderList>
  );
}

/**
 * A stage's ⋯ menu (Move up, Move down) loads after its row: until it arrives the same button stands in,
 * and a tap opens the menu as soon as its code is there (`menuStandInPress`).
 */
const loadStageMove = () => import("./task-stage-move-menu").then((module) => module.StageMoveMenu);

function StageMove(props: { name: string; disabled: boolean; reorder: Reorder; index: number }) {
  const [wanted, setWanted] = useState(false);
  return (
    <AfterPage
      load={loadStageMove}
      props={{ ...props, defaultOpen: wanted }}
      fallback={
        <StageMoveTrigger
          name={props.name}
          disabled={props.disabled}
          aria-haspopup="menu"
          aria-expanded={false}
          data-state="closed"
          {...menuStandInPress(() => setWanted(true))}
        />
      }
    />
  );
}
