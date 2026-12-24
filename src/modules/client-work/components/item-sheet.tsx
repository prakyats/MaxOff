"use client";

import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  MoreHorizontalIcon,
  PauseIcon,
  PlusIcon,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import type { Result } from "@/core/errors/result";
import { businessDateProblem } from "@/core/time/business-date";
import { ActionStatus } from "@/core/ui/action/action-status";
import { answered } from "@/core/ui/action/answered";
import { NETWORK_ERROR_CREATE_MESSAGE, mayBeSaved } from "@/core/ui/action/network-error";
import { useAction } from "@/core/ui/action/use-action";
import { ConfirmDialog } from "@/core/ui/composites/confirm-dialog";
import { LeaveQuestion, useLook } from "@/core/ui/composites/leave-question";
import { ErrorText } from "@/core/ui/composites/error-text";
import { FormField } from "@/core/ui/composites/form-field";
import { HistoryButton } from "@/core/ui/composites/history-button";
import { OverlayLink } from "@/core/ui/composites/overlay-link";
import { ReasonDialog } from "@/core/ui/composites/reason-dialog";
import { ReviewSheet } from "@/core/ui/composites/review-sheet";
import { OnHoldBadge, StatusBadge } from "@/core/ui/composites/status-badge";
import { tapPart } from "@/core/ui/lazy/tap-part";
import { Button } from "@/core/ui/primitives/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/core/ui/primitives/dropdown-menu";
import { Input } from "@/core/ui/primitives/input";
import { DateInput } from "@/core/ui/primitives/date-time-input";
import { Textarea } from "@/core/ui/primitives/textarea";
import { closeOverlaysThen, useOverlayHistory } from "@/core/ui/overlay/overlay-history";
import { describeError, toastResult } from "@/core/ui/toast";

import {
  addItemStage,
  addItemStageGroup,
  archiveItemStage,
  archiveItemStageGroup,
  cancelItem,
  markItemDone,
  reopenItem,
  updateItem,
  updateItemStage,
  updateItemStageGroup,
} from "../actions/items";
import { addRevisionRound } from "../actions/bulk";
import { saveItemAsTemplate } from "../actions/templates";
import { suggestsGrouping, typesNumberedRounds, untickedWords } from "../domain/deliverable";
import { ITEM_HELD_NOTE } from "../domain/hold";
import { ITEM_NOTES_MAX, ITEM_TITLE_MAX } from "../domain/schemas";
import { ITEM_STATUS } from "../domain/types";
import type { ItemView } from "../domain/views";

import { CLEAR_KIND, CloseKindChoice, type CloseKindValue } from "./close-kind-choice";
import { SentBackNote } from "./sent-back-note";
import { StageGroups } from "./stage-groups";
import { tickWithUndo } from "./tick-with-undo";

import type { StagePresetOption } from "@/core/ui/stage-groups/editing";

/** A deliverable's stage editor, on the first tap of "Edit stages" (ARCHITECTURE §19). */
const GroupedStagesSheet = tapPart(() =>
  import("./grouped-stages-sheet").then((module) => module.GroupedStagesSheet),
);

/** "Group stages…" (fix D), on its first pick. */
const GroupStagesDialog = tapPart(() =>
  import("./group-stages-dialog").then((module) => module.GroupStagesDialog),
);

/** "Save as template" (6b Release 2), on its first pick. */
const SaveAsTemplateDialog = tapPart(() =>
  import("./save-as-template-dialog").then((module) => module.SaveAsTemplateDialog),
);

/** The Owner's "Set close kind" (v1.9 W1), on its first pick. */
const SetCloseKindDialog = tapPart(() =>
  import("./set-close-kind-dialog").then((module) => module.SetCloseKindDialog),
);

/** One item's history, on the first tap of its clock (ARCHITECTURE §19). */
const ActivityPanel = tapPart(() =>
  import("./activity-panel").then((module) => module.ActivityPanel),
);

/** What the viewer may do on the screen that opened the sheet (their keys, the project's state). */
export type ItemPermissions = {
  /** `projects.manage` on a project that is open or in progress: details and the item's stages. */
  manage: boolean;
  /** `items.tick` on a project that is open or in progress: ticks and Mark done (= approved). */
  tick: boolean;
  /**
   * `items.approve` on a project that is open or in progress: since amendment D3, send back (the
   * Owner) or reopen (the client's Admin) a done item with a reason.
   */
  reopen: boolean;
  /** The viewer is the Owner: his reopen is a "Send back". */
  owner: boolean;
};

/**
 * An item's sheet (7.3; PRODUCT §4.5, WORKFLOWS §5.3, kickoff 7 decisions 7, 12; Q5 (b); amendment
 * D; the calm Clients, owner 23 Dec 2026). **It opens at the next step:** under the name how late it
 * is or its date, then its **own stages** where the work stands (`StageGroups`), then Edit details, the
 * clock (its history) and ⋯ (Edit stages, on this item only; Group stages, another revision round,
 * the move in the list, a template, the close kind). Notes, a send-back and why it was closed show only
 * when there are any. The actions the viewer may take: **Mark done** (`items.tick`; it is approved in the same step, D3), **Send
 * back…** (the Owner) or **Reopen…** (the client's Admin) a done item with a reason
 * (`items.approve`), Edit, Move and Close with a reason (`projects.manage`; once done, closed or
 * carried only the title and notes change). A bottom sheet on a phone (`ReviewSheet`): back closes
 * it, and a layer opened from it (the reason, the stage editor, the history) closes first (§14.2
 * a). **Edit is a layer of its own** (§14.2 f, as `EditableRecord`; owner's walk 2026-10-09):
 * back or Cancel returns to the item's facts, and a second back closes the sheet; with an edit
 * typed and not saved, either asks "Discard your changes?" first over the sheet, and back on that
 * keeps editing. Closing the sheet itself (✕, the backdrop) with an edit typed asks the same and
 * then closes it. **The sheet always opens on the facts**: an edit left open ends with the sheet.
 * **Mark done** goes through `onMarkDone` where the screen gives it (the 6-second Undo) and the
 * sheet closes.
 */
export function ItemSheet({
  item,
  permissions,
  open,
  onOpenChange,
  projectName,
  projectHref,
  onMove,
  canMove,
  onMarkDone,
  presets = [],
}: {
  /** Whether the item can move that way (not already first or last); without it, both can. */
  canMove?: ((itemId: string, direction: "up" | "down") => boolean) | undefined;
  /** The stage presets ("Add from a preset" in Edit stages adds one as a group, 6b). */
  presets?: readonly StagePresetOption[];
  item: ItemView | null;
  permissions: ItemPermissions;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Opened from outside the project (Today): the project it belongs to, the sheet's first fact. */
  projectName?: string;
  /** Opened from outside the project (Today, the lists): a way to the project's page. */
  projectHref?: string;
  /** Opened on the project page: move the item up or down its list. */
  onMove?: ((itemId: string, direction: "up" | "down") => void) | undefined;
  /** The screen's Mark done with Undo; without it the sheet marks it done at once. */
  onMarkDone?: ((item: ItemView) => void) | undefined;
}) {
  // Editing belongs to the item it started on: another item, or a reopened sheet, shows its facts.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [planned, setPlanned] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [plannedError, setPlannedError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // A stage's tick on its way (its box waits; the toast offers Undo).
  const [ticking, setTicking] = useState<string | null>(null);
  const [reason, setReason] = useState<"reopen" | "close" | null>(null);
  // The Close's kind (v1.9 W1): "Not needed this ‹month›" first, as the approved sample.
  const [closeKind, setCloseKind] = useState<CloseKindValue>("not_needed");
  // The Owner's "Set close kind" (v1.9 W1): mounted afresh on each opening (its key).
  const [kindSetting, setKindSetting] = useState(0);
  const [kindOpen, setKindOpen] = useState(false);
  // "Mark done…" from ⋯ before every stage is ticked (PP-sheet-2): its confirmation.
  const [early, setEarly] = useState(false);
  // "Save as template" from the ⋯ (6b Release 2): the item it was opened for.
  const [templateFor, setTemplateFor] = useState<{ id: string; title: string } | null>(null);
  // "Discard your changes?" (§14.2 f): over the sheet when leaving the edit ("edit": back or
  // Cancel, then the facts), or standing in for the sheet when it is being closed ("close").
  const [discard, setDiscard] = useState<"edit" | "close" | null>(null);
  // Set while a way out of the edit backs its history entry out, so the layers closing on the
  // way (the edit's own, the confirmation's) do not act on it.
  const leaving = useRef(false);
  const [editingStages, setEditingStages] = useState(false);
  // The stage editor's code arrives on its first open and stays (ARCHITECTURE §19).
  const [stagesUsed, setStagesUsed] = useState(false);
  // The item's history: mounted afresh on each opening (its key), kept for its closing animation.
  const [history, setHistory] = useState(0);
  const [historyOpen, setHistoryOpen] = useState(false);
  // "Group stages…": mounted while open.
  const [grouping, setGrouping] = useState(false);
  // Each opening starts its stages afresh at the next step (`StageGroups`' key).
  const [opening, setOpening] = useState(0);
  // The sheet always opens on the item's facts: an edit left open ends with the sheet.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setEditingId(null);
      setDiscard(null);
      setOpening((count) => count + 1);
    }
  }

  const editing = open && item !== null && editingId === item.id;
  const dirty =
    editing &&
    item !== null &&
    (title !== item.title ||
      notes !== (item.notes ?? "") ||
      (item.rules.editAll && planned !== (item.plannedDate ?? "")));

  /** Back to the facts, backing the edit's (or the confirmation's) history entry out. */
  function leaveEdit() {
    leaving.current = true;
    const done = () => {
      leaving.current = false;
      setEditingId(null);
      setDiscard(null);
      setSaveError(null);
    };
    if (!closeOverlaysThen(done)) done();
  }

  const dateChanged = item !== null && item.rules.editAll && planned !== (item.plannedDate ?? "");
  const look = useLook();
  const saveEdit = useAction(
    async () => {
      if (!item) return;
      const result = await updateItem({
        itemId: item.id,
        ...(title !== item.title ? { title } : {}),
        ...(notes !== (item.notes ?? "") ? { notes } : {}),
        ...(dateChanged ? { plannedDate: planned || null } : {}),
      });
      if (!result.ok) {
        const { title: heading, description } = describeError(result.error);
        setSaveError(description ?? heading);
        return result;
      }
      leaveEdit();
      return result;
    },
    { resetKey: editingId },
  );
  const { pending: saving } = saveEdit;

  // The edit is a history layer over the sheet (§14.2 f): back leaves it for the facts, or asks
  // first when something was typed.
  useOverlayHistory(editing && discard === null, () => {
    if (leaving.current || saving) return;
    if (dirty || saveEdit.unanswered) {
      setDiscard("edit");
    } else {
      setEditingId(null);
      setSaveError(null);
    }
  });

  if (!item) {
    return (
      <ReviewSheet open={false} onOpenChange={onOpenChange} title="">
        {null}
      </ReviewSheet>
    );
  }
  const current = item;

  function requestClose(next: boolean) {
    // On its way: the edit stays until the answer is in, as every other form.
    if (!next && (saving || leaving.current)) return;
    if (!next && (dirty || saveEdit.unanswered)) {
      setDiscard("close");
      return;
    }
    onOpenChange(next);
  }

  function cancelEdit() {
    if (dirty || saveEdit.unanswered) setDiscard("edit");
    else leaveEdit();
  }

  function startEdit() {
    setTitle(current.title);
    setNotes(current.notes ?? "");
    setPlanned(current.plannedDate ?? "");
    setSaveError(null);
    setPlannedError(null);
    setEditingId(current.id);
  }

  function save() {
    const wrongDate =
      dateChanged && planned !== "" ? businessDateProblem(planned, "Pick a date.") : null;
    setPlannedError(wrongDate);
    if (!wrongDate) saveEdit.run();
  }

  async function run(key: string, send: () => Promise<Result<unknown>>, success: string) {
    setBusy(key);
    toastResult(await answered(send), { success });
    setBusy(null);
  }

  async function addRound(itemId: string) {
    const result = await answered(() => addRevisionRound({ itemId }), NETWORK_ERROR_CREATE_MESSAGE);
    if (result.ok) toast.success(`Added ${result.data.name}`);
    else toastResult(result);
    // No answer: the round may be there. The list says so, before a second one is added.
    if (mayBeSaved(result, false)) look();
  }

  const canTick = permissions.tick && current.rules.ticks;
  const canEditStages = permissions.manage && current.rules.editAll;
  const reopenWord = permissions.owner ? "Send back" : "Reopen";
  // OPEN 4 (v1.9 W1): only the Owner sets, changes or clears a closed deliverable's kind, on any
  // project (a completed or cancelled one's too).
  const canSetKind = permissions.owner && current.closed !== null;
  const cycleWords = current.cycleLabel ?? "the cycle";
  // PP-sheet-2: until every stage is ticked the sheet's action is "Next: ‹stage›" (it ticks that
  // stage); Mark done is the solid Forest commit only once it is ready (or has no stages), and
  // before that it waits in ⋯ behind a confirmation that names what is left unticked.
  const markDone = permissions.tick && current.rules.markDone;
  const unticked = current.stages.filter((stage) => !stage.done).length;
  const nextStage =
    markDone && canTick && unticked > 0
      ? (current.stages.find((stage) => stage.id === current.nextStageId) ??
        current.stages.find((stage) => !stage.done) ??
        null)
      : null;
  const earlyDone = markDone && unticked > 0;
  // What ⋯ leads to comes as it is reached or opens, so no line's first tap waits for it.
  const windowsAhead = () => {
    if (canEditStages) GroupedStagesSheet.ahead();
    if (canEditStages && suggestsGrouping(current)) GroupStagesDialog.ahead();
    if (permissions.manage) SaveAsTemplateDialog.ahead();
    if (canSetKind) SetCloseKindDialog.ahead();
  };
  function markItDone() {
    if (onMarkDone) {
      onMarkDone(current);
      onOpenChange(false);
      return;
    }
    void run("done", () => markItemDone({ itemId: current.id }), "Marked done");
  }
  const actions = (
    <>
      {projectHref ? (
        <Button variant="ghost" asChild>
          <OverlayLink href={projectHref}>Open the project</OverlayLink>
        </Button>
      ) : null}
      {permissions.manage && current.rules.cancel ? (
        // PP-sheet-3: the way to close it reads red (its confirm's dismiss is "Keep it").
        <Button
          variant="ghost"
          className="text-destructive hover:text-destructive"
          onClick={() => {
            setCloseKind("not_needed");
            setReason("close");
          }}
          data-slot="item-close"
        >
          Close deliverable…
        </Button>
      ) : null}
      {permissions.reopen && current.rules.reopen ? (
        <Button variant="secondary" onClick={() => setReason("reopen")} data-slot="item-reopen">
          {reopenWord}…
        </Button>
      ) : null}
      {nextStage ? (
        <Button
          variant="primary"
          pending={ticking === nextStage.id}
          pendingLabel="Ticking…"
          disabled={ticking !== null}
          data-slot="item-next-stage"
          onClick={() =>
            void tickWithUndo(nextStage, true, current.title, setTicking, { undo: false })
          }
        >
          <span className="min-w-0 break-words">Next: {nextStage.name}</span>
        </Button>
      ) : markDone && !earlyDone ? (
        <Button
          variant="approve"
          pending={busy === "done"}
          pendingLabel="Marking done…"
          data-slot="item-mark-done"
          onClick={markItDone}
        >
          Mark done
        </Button>
      ) : null}
    </>
  );

  return (
    <>
      <ReviewSheet
        open={open && discard !== "close"}
        onOpenChange={requestClose}
        title={current.title}
        description={<ItemWhen item={current} where={projectName} />}
        // While editing, Save is the layer's one commit (§14.1): the item's actions wait.
        actions={editing ? undefined : actions}
      >
        <div className="flex flex-col gap-4" data-slot="item-sheet">
          {current.onHold && !editing ? (
            // v2.0 X1 (the owner's walk, 2026-11-04): why the ticks wait shows when the sheet
            // opens, for everyone who opens it, not only once a tick is refused.
            <p
              role="status"
              data-slot="item-hold-note"
              className="border-border bg-attention-soft flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm"
            >
              <PauseIcon aria-hidden className="text-attention mt-0.5 size-4 shrink-0" />
              <span className="min-w-0">{ITEM_HELD_NOTE}</span>
            </p>
          ) : null}
          {editing ? (
            <form
              className="flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                save();
              }}
            >
              {saveError ? <ErrorText slot="form-alert">{saveError}</ErrorText> : null}
              <FormField label="Title">
                {(control) => (
                  <Input
                    {...control}
                    value={title}
                    maxLength={ITEM_TITLE_MAX}
                    onChange={(event) => setTitle(event.target.value)}
                    required
                  />
                )}
              </FormField>
              {current.rules.editAll ? (
                <FormField
                  label="Planned date"
                  hint="Optional. Overdue once it has passed."
                  error={plannedError ?? undefined}
                >
                  {(control) => (
                    <DateInput
                      {...control}
                      value={planned}
                      onChange={(event) => {
                        setPlanned(event.target.value);
                        setPlannedError(null);
                      }}
                    />
                  )}
                </FormField>
              ) : null}
              <FormField label="Notes">
                {(control) => (
                  <Textarea
                    {...control}
                    rows={3}
                    maxLength={ITEM_NOTES_MAX}
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                  />
                )}
              </FormField>
              <ActionStatus action={saveEdit} />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={cancelEdit}
                  disabled={saving}
                  data-dismiss=""
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" pending={saving} pendingLabel="Saving…">
                  Save
                </Button>
              </div>
            </form>
          ) : (
            <>
              {current.sentBack ? (
                <SentBackNote
                  slot="item-sent-back"
                  text={current.sentBack.text}
                  className="border-border bg-muted/50 rounded-lg border px-3 py-2 text-sm"
                />
              ) : null}
              {current.closed?.kindLabel ? (
                // v1.9 W1: why it was closed, a quiet label over the reason.
                <div className="flex flex-col gap-0.5" data-slot="item-closed">
                  <p
                    className="text-muted-foreground text-xs font-medium"
                    data-slot="item-close-kind"
                  >
                    {current.closed.kindLabel}
                  </p>
                  {current.closedReason ? (
                    <p className="text-muted-foreground">Closed: {current.closedReason}</p>
                  ) : null}
                </div>
              ) : current.closedReason ? (
                <p className="text-muted-foreground">Closed: {current.closedReason}</p>
              ) : null}
              {current.notes ? (
                <div className="flex flex-col gap-1" data-slot="item-notes">
                  <p className="text-muted-foreground text-xs">Notes</p>
                  <p className="break-words whitespace-pre-wrap">{current.notes}</p>
                </div>
              ) : null}
              {canEditStages && suggestsGrouping(current) ? (
                // A long list outside any group: MaxOff offers to split it, as on its row until now.
                <p
                  data-slot="item-group-hint"
                  className="flex flex-wrap items-center gap-x-3 gap-y-1"
                >
                  <span className="text-muted-foreground">
                    {current.stages.length} stages: split them into groups?
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="h-11 md:h-7"
                    data-slot="item-group-stages"
                    onClick={() => setGrouping(true)}
                  >
                    Group stages
                  </Button>
                </p>
              ) : null}
              <StageGroups
                key={`${current.id}:${opening}`}
                item={current}
                canTick={canTick}
                ticking={ticking}
                onTick={(stage) =>
                  void tickWithUndo(stage, !stage.done, current.title, setTicking, { undo: false })
                }
              />
              <div className="flex flex-wrap items-center gap-2" data-slot="item-tools">
                {permissions.manage ? (
                  <Button variant="secondary" onClick={startEdit} data-slot="item-edit">
                    Edit details
                  </Button>
                ) : null}
                {/* The clock, as every History in the app: what changed, newest first. */}
                <HistoryButton
                  onOpen={() => {
                    setHistory((count) => count + 1);
                    setHistoryOpen(true);
                  }}
                />
                {permissions.manage || earlyDone || canSetKind ? (
                  <DropdownMenu ahead={windowsAhead}>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`More for ${current.title}`}
                        title="More actions"
                        data-slot="item-more"
                      >
                        <MoreHorizontalIcon aria-hidden />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" title={current.title}>
                      {earlyDone ? (
                        <DropdownMenuItem
                          data-action="item-mark-done-early"
                          onSelect={() => setEarly(true)}
                        >
                          <CheckIcon aria-hidden />
                          Mark done…
                        </DropdownMenuItem>
                      ) : null}
                      {canEditStages ? (
                        <DropdownMenuItem
                          data-action="item-stages-edit"
                          onSelect={() => {
                            setStagesUsed(true);
                            setEditingStages(true);
                          }}
                        >
                          Edit stages
                        </DropdownMenuItem>
                      ) : null}
                      {canEditStages && suggestsGrouping(current) ? (
                        // A long list outside any group (fix D): split where the viewer says.
                        <DropdownMenuItem
                          data-action="item-group-stages"
                          onSelect={() => setGrouping(true)}
                        >
                          Group stages…
                        </DropdownMenuItem>
                      ) : null}
                      {permissions.manage && current.state === "open" ? (
                        // 6b.16 (c): one more revision stage, named after its own ("Revision 3").
                        <DropdownMenuItem
                          data-action="item-revision-round"
                          onSelect={() => void addRound(current.id)}
                        >
                          <PlusIcon aria-hidden />
                          Another revision round
                        </DropdownMenuItem>
                      ) : null}
                      {permissions.manage && onMove && current.rules.editAll ? (
                        // Unit U: named menu items, not bare arrows (the list's order).
                        <>
                          <DropdownMenuItem
                            data-action="item-move-up"
                            disabled={canMove ? !canMove(current.id, "up") : false}
                            onSelect={() => onMove(current.id, "up")}
                          >
                            <ArrowUpIcon aria-hidden />
                            Move up
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            data-action="item-move-down"
                            disabled={canMove ? !canMove(current.id, "down") : false}
                            onSelect={() => onMove(current.id, "down")}
                          >
                            <ArrowDownIcon aria-hidden />
                            Move down
                          </DropdownMenuItem>
                        </>
                      ) : null}
                      {permissions.manage ? (
                        <DropdownMenuItem
                          onSelect={() => setTemplateFor({ id: current.id, title: current.title })}
                        >
                          Save as template
                        </DropdownMenuItem>
                      ) : null}
                      {canSetKind ? (
                        <DropdownMenuItem
                          data-action="item-set-close-kind"
                          onSelect={() => {
                            setKindSetting((count) => count + 1);
                            setKindOpen(true);
                          }}
                        >
                          Set close kind
                        </DropdownMenuItem>
                      ) : null}
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : null}
              </div>
            </>
          )}
        </div>
      </ReviewSheet>
      <LeaveQuestion
        open={discard !== null}
        // Keep editing (its button or back): the edit, and the sheet, as they were.
        onKeep={() => {
          if (!leaving.current) setDiscard(null);
        }}
        onLeave={() => {
          if (discard === "edit") {
            leaveEdit();
          } else {
            setEditingId(null);
            setDiscard(null);
            onOpenChange(false);
          }
        }}
        unanswered={saveEdit.unanswered}
        title="Discard your changes?"
        description="The deliverable stays as it was."
        confirmLabel="Discard changes"
      />
      <ConfirmDialog
        approve
        open={early}
        onOpenChange={setEarly}
        title={`Mark ${current.title} done?`}
        description={`${untickedWords(unticked)} Mark done counts every stage as delivered.`}
        confirmLabel="Mark done"
        cancelLabel="Keep it open"
        onConfirm={() => {
          setEarly(false);
          markItDone();
        }}
      />
      <ReasonDialog
        open={reason !== null}
        onOpenChange={(next) => (next ? null : setReason(null))}
        title={reason === "close" ? `Close ${current.title}?` : `${reopenWord} ${current.title}?`}
        description={
          reason === "close"
            ? `It stays in ${cycleWords} as closed, not done. This can't be undone.`
            : "It goes back to open and stops counting as done until it is done again."
        }
        label={reason === "close" ? "Why close it" : "What needs to change"}
        submitLabel={reason === "close" ? "Close deliverable" : reopenWord}
        destructive={reason === "close"}
        onSubmit={async (text) => {
          const result =
            reason === "close"
              ? await cancelItem({
                  itemId: current.id,
                  reason: text,
                  closeKind: closeKind === CLEAR_KIND ? "not_needed" : closeKind,
                })
              : await reopenItem({ itemId: current.id, reason: text });
          const done = toastResult(result, {
            success:
              reason === "close"
                ? "Deliverable closed"
                : permissions.owner
                  ? "Sent back"
                  : "Reopened",
          });
          if (done) onOpenChange(false);
          return done;
        }}
      >
        {/* v1.9 W1: a close says why ("Not needed this ‹month›" / "Not delivered"), then the
            reason. */}
        {reason === "close" ? (
          <CloseKindChoice
            name="item-close-kind"
            recurrence={current.recurrence}
            value={closeKind}
            onChange={setCloseKind}
          />
        ) : null}
      </ReasonDialog>
      {canEditStages && stagesUsed ? (
        <GroupedStagesSheet
          open={editingStages}
          onOpenChange={setEditingStages}
          title={`Stages of ${current.title}`}
          description="This deliverable only. The project's default stages and its other deliverables stay as they are. Ticks stay as they are."
          tip={
            typesNumberedRounds(current)
              ? "For another round of changes, close this and choose Another revision round in ⋯: it adds the round in the right place, so there is no need to type numbered round stages."
              : undefined
          }
          removeStageDescription="It leaves this deliverable; its tick stays in the history."
          removeGroupDescription="Its stages leave this deliverable; their ticks stay in the history."
          rows={current.stages}
          presets={presets}
          ops={{
            addStage: (name, groupLabel) => addItemStage({ itemId: current.id, name, groupLabel }),
            renameStage: (stageId, name) => updateItemStage({ stageId, name }),
            moveStage: (stageId, position) => updateItemStage({ stageId, position }),
            removeStage: (stageId) => archiveItemStage({ stageId }),
            addGroup: (label, names) =>
              addItemStageGroup({ itemId: current.id, label, stages: names }),
            renameGroup: (label, newLabel) =>
              updateItemStageGroup({ itemId: current.id, label, newLabel }),
            moveGroup: (label, position) =>
              updateItemStageGroup({ itemId: current.id, label, position }),
            removeGroup: (label) => archiveItemStageGroup({ itemId: current.id, label }),
          }}
        />
      ) : null}
      {grouping ? (
        <GroupStagesDialog
          target={{
            itemId: current.id,
            title: current.title,
            stages: current.stages.map((stage) => ({ id: stage.id, name: stage.name })),
          }}
          onClose={() => setGrouping(false)}
        />
      ) : null}
      {templateFor !== null ? (
        <SaveAsTemplateDialog
          open
          onOpenChange={(next) => (next ? null : setTemplateFor(null))}
          what="deliverable"
          initialName={templateFor.title}
          save={(name) => saveItemAsTemplate({ itemId: templateFor.id, name })}
        />
      ) : null}
      {canSetKind && kindSetting > 0 && current.closed ? (
        <SetCloseKindDialog
          key={kindSetting}
          open={kindOpen}
          onOpenChange={setKindOpen}
          item={{
            id: current.id,
            title: current.title,
            kind: current.closed.kind,
            line: current.closed.line,
            reason: current.closedReason,
            recurrence: current.recurrence,
          }}
        />
      ) : null}
      {history > 0 ? (
        <ActivityPanel
          key={history}
          open={historyOpen}
          onOpenChange={setHistoryOpen}
          projectId={current.projectId}
          item={{ id: current.id, title: current.title }}
        />
      ) : null}
    </>
  );
}

/** "today", "tomorrow", "24 Dec" after "Planned". */
const plannedWord = (when: string) =>
  when === "Today" || when === "Tomorrow" ? when.toLowerCase() : when;

/**
 * Under the name (the calm Clients, owner 23 Dec 2026): how late it is and its planned date, or that it
 * has none; a finished one's state, the day it was planned for and who said so; then where it was carried from and, opened from outside
 * its project (Today, a client's Work, All deliverables), the project. v2.0 X1: a held project's deliverable reads On hold from the first
 * glance, never Open. Spans: the sheet's description is a `<p>`.
 */
function ItemWhen({ item, where }: { item: ItemView; where: string | undefined }) {
  const open = item.state === "open";
  const chip = item.onHold ? (
    <OnHoldBadge />
  ) : !open ? (
    <StatusBadge status={ITEM_STATUS[item.state]} label={item.stateLabel} />
  ) : item.due.late ? (
    <StatusBadge status="late" tone="danger" label={item.due.late} />
  ) : item.due.when === null ? (
    <StatusBadge status="no_date" tone="attention" label="No date" />
  ) : null;
  // "Planned" stays the word for its date (owner 10 Oct 2026), once it is finished too: was it on time?
  const planned = item.due.when === null ? null : `Planned ${plannedWord(item.due.when)}`;
  const words = [planned, ...item.history, item.carriedFrom, where].filter(Boolean);
  return (
    <span data-slot="item-when" className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {chip}
      {words.length > 0 ? <span>{words.join(" · ")}</span> : null}
    </span>
  );
}
