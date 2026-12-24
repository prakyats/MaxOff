"use client";

import { ListPlusIcon, PlusIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";

import { type BulkOutcome, bulkSummary } from "@/core/errors/bulk";
import type { Result } from "@/core/errors/result";
import { answered } from "@/core/ui/action/answered";
import { EmptyState } from "@/core/ui/composites/empty-state";
import { FoldedRows } from "@/core/ui/composites/fact-row";
import { ListRows } from "@/core/ui/composites/list-row";
import { useEditRequest } from "@/core/ui/edit/edit-requests";
import { replaceViewAddress } from "@/core/ui/navigation/view-address";
import { Button } from "@/core/ui/primitives/button";
import type { StagePresetOption } from "@/core/ui/stage-groups/editing";
import { toastResult } from "@/core/ui/toast";

import { markItemsDone, tickStages, updateItem } from "../actions/items";
import { completeProject } from "../actions/projects";
import { itemCount, stageChoices } from "../domain/items";
import { movedPosition } from "../domain/positions";
import {
  type CompletableProject,
  isLastOpenOfOneTime,
  type ReadyProject,
} from "../domain/projects";
import type { ItemState } from "../domain/types";
import { finishedWords, type ItemView, orderDeliverables, rowAction } from "../domain/views";

import type { BulkEditKind } from "./bulk-edit-sheet";
import type { CompletePromptTarget } from "./complete-prompt";
import { DeliverableRow } from "./deliverable-row";
import { deliverablesKey } from "./deliverables-requests";
import type { ItemPermissions } from "./item-sheet";
import { toastReadyToComplete } from "./ready-toast";
import { SelectButton, SelectControls, useSelectMode } from "./select-mode";
import { tickWithUndo } from "./tick-with-undo";
import { MARK_DONE_URL, useUndoSends } from "./use-undo-sends";

/**
 * What draws nothing until it is used loads after the page (ARCHITECTURE §19, the 7B review's
 * S2): the item sheet and the bulk Mark done's confirmation are mounted on their first open and
 * kept (their closing stays animated); Add item is mounted while open. Select mode's action bar
 * (its Tick and Edit menus) is mounted when Select is first tapped and kept: it draws nothing
 * until a row is selected, and the selection lives here, so no tap waits for its code.
 */
const BulkEditBar = dynamic(() => import("./bulk-edit-bar").then((module) => module.BulkEditBar), {
  ssr: false,
});
const ItemSheet = dynamic(() => import("./item-sheet").then((module) => module.ItemSheet), {
  ssr: false,
});
const AddItemDialog = dynamic(
  () => import("./add-item-dialog").then((module) => module.AddItemDialog),
  { ssr: false },
);
const BulkEditSheet = dynamic(
  () => import("./bulk-edit-sheet").then((module) => module.BulkEditSheet),
  { ssr: false },
);
// Kickoff 9 R1: the last deliverable's "Mark done and complete project" sheet, on its first use.
const CompletePrompt = dynamic(
  () => import("./complete-prompt").then((module) => module.CompletePrompt),
  { ssr: false },
);
const ConfirmDialog = dynamic(
  () => import("@/core/ui/composites/confirm-dialog").then((module) => module.ConfirmDialog),
  { ssr: false },
);

/**
 * A project's month (7.3; PRODUCT §4.5, WORKFLOWS §5.4 items 7, 9, 16, 18; kickoff 7 decisions 16, 26;
 * amendment D; 6b.11; the calm Clients, owner 23 Dec 2026). **First glance:** its name (`heading`,
 * drawn by the page, under the month tabs), then the open deliverables, late first (`orderDeliverables`), one row
 * each (`DeliverableRow`), and "1 done" folded under them (`FoldedRows`; open when nothing else is
 * left). A tap on a row opens its panel; the row of whoever runs the client (its Admin, or the Owner)
 * ticks its next stage, or marks it done, in one tap with an Undo (`tickWithUndo`; Today's own delayed send). Done is the approval (D3): it locks the
 * item and counts it at once. Nothing is reordered under the thumb: the server's list arrives after
 * each change.
 *
 * **The controls of whoever runs the client stand beside the heading** (Select, Add deliverable); on a
 * client an Admin runs **the Owner's are in the header's ⋯** (`reading`), which asks for them here
 * (`requestEdit`, `deliverablesKey`). **Select**
 * (6b.16 (e)) turns on Select mode (`useSelectMode`: view state, back leaves it; the checkboxes show
 * only then); the selected rows' bar (`BulkEditBar`) offers the bulk "Mark N done" (it asks first, its
 * button naming it, "Mark 5 items done") and "Tick ‹stage› on N" for the selected items that have a
 * stage of that name (decision 16: per-id results, a failed row keeps its message), and for
 * `projects.manage` "Edit N" on the open ones: set or move planned dates, add a stage group, rename by a
 * pattern (`BulkEditSheet`, one call each, all or nothing). "Add deliverable" adds to this cycle (never
 * a past one, decision 9).
 *
 * **A one-time project's last open deliverable** (kickoff 9 R1, v2.1; `completion`, for whoever
 * may complete the project): its Mark done, on the row or in the panel, asks first
 * (`CompletePrompt`: "Mark done and complete project" / "Mark done only"). Never the bulk "Mark N
 * done". A mark that leaves the project with nothing open without completing it ("Mark done
 * only", the bulk one) is followed by the "All deliverables done" toast, whose "Complete project"
 * opens the same confirmation as the project's ⋯.
 */
export function CycleItems({
  cycleId,
  heading,
  items,
  permissions,
  reading = false,
  canAdd,
  defaultStages = 0,
  presets = [],
  openItemId = null,
  projectName,
  completion = null,
  solidAllowed = true,
}: {
  /** What stands at the head of the list (`<h2 id="cycle-items-title">` inside). */
  heading: ReactNode;
  /** False while another card on the page holds its one solid button (the Keep-extras card's Yes). */
  solidAllowed?: boolean;
  /**
   * The project as its completion rules read it, for a viewer who may complete it
   * (`projects.complete`); null for anyone else. `unfinished` are the project's open and waiting
   * deliverables, across its cycles.
   */
  completion?: {
    projectId: string;
    projectName: string;
    project: CompletableProject;
    unfinished: readonly { id: string; state: ItemState }[];
  } | null;
  /** The stage presets, for a deliverable's Edit stages (6b). */
  presets?: readonly StagePresetOption[];
  /** How many default stages a new deliverable starts with (the Add dialog says so). */
  defaultStages?: number;
  /** An item to open on arrival (`?item=`, from the calendar's "Client items"). */
  openItemId?: string | null;
  /** Said in the panel of the one opened on arrival: whoever comes from All deliverables sees it first. */
  projectName: string;
  cycleId: string;
  items: readonly ItemView[];
  permissions: ItemPermissions;
  /**
   * The Owner's page of a client somebody else runs: the rows are read, and Select and Add deliverable
   * are in the header's ⋯. Whoever runs the client, the Owner too, has every button here.
   */
  reading?: boolean;
  /** The cycle takes new items: not ended (or one-time), the project workable. */
  canAdd: boolean;
}) {
  const mode = useSelectMode();
  const { selected, setSelected } = mode;
  const [editing, setEditing] = useState<BulkEditKind | null>(null);
  const [editUsed, setEditUsed] = useState(false);
  // The Select bar's code arrives on the first Select and stays (`BulkEditBar` above).
  const [barUsed, setBarUsed] = useState(false);
  if (mode.selectMode && !barUsed) setBarUsed(true);
  const [openId, setOpenId] = useState<string | null>(openItemId);
  // The sheet's code arrives on its first open and stays (`ItemSheet` above).
  const [sheetUsed, setSheetUsed] = useState(openItemId !== null);
  const [adding, setAdding] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [confirmUsed, setConfirmUsed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  // The row tick on its way (unit U): its stage's control waits.
  const [ticking, setTicking] = useState<string | null>(null);
  // The Select bar's height: reserved under the list while selecting, so the last row can scroll
  // clear of the floating bar (unit U).
  const [barHeight, setBarHeight] = useState(0);
  const [failures, setErrors] = useState<Readonly<Record<string, string>>>({});
  // R1: the last deliverable's prompt (kept while it closes), and Complete from the ready toast.
  const [prompt, setPrompt] = useState<CompletePromptTarget | null>(null);
  const [prompting, setPrompting] = useState(false);
  const [completing, setCompleting] = useState(false);
  const askComplete = () => {
    setConfirmUsed(true);
    setCompleting(true);
  };
  const marks = useUndoSends({
    url: MARK_DONE_URL,
    body: (id) => ({ id }),
    said: (title) => `Marked ${title} done`,
    notDone: "It was not marked done.",
    tooLate: "Undo came too late: it was marked done.",
    toastKey: "item-done",
    onReady: askComplete,
    settled: (id) => items.some((item) => item.id === id && item.state !== "open"),
  });
  const errors = { ...failures, ...marks.errors };
  // Marked done and waiting for the server's list: faded, its action gone (while still open).
  const waiting = (item: ItemView) => marks.held.has(item.id) && item.rules.markDone;
  const opened = items.find((item) => item.id === openId) ?? null;
  const selectable = (item: ItemView) =>
    (permissions.tick && (item.rules.markDone || item.rules.ticks)) ||
    (permissions.manage && item.state === "open");
  const chosen = items.filter((item) => selected.has(item.id) && !waiting(item));

  function openSheet(id: string) {
    setSheetUsed(true);
    setOpenId(id);
  }

  function markDone(item: ItemView) {
    // R1: the last open deliverable of a one-time project asks whether to complete it too.
    if (
      completion &&
      isLastOpenOfOneTime(completion.project, item.id, completion.unfinished) &&
      // One still inside its Undo window is not done yet: the project could not be completed.
      !completion.unfinished.some((other) => other.id !== item.id && marks.held.has(other.id))
    ) {
      setPrompt({
        itemId: item.id,
        itemTitle: item.title,
        projectName: completion.projectName,
      });
      setPrompting(true);
      return;
    }
    markOnly(item);
  }

  function markOnly(item: Pick<ItemView, "id" | "title">) {
    if (selected.has(item.id)) {
      const next = new Set(selected);
      next.delete(item.id);
      setSelected(next);
    }
    marks.start(item.id, item.title);
  }

  async function bulk(
    key: string,
    send: () => Promise<Result<BulkOutcome & { ready?: readonly ReadyProject[] }>>,
    verb: string,
  ): Promise<void> {
    setBusy(key);
    const result = await answered(send);
    setBusy(null);
    if (!result.ok) {
      toastResult(result);
      return;
    }
    toast(bulkSummary(result.data, verb));
    setErrors(Object.fromEntries(result.data.failed.map((row) => [row.id, row.message])));
    setSelected(new Set(result.data.failed.map((row) => row.id)));
    // The bulk mark left this one-time project with nothing open: say so, with the way on.
    const ready = result.data.ready?.find((project) => project.id === completion?.projectId);
    if (ready) toastReadyToComplete(ready, askComplete);
  }

  async function move(itemId: string, direction: "up" | "down") {
    const index = items.findIndex((item) => item.id === itemId);
    const position = movedPosition(items, index, direction);
    if (position === null) return;
    toastResult(await answered(() => updateItem({ itemId, position })), {
      success: `Moved ${items[index]?.title ?? "it"} ${direction}`,
    });
  }

  // 6b.11 (1): the open ones first (late at the top, then by date), the rest folded.
  const { open, finished } = orderDeliverables(items);
  const firstReady = solidAllowed
    ? open.find((item) => item.stages.length > 0 && rowAction(item) === "done" && !waiting(item))
        ?.id
    : undefined;
  const row = (item: ItemView) => (
    <DeliverableRow
      key={item.id}
      item={item}
      reading={reading}
      selecting={mode.selectMode && selectable(item)}
      selected={selected.has(item.id)}
      onToggle={() => mode.onToggle(item.id)}
      waiting={waiting(item)}
      canTick={permissions.tick && !mode.selectMode}
      ticking={ticking}
      onTick={(stage) => void tickWithUndo(stage, true, item.title, setTicking)}
      onOpen={() => openSheet(item.id)}
      onMarkDone={() => markDone(item)}
      error={errors[item.id]}
      first={item.id === firstReady}
    />
  );

  const openSelected = permissions.tick ? chosen.filter((item) => item.rules.markDone) : [];
  const tickable = permissions.tick ? chosen.filter((item) => item.rules.ticks) : [];
  // "Tick ‹stage› on N": the names the selected items carry (amendment D2).
  const choices = stageChoices(tickable);
  // The bulk edits take the open ones, in the list's order (6b.16 (e): "Reel {n}" numbers so).
  const editable = permissions.manage
    ? open.filter((item) => selected.has(item.id) && item.state === "open" && !waiting(item))
    : [];
  const selectableIds = items.filter(selectable).map((item) => item.id);

  const canSelect = selectableIds.length > 0;
  const canAddHere = canAdd && permissions.manage;
  // While the page is for reading, Select and Add deliverable are in the header's ⋯.
  useEditRequest(canSelect ? deliverablesKey(cycleId, "select") : undefined, mode.enter);
  useEditRequest(canAddHere ? deliverablesKey(cycleId, "add") : undefined, () => setAdding(true));
  const add = (
    <Button variant="secondary" data-slot="add-item" onClick={() => setAdding(true)}>
      <PlusIcon aria-hidden />
      <span>
        Add<span className="max-md:sr-only"> deliverable</span>
      </span>
    </Button>
  );

  return (
    <section aria-labelledby="cycle-items-title" className="flex min-w-0 flex-col gap-3">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 md:min-h-(--button-h)">
        {heading}
        {mode.selectMode ? (
          <SelectControls mode={mode} selectableIds={selectableIds} />
        ) : reading ? null : (
          <span className="flex flex-wrap items-center gap-2">
            {canSelect ? <SelectButton onSelect={mode.enter} /> : null}
            {canAddHere && items.length > 0 ? add : null}
          </span>
        )}
      </div>
      {mode.selectMode && chosen.length === 0 ? (
        <p data-slot="select-hint" className="text-muted-foreground text-sm">
          Select deliverables, then choose an action.
        </p>
      ) : null}
      {items.length === 0 ? (
        <EmptyState
          icon={ListPlusIcon}
          size="compact"
          title={
            canAddHere
              ? "No deliverables yet: add one or start from a template."
              : "No deliverables in this cycle."
          }
          action={canAddHere ? add : undefined}
        />
      ) : (
        <ListRows label="Deliverables" slot="cycle-items">
          {open.map(row)}
          {finished.length > 0 ? (
            <FoldedRows
              slot="finished-deliverables"
              words={finishedWords(finished)}
              label="Done and closed deliverables"
              open={open.length === 0}
            >
              {finished.map(row)}
            </FoldedRows>
          ) : null}
        </ListRows>
      )}
      {barUsed ? (
        <BulkEditBar
          count={chosen.length}
          onClear={() => setSelected(new Set())}
          markable={openSelected.length}
          marking={busy === "bulk-done"}
          onMarkDone={() => {
            setConfirmUsed(true);
            setConfirming(true);
          }}
          choices={choices}
          onTick={(choice) =>
            void bulk(
              "bulk-tick",
              () => tickStages({ stageIds: choice.stageIds }),
              `ticked ${choice.name}`,
            )
          }
          editable={editable.length}
          onEdit={(kind) => {
            setEditUsed(true);
            setEditing(kind);
          }}
          onHeight={setBarHeight}
        />
      ) : null}
      {mode.selectMode ? (
        // In flow under the list, only in Select mode: the bar's height plus its 12 px gap, or a
        // bar's usual height before one shows (no shift outside Select mode).
        <div
          aria-hidden
          data-slot="select-bar-space"
          className="h-16 shrink-0"
          style={barHeight > 0 ? { height: barHeight + 12 } : undefined}
        />
      ) : null}
      {editUsed ? (
        <BulkEditSheet
          kind={editing}
          items={editable.map((item) => ({ id: item.id, title: item.title }))}
          presets={presets}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {confirmUsed ? (
        <ConfirmDialog
          open={confirming}
          onOpenChange={(next) => (next ? null : setConfirming(false))}
          title={`Mark ${itemCount(openSelected.length)} done?`}
          description="Each counts as done at once and its stages lock; a done item is sent back or reopened with a reason. Each is its own change: one that fails keeps its message."
          confirmLabel={`Mark ${itemCount(openSelected.length)} done`}
          approve
          onConfirm={() =>
            bulk(
              "bulk-done",
              () => markItemsDone({ itemIds: openSelected.map((item) => item.id) }),
              "marked done",
            )
          }
        />
      ) : null}
      {confirmUsed && completion ? (
        // "Complete project" from the "All deliverables done" toast: the ⋯ menu's confirmation.
        <ConfirmDialog
          open={completing}
          onOpenChange={(next) => (next ? null : setCompleting(false))}
          title={`Complete ${completion.projectName}?`}
          description="It becomes read-only. You can reopen it later."
          confirmLabel="Complete project"
          onConfirm={async () => {
            toastResult(await completeProject({ projectId: completion.projectId }), {
              success: "Project completed",
            });
          }}
        />
      ) : null}
      {prompt ? (
        <CompletePrompt
          target={prompt}
          open={prompting}
          onClose={() => setPrompting(false)}
          onMarkOnly={() => markOnly({ id: prompt.itemId, title: prompt.itemTitle })}
        />
      ) : null}
      {adding ? (
        <AddItemDialog
          cycleId={cycleId}
          defaultStages={defaultStages}
          onClose={() => setAdding(false)}
        />
      ) : null}
      {sheetUsed ? (
        <ItemSheet
          item={opened}
          permissions={permissions}
          open={opened !== null}
          {...(openId !== null && openId === openItemId ? { projectName } : {})}
          onOpenChange={(next) => {
            if (next) return;
            setOpenId(null);
            // An item opened from the address: closing it leaves the address on the cycle alone.
            const params = new URLSearchParams(window.location.search);
            if (params.has("item")) {
              params.delete("item");
              const query = params.toString();
              replaceViewAddress(`${window.location.pathname}${query ? `?${query}` : ""}`);
            }
          }}
          onMove={permissions.manage ? (id, direction) => void move(id, direction) : undefined}
          canMove={(id, direction) =>
            movedPosition(
              items,
              items.findIndex((item) => item.id === id),
              direction,
            ) !== null
          }
          onMarkDone={markDone}
          presets={presets}
        />
      ) : null}
    </section>
  );
}
