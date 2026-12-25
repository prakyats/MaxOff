"use client";

import { ListIcon } from "lucide-react";
import { type FormEvent, useId, useState } from "react";

import type { Result, ResultError } from "@/core/errors";
import {
  draftFromRules,
  type ReminderDraft,
  type ReminderRule,
  rulesFromDraft,
} from "@/core/lib/reminder-rules";
import { cn } from "@/core/lib/utils";
import { answered } from "@/core/ui/action/answered";
import { ActionStatus } from "@/core/ui/action/action-status";
import { useAction } from "@/core/ui/action/use-action";
import { ConfirmDialog } from "@/core/ui/composites/confirm-dialog";
import { EmptyState } from "@/core/ui/composites/empty-state";
import { ErrorText } from "@/core/ui/composites/error-text";
import { FormField } from "@/core/ui/composites/form-field";
import {
  ArchivedRow,
  ArchivedSection,
  ListAddButton,
  ListHeading,
  ListRowActions,
} from "@/core/ui/composites/list-rows";
import { ReminderRulesEditor } from "@/core/ui/composites/reminder-rules-editor";
import { CARD_ROW_TITLE, SETTINGS_ROW } from "@/core/ui/composites/row-metrics";
import { UnusedDeleteDialog } from "@/core/ui/composites/unused-delete-dialog";
import { Button } from "@/core/ui/primitives/button";
import { Checkbox } from "@/core/ui/primitives/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/core/ui/primitives/dialog";
import { Input } from "@/core/ui/primitives/input";
import { Label } from "@/core/ui/primitives/label";
import { describeError, toastResult } from "@/core/ui/toast";

import {
  addTaskType,
  deleteTaskType,
  editTaskType,
  moveTaskType,
  setTaskTypeArchived,
  taskTypeUsage,
} from "../actions/task-types";
import { typeDefaultReminders } from "../domain/reminders";
import {
  DEFAULT_TASK_TYPE_COLOR,
  splitTaskTypes,
  TASK_TYPE_COLORS,
  TASK_TYPE_KIND_LABELS,
  TASK_TYPE_KIND_LINES,
  TASK_TYPE_KINDS,
  TASK_TYPE_NAME_MAX,
  taskTypeColorLabel,
  type TaskTypeColor,
  taskTypeLine,
  type TaskTypeSetting,
} from "../domain/task-types";
import type { TaskTypeKind } from "../domain/types";

/**
 * Settings → Task types (4C; PRODUCT §4.6, Kickoff 4 decisions 14, 15): the Owner's list. Add
 * (name and kind, and for an event whether it shows on the calendar and asks for a location),
 * edit, reorder one step at a time, archive and restore, in the list-manager shape (1.4): "Add
 * task type" on the list's heading (C4), and each row's `ListRowActions` (icons from `md` up, one
 * ⋯ sheet on a phone). The kind is fixed
 * once the type exists. Each type carries its tasks' default reminders (5.3), edited in its dialog
 * with the same editor as a task's; "Using the default" there is the organisation's list.
 * Delete (v1.8 V5a 6c) is the Owner's (`canDelete`): only a type nothing ever used goes.
 */
export function TaskTypesManager({
  types,
  orgReminders,
  canDelete = false,
}: {
  types: readonly TaskTypeSetting[];
  /** The Owner's Delete of a type nothing ever used (V5a 6c). */
  canDelete?: boolean;
  /** The organisation's default reminders (Settings → Thresholds), under each type's. */
  orgReminders: readonly ReminderRule[];
}) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<TaskTypeSetting | null>(null);
  const [archiving, setArchiving] = useState<TaskTypeSetting | null>(null);
  const [deleting, setDeleting] = useState<TaskTypeSetting | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const { active, archived } = splitTaskTypes(types);

  async function restore(type: TaskTypeSetting): Promise<void> {
    toastResult(
      await answered(() => setTaskTypeArchived({ taskTypeId: type.id, archived: false })),
      { success: `${type.name} restored` },
    );
  }

  async function run(id: string, call: () => Promise<Result<null>>, success?: string) {
    setBusyId(id);
    toastResult(await answered(call), success ? { success } : undefined);
    setBusyId(null);
  }

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="task-types-heading" className="flex flex-col gap-3">
        <ListHeading
          id="task-types-heading"
          title={`${active.length} ${active.length === 1 ? "task type" : "task types"}`}
          action={
            <ListAddButton onClick={() => setAdding(true)} data-slot="add-task-type">
              Add task type
            </ListAddButton>
          }
        />
        {active.length === 0 ? (
          <EmptyState
            icon={ListIcon}
            title="No task types yet"
            description='Add the first with "Add task type". Types are offered when a task is created.'
          />
        ) : (
          <ul
            data-slot="task-types"
            className="border-border divide-border bg-card shadow-raised divide-y rounded-lg border"
          >
            {active.map((type, index) => (
              <li key={type.id} data-slot="task-type" className={SETTINGS_ROW}>
                <div className={cn("flex min-w-0 flex-col gap-0.5", CARD_ROW_TITLE)}>
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden
                      data-slot="task-type-color"
                      className="size-3 shrink-0 rounded-full"
                      style={{ backgroundColor: type.color }}
                    />
                    <span className="text-name soft:whitespace-normal truncate">{type.name}</span>
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {taskTypeLine(type)} · {taskTypeColorLabel(type.color)}
                  </span>
                </div>
                <ListRowActions
                  name={type.name}
                  kind="Task type"
                  slot="task-type-actions"
                  move={{
                    onMove: (direction) =>
                      void run(type.id, () => moveTaskType({ taskTypeId: type.id, direction })),
                    first: index === 0,
                    last: index === active.length - 1,
                    disabled: busyId !== null,
                  }}
                  edit={{ label: "Edit", onSelect: () => setEditing(type) }}
                  onArchive={() => setArchiving(type)}
                  onDelete={canDelete ? () => setDeleting(type) : undefined}
                />
              </li>
            ))}
          </ul>
        )}
        <ArchivedSection count={archived.length}>
          {archived.map((type) => (
            <ArchivedRow
              key={type.id}
              name={type.name}
              meta={taskTypeLine(type)}
              kind="Task type"
              onRestore={() => void restore(type)}
              onDelete={canDelete ? () => setDeleting(type) : undefined}
            />
          ))}
        </ArchivedSection>
      </section>

      {adding ? (
        <TaskTypeDialog key="add" orgReminders={orgReminders} onClose={() => setAdding(false)} />
      ) : null}
      {editing ? (
        <TaskTypeDialog
          key={editing.id}
          type={editing}
          orgReminders={orgReminders}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {archiving ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) setArchiving(null);
          }}
          title={`Archive ${archiving.name}?`}
          description="It won't be offered again. Tasks that use it keep it."
          confirmLabel={`Archive ${archiving.name}`}
          pendingLabel="Archiving…"
          onConfirm={async () => {
            const { id, name } = archiving;
            toastResult(await setTaskTypeArchived({ taskTypeId: id, archived: true }), {
              success: `${name} archived`,
              undo: () =>
                void answered(() => setTaskTypeArchived({ taskTypeId: id, archived: false })).then(
                  (result) => toastResult(result),
                ),
            });
            setArchiving(null);
          }}
        />
      ) : null}
      {deleting ? (
        <UnusedDeleteDialog
          key={deleting.id}
          kind="task_type"
          name={deleting.name}
          loadUsage={() => taskTypeUsage({ typeId: deleting.id })}
          onOpenChange={(open) => {
            if (!open) setDeleting(null);
          }}
          onConfirm={async () => {
            const { id, name } = deleting;
            toastResult(await deleteTaskType({ typeId: id }), { success: `${name} deleted` });
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * Add or edit one task type. The kind is chosen once (it shapes the task form); an event's two
 * switches stay editable. Mounted fresh per type (`key=` at the call site).
 */
function TaskTypeDialog({
  type,
  orgReminders,
  onClose,
}: {
  type?: TaskTypeSetting;
  orgReminders: readonly ReminderRule[];
  onClose: () => void;
}) {
  const editing = type !== undefined;
  const [name, setName] = useState(type?.name ?? "");
  const [kind, setKind] = useState<TaskTypeKind>(type?.kind ?? "normal");
  const [showsOnCalendar, setShowsOnCalendar] = useState(type?.showsOnCalendar ?? true);
  const [hasLocation, setHasLocation] = useState(type?.hasLocation ?? false);
  // "Takes files" (v5.0 "Has hand-in", owner 25 Nov 2026): every kind, on unless the Owner turns it off.
  const [hasHandin, setHasHandin] = useState(type?.hasHandin ?? true);
  const [color, setColor] = useState<TaskTypeColor>(type?.color ?? DEFAULT_TASK_TYPE_COLOR);
  const colorName = useId();
  const [reminders, setReminders] = useState<ReminderDraft>(() =>
    draftFromRules(type?.defaultReminders ?? []),
  );
  const [remindersBlocked, setRemindersBlocked] = useState(false);
  const [error, setError] = useState<ResultError | null>(null);
  const kindName = useId();
  const action = useAction(
    async () => {
      const defaultReminders = rulesFromDraft(reminders);
      if (defaultReminders === null) {
        setRemindersBlocked(true);
        return;
      }
      const values = {
        showsOnCalendar: kind === "event" && showsOnCalendar,
        hasLocation: kind === "event" && hasLocation,
        hasHandin,
        color,
        defaultReminders,
      };
      const result: Result<unknown> = editing
        ? await editTaskType({ taskTypeId: type.id, name, ...values })
        : await addTaskType({ name, kind, ...values });
      if (result.ok) {
        toastResult(result, { success: editing ? "Task type saved" : "Task type added" });
        onClose();
      } else {
        setError(result.error);
      }
    },
    { creates: !editing },
  );
  const { pending } = action;
  const summary = error && !error.fieldErrors ? describeError(error) : null;
  const remindersError =
    Object.entries(error?.fieldErrors ?? {}).find(([key]) =>
      key.startsWith("defaultReminders"),
    )?.[1]?.[0] ??
    (remindersBlocked && rulesFromDraft(reminders) === null
      ? "Fix the reminders, or use the default."
      : undefined);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    action.run();
  }

  return (
    <Dialog open onOpenChange={(open) => (open || pending ? undefined : onClose())}>
      <DialogContent>
        <form onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${type.name}` : "Add a task type"}</DialogTitle>
            <DialogDescription>
              {editing
                ? `${TASK_TYPE_KIND_LABELS[type.kind]}: the kind stays as it is, since tasks were shaped by it.`
                : "Offered whenever a task is created. The kind decides what the task asks for."}
            </DialogDescription>
          </DialogHeader>
          {summary ? (
            <ErrorText slot="form-alert">{summary.description ?? summary.title}</ErrorText>
          ) : null}
          <FormField label="Name" error={error?.fieldErrors?.name}>
            {(control) => (
              <Input
                {...control}
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={TASK_TYPE_NAME_MAX}
                autoComplete="off"
                required
              />
            )}
          </FormField>
          {editing ? null : (
            <fieldset className="flex min-w-0 flex-col gap-2" data-slot="task-type-kind">
              <legend className="mb-1.5 text-sm font-medium">Kind</legend>
              {TASK_TYPE_KINDS.map((option) => (
                <label
                  key={option}
                  className={cn(
                    "border-border rounded-tile flex min-h-11 cursor-pointer items-start gap-3 border p-3 text-sm",
                    kind === option && "border-foreground",
                  )}
                >
                  <input
                    type="radio"
                    name={kindName}
                    value={option}
                    checked={kind === option}
                    onChange={() => setKind(option)}
                    className="accent-foreground mt-0.5 size-5 shrink-0"
                  />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="font-medium">{TASK_TYPE_KIND_LABELS[option]}</span>
                    <span className="text-muted-foreground">{TASK_TYPE_KIND_LINES[option]}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {kind === "event" ? (
            <div className="flex flex-col gap-1">
              <Label className="flex min-h-11 items-center gap-3">
                <Checkbox
                  checked={showsOnCalendar}
                  onCheckedChange={(next) => setShowsOnCalendar(next === true)}
                />
                <span>Show these tasks on the calendar</span>
              </Label>
              <Label className="flex min-h-11 items-center gap-3">
                <Checkbox
                  checked={hasLocation}
                  onCheckedChange={(next) => setHasLocation(next === true)}
                />
                <span>Ask for a location</span>
              </Label>
            </div>
          ) : null}
          <div className="flex flex-col gap-1" data-slot="task-type-handin">
            <Label className="flex min-h-11 items-center gap-3">
              <Checkbox
                checked={hasHandin}
                onCheckedChange={(next) => setHasHandin(next === true)}
              />
              <span>Takes files</span>
            </Label>
            <span className="text-muted-foreground text-xs">
              Its tasks have a place for photos, videos and files, never required. Turned off,
              nobody can add files or make an upload link. Turn it off for meetings and calls.
            </span>
          </div>
          <fieldset className="flex min-w-0 flex-col gap-2" data-slot="task-type-colors">
            <legend className="mb-1.5 text-sm font-medium">Colour on the calendar</legend>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
              {TASK_TYPE_COLORS.map((option) => (
                <label
                  key={option.value}
                  data-color={option.value}
                  className={cn(
                    "soft:rounded-control flex min-h-11 cursor-pointer items-center justify-center rounded-lg border-2 border-transparent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-offset-2",
                    color === option.value && "border-foreground",
                  )}
                >
                  <input
                    type="radio"
                    name={colorName}
                    value={option.value}
                    checked={color === option.value}
                    onChange={() => setColor(option.value)}
                    className="sr-only"
                    aria-label={option.label}
                  />
                  <span
                    aria-hidden
                    className="size-7 rounded-full"
                    style={{ backgroundColor: option.value }}
                  />
                </label>
              ))}
            </div>
            <span className="text-muted-foreground text-xs">
              {taskTypeColorLabel(color)}: its tasks&apos; strips and blocks on the calendar.
            </span>
          </fieldset>
          <ReminderRulesEditor
            draft={reminders}
            onChange={(next) => {
              setReminders(next);
              setRemindersBlocked(false);
            }}
            fallback={typeDefaultReminders(orgReminders)}
            disabled={pending}
            error={remindersError}
          />
          <ActionStatus action={action} />
          {/* Sticky at every width (owner's re-walk, 19 Dec: "Takes files" made the dialog taller and
              Cancel / Save went under the fold at 656 px): the dialog's own surface, no band. Its
              surface reaches 2 px past its edge (the dialog clips it): at 150 % on Windows the
              footer and the dialog end on a third of a pixel, and a 1 px line of the colour dots
              painted below Cancel and Save where the two rounded apart (the Owner's re-check). */}
          <DialogFooter className="md:bg-popover after:bg-popover sticky bottom-[calc(-1rem-var(--app-safe-bottom))] z-10 after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-0.5 after:content-[''] md:bottom-[calc(-1*var(--dialog-p))] md:py-2">
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              disabled={pending}
              data-dismiss=""
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              type="submit"
              pending={pending}
              pendingLabel={editing ? "Saving…" : "Adding…"}
            >
              {editing ? "Save" : "Add task type"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
