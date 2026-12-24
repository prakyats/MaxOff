"use client";

import { CheckIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { ok, type Result } from "@/core/errors/result";
import type { StageGroup } from "@/core/lib/stage-groups";
import { cn } from "@/core/lib/utils";
import { businessDateProblem } from "@/core/time/business-date";
import { ActionStatus } from "@/core/ui/action/action-status";
import { useAction } from "@/core/ui/action/use-action";
import { ErrorText } from "@/core/ui/composites/error-text";
import { FormField } from "@/core/ui/composites/form-field";
import { useCloseAndLook } from "@/core/ui/composites/leave-question";
import { Button } from "@/core/ui/primitives/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/core/ui/primitives/dialog";
import { Input } from "@/core/ui/primitives/input";
import { DateInput } from "@/core/ui/primitives/date-time-input";
import type { StagePresetOption } from "@/core/ui/stage-groups/editing";
import { StageGroupsEditor } from "@/core/ui/stage-groups/stage-groups-editor";
import { describeError } from "@/core/ui/toast";

import { addGroupsToItems, planItems, renameItems, shiftItems } from "../actions/bulk";
import { renamePreview, shiftDays, shiftWords } from "../domain/bulk";
import { itemCount } from "../domain/items";
import { scheduleDay } from "../domain/schedule";
import { ITEM_TITLE_MAX } from "../domain/schemas";

export type BulkEditKind = "plan" | "shift" | "groups" | "rename";

const TITLES: Record<BulkEditKind, string> = {
  plan: "Set planned date",
  shift: "Move planned dates",
  groups: "Add a stage group",
  rename: "Rename deliverables",
};

/** "Reel 1, Reel 2 and 3 more". */
function namesLine(items: readonly { title: string }[]): string {
  const shown = items.slice(0, 2).map((item) => item.title);
  const more = items.length - shown.length;
  return more > 0 ? `${shown.join(", ")} and ${more} more` : shown.join(" and ");
}

/**
 * One bulk edit on the selected open deliverables (ROADMAP 6b.16 (e)), a layer of its own (a
 * bottom sheet on a phone; back closes it, then Select mode, §14.2 a): **Set planned date**,
 * **Move planned dates** by N days earlier or later (one without a date stays so), **Add a stage
 * group** (typed or from a preset, `StageGroupsEditor`) and **Rename** by a pattern ("Reel {n}",
 * numbered in the list's order, with a live preview of every new name). Each is one call: the
 * whole selection changes or none does, and the message names the deliverable that stopped it.
 */
export function BulkEditSheet({
  kind,
  items,
  presets,
  onClose,
}: {
  kind: BulkEditKind | null;
  /** The selected open deliverables, in the list's order. */
  items: readonly { id: string; title: string }[];
  presets: readonly StagePresetOption[];
  onClose: () => void;
}) {
  const sending = useRef(false);
  const onSending = useCallback((now: boolean) => {
    sending.current = now;
  }, []);
  const [unanswered, setUnanswered] = useState(false);
  // Moved by days a second time, a deliverable is planned a week off: after a lost answer the list is
  // read again, so it shows what there is before anybody tries once more (v7.0).
  const closeAndLook = useCloseAndLook(onClose, unanswered);
  const leave = () => {
    if (!sending.current) closeAndLook();
  };
  return (
    <Dialog open={kind !== null} onOpenChange={(open) => (open ? null : leave())}>
      <DialogContent data-slot="bulk-edit-sheet">
        {kind ? (
          // Keyed by kind: each edit starts empty.
          <BulkEditForm
            key={kind}
            kind={kind}
            items={items}
            presets={presets}
            onSaved={onClose}
            onLeave={leave}
            onSending={onSending}
            onUnanswered={setUnanswered}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** An action's answer, with what it did said in words. */
async function inWords<T>(
  answer: Promise<Result<T>>,
  words: (data: T) => string,
): Promise<Result<string>> {
  const result = await answer;
  return result.ok ? ok(words(result.data)) : result;
}

function BulkEditForm({
  kind,
  items,
  presets,
  onSaved,
  onLeave,
  onSending,
  onUnanswered,
}: {
  kind: BulkEditKind;
  items: readonly { id: string; title: string }[];
  presets: readonly StagePresetOption[];
  onSaved: () => void;
  onLeave: () => void;
  onSending: (sending: boolean) => void;
  onUnanswered: (unanswered: boolean) => void;
}) {
  const [date, setDate] = useState("");
  const [days, setDays] = useState("1");
  const [later, setLater] = useState(true);
  const [groups, setGroups] = useState<StageGroup[]>([]);
  const [pattern, setPattern] = useState("");
  const [start, setStart] = useState("1");
  const [error, setError] = useState<string | null>(null);
  const itemIds = items.map((item) => item.id);
  const count = itemCount(items.length);
  const startNumber = Number(start);
  const preview = renamePreview(pattern, items, startNumber);

  /** What to fix first, in words. */
  function problem(): string | null {
    if (kind === "plan") return businessDateProblem(date, "Pick a date.");
    if (kind === "shift") {
      const shift = shiftDays(days);
      return shift.ok ? null : shift.issue;
    }
    if (kind === "groups") {
      if (groups.length === 0) return "Add a group with at least one stage.";
      return groups.some((group) => group.label === null) ? "Name each group you add." : null;
    }
    return preview.ok ? null : preview.issue;
  }

  const action = useAction(
    // Read from the form when it runs, so a Retry sends what is on the screen now.
    async () => {
      const wrong = problem();
      if (wrong) return setError(wrong);
      const request = (): Promise<Result<string>> => {
        if (kind === "plan") {
          return inWords(
            planItems({ itemIds, plannedDate: date }),
            ({ count: changed }) => `Planned ${itemCount(changed)} for ${scheduleDay(date)}`,
          );
        }
        if (kind === "shift") {
          const shift = shiftDays(days);
          const signed = shift.ok ? (later ? shift.days : -shift.days) : 0;
          return inWords(shiftItems({ itemIds, days: signed }), ({ count: moved }) =>
            shiftWords(moved, signed),
          );
        }
        if (kind === "groups") {
          return inWords(
            addGroupsToItems({ itemIds, groups }),
            ({ count: changed }) =>
              `${groups.length === 1 ? groups[0]?.label : `${groups.length} groups`} added to ${itemCount(changed)}`,
          );
        }
        return inWords(
          renameItems({ itemIds, pattern, start: startNumber }),
          ({ count: renamed }) => `Renamed ${itemCount(renamed)}`,
        );
      };
      const result = await request();
      if (!result.ok) {
        const { title, description } = describeError(result.error);
        setError(description ?? title);
        return result;
      }
      toast.success(result.data);
      onSaved();
      return result;
    },
    // A date is the same date however often it is sent. Moved by days, renamed from its own title or
    // given a group a second time, a deliverable would change twice: no Retry after a lost reply.
    { creates: kind !== "plan", onSending },
  );
  const { pending, unanswered } = action;
  useEffect(() => {
    onUnanswered(unanswered);
    return () => onUnanswered(false);
  }, [onUnanswered, unanswered]);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Checked first, so a missing date never shows the button working.
    const wrong = problem();
    setError(wrong);
    if (!wrong) action.run();
  }

  const commit: Record<BulkEditKind, string> = {
    plan: `Plan ${count}`,
    shift: `Move ${count}`,
    groups: `Add to ${count}`,
    rename: `Rename ${count}`,
  };

  return (
    <form onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{TITLES[kind]}</DialogTitle>
        <DialogDescription>
          {count}: {namesLine(items)}.
        </DialogDescription>
      </DialogHeader>
      {error ? <ErrorText slot="form-alert">{error}</ErrorText> : null}
      {kind === "plan" ? (
        <FormField label="Planned date" hint="Every selected deliverable is planned for it.">
          {(control) => (
            <DateInput
              {...control}
              value={date}
              onChange={(event) => setDate(event.target.value)}
              required
            />
          )}
        </FormField>
      ) : null}
      {kind === "shift" ? (
        <>
          <FormField label="By how many days" hint="One without a planned date stays as it is.">
            {(control) => (
              <Input
                {...control}
                type="number"
                inputMode="numeric"
                min={1}
                max={365}
                value={days}
                onChange={(event) => setDays(event.target.value)}
              />
            )}
          </FormField>
          <div role="group" aria-label="Which way" className="flex gap-2" data-slot="shift-way">
            {[
              { value: false, label: "Earlier" },
              { value: true, label: "Later" },
            ].map((way) => (
              <Button
                key={way.label}
                type="button"
                // A choice, not a commit: never solid beside the red one (§14.1).
                variant="secondary"
                aria-pressed={later === way.value}
                className={cn(
                  "flex-1",
                  later === way.value && "border-foreground text-foreground font-semibold",
                )}
                onClick={() => setLater(way.value)}
              >
                {later === way.value ? <CheckIcon aria-hidden /> : null}
                {way.label}
              </Button>
            ))}
          </div>
        </>
      ) : null}
      {kind === "groups" ? (
        <StageGroupsEditor
          value={groups}
          onChange={setGroups}
          presets={presets}
          label="Groups to add"
          disabled={pending}
        />
      ) : null}
      {kind === "rename" ? (
        <>
          <FormField
            label="New name"
            hint="{n} numbers them in the list's order; {title} keeps the current name."
          >
            {(control) => (
              <Input
                {...control}
                value={pattern}
                maxLength={ITEM_TITLE_MAX}
                autoComplete="off"
                placeholder="Name {n}"
                onChange={(event) => setPattern(event.target.value)}
                required
              />
            )}
          </FormField>
          <FormField label="Start at">
            {(control) => (
              <Input
                {...control}
                type="number"
                inputMode="numeric"
                min={0}
                max={9999}
                value={start}
                onChange={(event) => setStart(event.target.value)}
              />
            )}
          </FormField>
          <section
            aria-label="New names"
            data-slot="rename-preview"
            className="flex flex-col gap-1"
          >
            <p className="text-muted-foreground text-xs">Preview</p>
            {pattern.trim() === "" ? (
              <p className="text-muted-foreground text-sm">Type a name to see the new names.</p>
            ) : preview.ok ? (
              <ul className="border-border divide-border divide-y rounded-lg border text-sm">
                {preview.rows.map((row) => (
                  <li
                    key={row.id}
                    data-slot="rename-preview-row"
                    className="flex min-w-0 flex-wrap items-baseline gap-x-2 px-3 py-2"
                  >
                    <span className="text-muted-foreground min-w-0 break-words">{row.from}</span>
                    <span aria-hidden className="text-muted-foreground">
                      →
                    </span>
                    <span
                      className={cn(
                        "min-w-0 font-medium break-words",
                        row.to === row.from && "text-muted-foreground",
                      )}
                    >
                      {row.to}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <ErrorText>{preview.issue}</ErrorText>
            )}
          </section>
        </>
      ) : null}
      <ActionStatus action={action} />
      <DialogFooter>
        <Button
          type="button"
          variant="secondary"
          onClick={onLeave}
          disabled={pending}
          data-dismiss=""
        >
          Cancel
        </Button>
        <Button
          type="submit"
          variant="primary"
          pending={pending}
          pendingLabel="Saving…"
          data-slot="bulk-edit-commit"
        >
          {commit[kind]}
        </Button>
      </DialogFooter>
    </form>
  );
}
