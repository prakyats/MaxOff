"use client";

import {
  CheckIcon,
  ChevronRightIcon,
  CircleIcon,
  Loader2Icon,
  PencilIcon,
  PlusIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useOptimistic, useRef, useState } from "react";

import { cn } from "@/core/lib/utils";
import { ActionStatus } from "@/core/ui/action/action-status";
import { useAction } from "@/core/ui/action/use-action";
import { ConfirmDialog } from "@/core/ui/composites/confirm-dialog";
import { OFFLINE_BANNER_ID, useOnline } from "@/core/ui/connection/online";
import { Button } from "@/core/ui/primitives/button";
import { Checkbox } from "@/core/ui/primitives/checkbox";
import { AfterPage } from "@/core/ui/lazy/after-page";
import { menuStandInPress } from "@/core/ui/lazy/menu-stand-in";
import { tapPart } from "@/core/ui/lazy/tap-part";
import { moveItem } from "@/core/ui/reorder/reorder-math";
import { DragHandle, ReorderItem, ReorderList } from "@/core/ui/reorder/reorder";
import { type Reorder, useReorder } from "@/core/ui/reorder/use-reorder";
import { toastResult } from "@/core/ui/toast";

import { moveTaskStage, removeTaskStage, tickStage } from "../actions/tasks";
import type { ActingFor } from "../domain/task";

import { StageMoveTrigger } from "./task-stage-move-trigger";

/** Loaded on the first tap of Add stage, not with the page (4B review S12). */
const AddStageDialog = tapPart(() =>
  import("./task-stage-dialog").then((module) => module.AddStageDialog),
);

/** A stage as the page shows it: the tick's line is written on the server (IST, the pair). */
export type StageRow = { id: string; name: string; done: boolean; doneLine: string | null };

/** What shows before the saved stages arrive: a tick or untick, or a move (6b.18). */
type StageChange =
  { kind: "tick"; id: string; done: boolean } | { kind: "move"; from: number; to: number };

/**
 * A task's checklist (4.4; PRODUCT §4.6): an assignee ticks (a freelancer's coordinator ticks for
 * them, "Ticked by Ravi for Asha", ADR-0013) while the task is with its assignees; from Done on it
 * is locked (WORKFLOWS §3.1). The creator, the approving Admin and the Owner add stages and remove
 * an unticked one. Every tap goes through the stages guard (4A). A tick commits at the tap
 * (ARCHITECTURE §14.1): one request at a time, disabled offline like every commit, and a slow or
 * lost connection said under the list with Retry (the same tick again).
 *
 * Drag to reorder (6b.18, owner 2026-10-15): only whoever may edit the task (`canManage`: the
 * Owner, its creator, its approving Admin) moves its stages, on an existing task too, with the
 * 44 px handle at the row's end (a long press on a phone) or Move up / Move down in the row's ⋯
 * menu; Crew never see a handle or the menu, whether an assignee or the primary owner. The new
 * order shows at once and holds until the saved one arrives; ticks stay as they are, and the move
 * is in the history (`task_stage_move`). Adding and removing stay with the editors too.
 *
 * **Drawn for whoever reads it** (`look`; the final task page, owner 22 Dec 2026): whoever works on
 * the task ticks the list; an Admin who runs it reads a short one; the Owner sees one row, "4 of 4
 * done", with who ticked what inside. A completed task is that one row for everyone. Without
 * stages nothing shows; the first one is added from ⋯ (`TaskMenu`).
 */
export function TaskStages({
  taskId,
  stages,
  tick,
  canManage,
  lockedNote,
  held = false,
  completed = false,
  look = "tick",
}: {
  taskId: string;
  stages: StageRow[];
  tick: ActingFor | null;
  canManage: boolean;
  lockedNote: string | null;
  /**
   * The task is on hold (v1.9 W8): no stage can be ticked, so the rows read disabled (muted names,
   * `aria-disabled`, the checkbox out of the tab order) and nobody taps one to be refused (advisor
   * design pass). Editors still add, remove and move stages.
   */
  held?: boolean;
  /** The task is complete (v5.0 layout, owner 18 Dec 2026): one row, with no edit controls. */
  completed?: boolean;
  /** "fold": one row with how many are done; "read": a short checklist; "tick": the one to tick. */
  look?: "fold" | "read" | "tick";
}) {
  // v5.0 layout: the editors' controls (move, remove, add) sit behind one "Edit stages" button, an
  // in-place view control (no history step, ARCHITECTURE §14.2 d).
  const [editing, setEditing] = useState(false);
  // Edit mode ends when the task moves on (handed in, sent back, held, completed): the controls
  // never stay open under "Locked while it's with the reviewers" (walk 18 Dec, N2).
  const stateKey = `${lockedNote ?? ""}|${held ? 1 : 0}|${completed ? 1 : 0}`;
  const [editedIn, setEditedIn] = useState(stateKey);
  // The one row and the list to edit are two views of the same stages: the button that changes them
  // keeps the focus, and the row is as open after "Done editing" as it was before.
  const editRef = useRef<HTMLButtonElement>(null);
  const editTapped = useRef(false);
  const [unfolded, setUnfolded] = useState(false);
  if (editedIn !== stateKey) {
    setEditedIn(stateKey);
    setEditing(false);
    setUnfolded(false);
  }
  const setEdit = (on: boolean) => {
    editTapped.current = true;
    setUnfolded(true);
    setEditing(on);
  };
  useEffect(() => {
    if (!editTapped.current) return;
    editTapped.current = false;
    editRef.current?.focus({ preventScroll: true });
  }, [editing]);
  const [busy, setBusy] = useState<string | null>(null);
  const online = useOnline();
  // A tick or a move shows at once and holds until the saved stages arrive with the action's
  // answer, so nothing flips back for a frame between the two (a refusal or a lost reply puts it
  // back).
  const [shown, showChange] = useOptimistic(stages, (current, change: StageChange) =>
    change.kind === "move"
      ? moveItem(current, change.from, change.to)
      : current.map((stage) =>
          stage.id === change.id
            ? { ...stage, done: change.done, doneLine: change.done ? stage.doneLine : null }
            : stage,
        ),
  );
  const action = useAction(async (stageId: string, next: boolean) => {
    if (!tick) return;
    showChange({ kind: "tick", id: stageId, done: next });
    toastResult(await tickStage({ taskId, stageId, done: next, onBehalfOf: tick.onBehalfOf }));
  });
  const moving = useAction(
    async (stageId: string, afterStageId: string | null, from: number, to: number) => {
      if (!canManage) return;
      showChange({ kind: "move", from, to });
      toastResult(await moveTaskStage({ taskId, stageId, afterStageId }));
    },
  );
  const pending = action.pending || moving.pending;
  const reorder = useReorder({
    count: shown.length,
    labelOf: (index) => shown[index]?.name ?? "the stage",
    onMove: (from, to) => {
      const stage = shown[from];
      if (!stage) return;
      const next = moveItem(shown, from, to);
      moving.run(stage.id, to === 0 ? null : (next[to - 1]?.id ?? null), from, to);
    },
    disabled: !canManage || !editing || pending || !online,
  });
  const [adding, setAdding] = useState(false);
  // Mounted from the first Add stage on, so its typed name survives a back (4B review L6).
  const [addLoaded, setAddLoaded] = useState(false);
  const [removing, setRemoving] = useState<StageRow | null>(null);
  const done = shown.filter((stage) => stage.done).length;

  function toggle(stage: StageRow, next: boolean) {
    if (!tick || pending) return;
    setBusy(stage.id);
    action.run(stage.id, next);
  }

  const addStage = () => {
    setAddLoaded(true);
    setAdding(true);
  };
  const edit = canManage && editing;
  // Beside whichever view shows, so an open one is never cut off by a view changing under it.
  const dialogs = (
    <>
      {addLoaded ? (
        <AddStageDialog open={adding} onClose={() => setAdding(false)} taskId={taskId} />
      ) : null}
      <ConfirmDialog
        destructive
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title="Remove this stage?"
        description={
          removing
            ? `“${removing.name}” is taken off the checklist. The history keeps it.`
            : undefined
        }
        confirmLabel="Remove stage"
        onConfirm={async () =>
          removing
            ? toastResult(await removeTaskStage({ taskId, stageId: removing.id }), {
                success: "Stage removed",
              })
            : true
        }
      />
    </>
  );

  if (shown.length === 0) {
    return (
      <>
        {null}
        {dialogs}
      </>
    );
  }
  if ((look === "fold" || completed) && !editing) {
    return (
      <>
        <details
          open={unfolded}
          data-slot="task-stages"
          className="group border-border bg-card min-w-0 scroll-mt-[calc(var(--app-top-bar-h)+1rem)] scroll-mb-6 rounded-lg border max-md:scroll-mb-44"
          // Opened at the foot of the screen, the list comes into view by itself.
          onToggle={(event) => {
            if (event.currentTarget.open) event.currentTarget.scrollIntoView({ block: "nearest" });
          }}
        >
          <summary className="focus-visible:ring-ring flex min-h-12 cursor-pointer items-center gap-2 rounded-lg px-4 text-sm outline-none focus-visible:ring-2">
            <span className="font-semibold">Stages</span>
            <span className="text-muted-foreground flex-1" data-slot="task-stages-count">
              {done} of {shown.length} done
            </span>
            <ChevronRightIcon
              aria-hidden
              className="text-muted-foreground size-4 shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none"
            />
          </summary>
          <ul className="flex flex-col pb-2" aria-label="Stages">
            {shown.map((stage) => (
              <ReadStage key={stage.id} stage={stage} />
            ))}
            {lockedNote && !completed ? (
              <li className="text-muted-foreground px-4 pt-1.5 pb-1 text-xs">
                <LockedNote>{lockedNote}</LockedNote>
              </li>
            ) : null}
            {canManage && !completed ? (
              <li className="px-2">
                <Button
                  ref={editRef}
                  type="button"
                  variant="ghost"
                  className="text-muted-foreground h-11 px-2 md:h-(--button-h)"
                  data-slot="task-stages-edit"
                  onClick={() => setEdit(true)}
                >
                  <PencilIcon aria-hidden className="size-3.5" />
                  Edit stages
                </Button>
              </li>
            ) : null}
          </ul>
        </details>
        {dialogs}
      </>
    );
  }

  return (
    <>
      <section
        aria-labelledby="task-stages-title"
        data-slot="task-stages"
        className="flex flex-col gap-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <h2 id="task-stages-title" className="text-sm font-semibold">
            Stages
          </h2>
          <span className="flex min-w-0 flex-wrap items-center justify-end gap-x-2">
            <span className="text-muted-foreground text-xs" data-slot="task-stages-count">
              {done} of {shown.length} done
            </span>
            {canManage ? (
              <Button
                ref={editRef}
                type="button"
                variant="ghost"
                className="text-muted-foreground h-auto min-h-11 px-2 whitespace-normal md:h-(--button-h) md:min-h-0"
                aria-pressed={editing}
                data-slot="task-stages-edit"
                onClick={() => setEdit(!editing)}
              >
                {editing ? null : <PencilIcon aria-hidden className="size-3.5" />}
                {editing ? "Done editing" : "Edit stages"}
              </Button>
            ) : null}
          </span>
        </div>
        {look === "read" && !editing ? (
          <ul
            data-slot="task-stages-read"
            aria-label="Stages"
            className="border-border bg-card flex flex-col rounded-lg border py-1.5"
          >
            {shown.map((stage) => (
              <ReadStage key={stage.id} stage={stage} />
            ))}
          </ul>
        ) : (
          <ReorderList
            reorder={reorder}
            label="Stages"
            className="border-border bg-card rounded-lg border"
          >
            {shown.map((stage, index) => (
              <ReorderItem
                key={stage.id}
                reorder={reorder}
                index={index}
                data-slot="task-stage"
                data-done={stage.done ? "true" : "false"}
                className="border-border flex items-center gap-1 border-t pr-1 first:border-t-0"
              >
                <label
                  aria-disabled={held || undefined}
                  className={cn(
                    "flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2 pl-3",
                    tick ? "cursor-pointer" : "cursor-default",
                  )}
                >
                  {action.pending && busy === stage.id ? (
                    <Loader2Icon
                      className="text-muted-foreground size-4 shrink-0 animate-spin"
                      aria-hidden
                    />
                  ) : (
                    <Checkbox
                      checked={stage.done}
                      disabled={!tick || pending || !online}
                      onCheckedChange={(value) => toggle(stage, value === true)}
                      aria-label={stage.name}
                      {...(tick && !online ? { "aria-describedby": OFFLINE_BANNER_ID } : {})}
                    />
                  )}
                  <span className="flex min-w-0 flex-col">
                    <span
                      data-slot="task-stage-name"
                      className={cn(
                        "text-sm break-words",
                        (stage.done || held) && "text-muted-foreground",
                        stage.done && "line-through",
                      )}
                    >
                      {stage.name}
                    </span>
                    <TickedBy stage={stage} />
                  </span>
                </label>
                {edit && shown.length > 1 ? (
                  <StageMove
                    name={stage.name}
                    disabled={pending || !online}
                    reorder={reorder}
                    index={index}
                  />
                ) : null}
                {edit && !stage.done ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11 shrink-0"
                    aria-label={`Remove stage ${stage.name}`}
                    disabled={pending}
                    onClick={() => setRemoving(stage)}
                  >
                    <XIcon aria-hidden />
                  </Button>
                ) : null}
                {edit ? <DragHandle reorder={reorder} index={index} /> : null}
              </ReorderItem>
            ))}
          </ReorderList>
        )}
        <ActionStatus action={action} />
        <ActionStatus action={moving} />
        {lockedNote ? (
          <p className="text-muted-foreground text-xs">
            <LockedNote>{lockedNote}</LockedNote>
          </p>
        ) : null}
        {edit ? (
          <Button type="button" variant="secondary" className="h-11 self-start" onClick={addStage}>
            <PlusIcon aria-hidden />
            Add stage
          </Button>
        ) : null}
      </section>
      {dialogs}
    </>
  );
}

/** Why nobody here can tick now, under the list or inside the one row. */
function LockedNote({ children }: { children: string }) {
  return <span data-slot="task-stages-locked">{children}</span>;
}

/** "Ticked by Rohan Das, 22 Dec, 5:38 pm", under a ticked stage's name. */
function TickedBy({ stage }: { stage: StageRow }) {
  if (!stage.doneLine) return null;
  return (
    <span data-slot="task-stage-line" className="text-muted-foreground text-xs break-words">
      {stage.doneLine}
    </span>
  );
}

/** A stage to read: a tick or an empty ring, its name, and who ticked it. */
function ReadStage({ stage }: { stage: StageRow }) {
  return (
    <li
      data-slot="task-stage"
      data-done={stage.done ? "true" : "false"}
      className="flex min-h-9 items-center gap-3 px-4 py-1.5 text-sm"
    >
      <span aria-hidden className="text-muted-foreground grid size-5 shrink-0 place-items-center">
        {stage.done ? (
          <CheckIcon className="size-4" />
        ) : (
          <CircleIcon className="text-faint size-3.5" />
        )}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className={cn("break-words", stage.done && "text-muted-foreground")}>
          <span data-slot="task-stage-name">{stage.name}</span>
          <span className="sr-only">{stage.done ? ", done" : ", not done"}</span>
        </span>
        <TickedBy stage={stage} />
      </span>
    </li>
  );
}

/**
 * A stage's ⋯ menu (Move up, Move down) loads **after the page** (ARCHITECTURE §19; it freed the
 * task page's first load, the advisor's standing item of Dec 2026): until it arrives the same
 * button stands in, and a tap opens the menu as soon as its code is there (`menuStandInPress`).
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
