"use client";

import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import type { Result, ResultError } from "@/core/errors/result";
import { expandQuantity, QUANTITY_MAX } from "@/core/lib/stage-groups";
import { answered } from "@/core/ui/action/answered";
import { mayBeSaved, NETWORK_ERROR_CREATE_MESSAGE } from "@/core/ui/action/network-error";
import { ConfirmDialog } from "@/core/ui/composites/confirm-dialog";
import { LeaveQuestion, useLook } from "@/core/ui/composites/leave-question";
import { ErrorText } from "@/core/ui/composites/error-text";
import { ReviewSheet } from "@/core/ui/composites/review-sheet";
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
import { moveItem } from "@/core/ui/reorder/reorder-math";
import { DragHandle, ReorderItem, ReorderList } from "@/core/ui/reorder/reorder";
import { useReorder } from "@/core/ui/reorder/use-reorder";
import { describeError, toastResult } from "@/core/ui/toast";

import { movedKey, movedPosition } from "../domain/positions";

export type ListRow = { id: string; name: string; position: string };

/** "Also add ‹title› to ‹period›?" words (`domain/periods.ts` `alsoAddCopy`, v1.9 W1). */
export type AlsoAddWords = {
  question: string;
  detail: string;
  addToo: string;
  listOnly: string;
  addedBoth: string;
  addedListOnly: string;
};

/**
 * The deliverables list's "Also add ‹title› to ‹period›?" (v1.9 W1): asked before an add while the
 * running cycle can take it (`words` null: added from the next period, no question).
 */
export type AlsoAdd = {
  /** The words for a name (or the typed base of "Name × N") and how many lines. */
  words: (name: string, count: number) => AlsoAddWords | null;
  /** **Add to ‹period› too**: the line and the running cycle's deliverable, one transaction. */
  onAddToo: (name: string) => Promise<Result<unknown>>;
};

/** A name sent and not yet in the server's list: drawn at once, faded (the 7B rework's flake). */
type PendingAdd = { key: number; name: string; before: number };

/** How many rows carry `name` (an item list may hold the same title twice). */
function countNamed(rows: readonly ListRow[], name: string): number {
  return rows.filter((row) => row.name === name).length;
}

/** What a refusal says under the field or in the toast: a field's own message first (zod's). */
function refusalText(error: ResultError): { title: string; description?: string } {
  const field = Object.values(error.fieldErrors ?? {}).flat()[0];
  return field ? { title: describeError(error).title, description: field } : describeError(error);
}

/**
 * A list of names edited in a sheet (7.3; WORKFLOWS §5.4 items 8, 9; amendment D2): a project's
 * default stages, its item list, one item's own stages or one list line's stages. Add, rename,
 * move up or down, remove (a removed stage is archived, its tick kept in the history; a removed
 * line of the item list never touches an existing cycle). Each change is one transition function,
 * applied at once; the server's list comes back after it. Back closes the sheet (§14.2 a); the
 * removal's confirmation closes first. A name typed and not yet added or renamed is not lost
 * silently: back asks "Discard what you typed?", and back on that keeps editing (§14.2 f). A
 * stage list is `unique`: a name the list already has (ignoring case) is refused before it is
 * sent, as the database refuses it (the 7B rework's review, S3). **An add shows at once:** the
 * name joins the list, faded and inert, the moment it is sent, and gives way to the server's row
 * when the refreshed list carries it (a refused add, or one that never got an answer, takes it
 * back and returns the name to the field with the reason under it). The server's list follows the action's whole re-render, which on a busy server or a
 * slow phone took seconds (and longer when a live refresh of the same screen ran first).
 */
export function ListEditorSheet({
  open,
  onOpenChange,
  title,
  description,
  noun,
  removeDescription,
  rows,
  rowAction,
  unique = false,
  quantity = false,
  max,
  maxLength,
  onAdd,
  addedMessage,
  alsoAdd,
  onRename,
  onMove,
  onRemove,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  /** "stage" / "item": "Remove the stage Edit?". */
  noun: string;
  /** What a removal does, in the confirmation ("It leaves this item; …"). */
  removeDescription: string;
  rows: readonly ListRow[];
  /** One more control per row, after Remove (the item list's "Stages" for a line, amendment D2). */
  rowAction?: ((row: ListRow) => React.ReactNode) | undefined;
  /** Each name once, ignoring case (a stage list). */
  unique?: boolean;
  /** "Name × N" adds Name 1 … Name N (6b.16 (b): the deliverables list). */
  quantity?: boolean;
  max: number;
  maxLength: number;
  onAdd: (name: string) => Promise<Result<unknown>>;
  /** The toast once an add is saved ("Reel 4 added from November 2026"); none without it. */
  addedMessage?: ((name: string) => string) | undefined;
  /** v1.9 W1: ask "Also add ‹title› to ‹period›?" before each add (the deliverables list). */
  alsoAdd?: AlsoAdd | undefined;
  onRename: (id: string, name: string) => Promise<Result<unknown>>;
  onMove: (id: string, position: string) => Promise<Result<unknown>>;
  onRemove: (id: string) => Promise<Result<unknown>>;
}) {
  const [adding, setAdding] = useState("");
  const [times, setTimes] = useState("1");
  const [addError, setAddError] = useState<string | null>(null);
  const [names, setNames] = useState<Readonly<Record<string, string>>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [removing, setRemoving] = useState<ListRow | null>(null);
  const [pending, setPending] = useState<readonly PendingAdd[]>([]);
  const nextKey = useRef(0);
  // Sent names the server's list does not carry yet; one it carries gives way to its row.
  const shown = pending.filter((add) => countNamed(rows, add.name) <= add.before);
  if (shown.length !== pending.length) setPending(shown);
  const [asking, setAsking] = useState(false);
  // A change here got no answer: it may be saved (`mayBeSaved`), and one more add would be a second line.
  const [unanswered, setUnanswered] = useState(false);
  const look = useLook();
  // "Also add ‹title› to ‹period›?" (v1.9 W1): the add waiting for its answer, the name still in
  // the field (back or ✕ on the question sends nothing).
  const [alsoAsk, setAlsoAsk] = useState<{
    typed: string;
    count: number;
    words: AlsoAddWords;
  } | null>(null);
  // Set while the sheet hands over to "Discard?": the rename a closing field's blur would send
  // waits for the answer instead.
  const holding = useRef(false);
  /** The row whose new name is on its way. */
  const renaming = useRef<string | null>(null);
  const dirty =
    adding.trim() !== "" ||
    rows.some((row) => names[row.id] !== undefined && names[row.id]?.trim() !== row.name);

  /** The refusal for a name another row has, when the list is `unique`. */
  function taken(name: string, except: string | null): string | null {
    if (!unique) return null;
    const key = name.trim().toLowerCase();
    const other =
      rows.find((row) => row.id !== except && row.name.trim().toLowerCase() === key)?.name ??
      pending.find((add) => add.name.toLowerCase() === key)?.name;
    return other ? `This list already has a ${noun} called ${other}.` : null;
  }

  function requestClose(next: boolean) {
    if (!next && (dirty || unanswered) && busy === null) {
      holding.current = true;
      setAsking(true);
      return;
    }
    onOpenChange(next);
  }

  function keepEditing() {
    holding.current = false;
    setAsking(false);
  }

  async function add(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clash = taken(adding, null);
    if (clash) {
      setAddError(clash);
      return;
    }
    const typed = adding.trim();
    const count = quantity ? Number(times) : 1;
    if (!Number.isInteger(count) || count < 1 || count > QUANTITY_MAX) {
      setAddError(`Add between 1 and ${QUANTITY_MAX} at a time.`);
      return;
    }
    if (rows.length + pending.length + count > max) {
      setAddError(`At most ${max}.`);
      return;
    }
    const words = alsoAdd?.words(typed, count) ?? null;
    if (alsoAdd && words) {
      setAddError(null);
      setAlsoAsk({ typed, count, words });
      return;
    }
    await send(typed, count, onAdd, addedMessage ? (label) => addedMessage(label) : undefined);
  }

  /**
   * Sends the add ("Name × N" one call per name), drawing each name at once, faded; `added` words
   * the one toast for what was saved.
   */
  async function send(
    typed: string,
    count: number,
    addOne: (name: string) => Promise<Result<unknown>>,
    /** The toast's words for what was saved: the one name, or "3 deliverables", and how many. */
    added: ((label: string, saved: number) => string) | undefined,
  ) {
    // "Name × N" is Name 1 … Name N, one add each (one audit entry each).
    const adds: PendingAdd[] = expandQuantity(typed, count).map((name) => ({
      key: nextKey.current++,
      name,
      before: countNamed(rows, name),
    }));
    setBusy("add");
    setPending((current) => [...current, ...adds]);
    setAdding("");
    setTimes("1");
    setAddError(null);
    // A refused or failed add takes its faded row (and the ones after it) back and returns the
    // name to the field.
    const takeBack = (from: number, message: string) => {
      const gone = new Set(adds.slice(from).map((add) => add.key));
      setPending((current) => current.filter((other) => !gone.has(other.key)));
      setAdding((current) => (current === "" ? typed : current));
      setAddError(message);
    };
    let saved = 0;
    for (const [index, add] of adds.entries()) {
      // After a lost connection the add may or may not have landed: the list is read again, and shows it.
      const result = await answered(() => addOne(add.name), NETWORK_ERROR_CREATE_MESSAGE);
      setUnanswered((before) => mayBeSaved(result, before));
      if (mayBeSaved(result, false)) look();
      if (!result.ok) {
        const { title: heading, description: detail } = refusalText(result.error);
        takeBack(index, detail ?? heading);
        break;
      }
      saved += 1;
    }
    // One toast for the whole add: "Name added from …", or "3 deliverables added from …".
    if (added && saved > 0) {
      toast.success(added(saved === 1 ? (adds[0]?.name ?? typed) : `${saved} ${noun}s`, saved));
    }
    setBusy(null);
  }

  /** The answer to "Also add ‹title› to ‹period›?": both rows, or the line from the next period. */
  function answer(both: boolean) {
    if (!alsoAsk || !alsoAdd) return;
    const { typed, count } = alsoAsk;
    setAlsoAsk(null);
    const toastWords = (label: string, saved: number) => {
      const words = alsoAdd.words(saved === 1 ? label : typed, saved);
      return (both ? words?.addedBoth : words?.addedListOnly) ?? label;
    };
    void send(typed, count, both ? alsoAdd.onAddToo : onAdd, toastWords);
  }

  async function rename(row: ListRow) {
    // Enter saves and greys the field, and a greyed field loses the focus, which would save it again.
    if (holding.current || renaming.current === row.id) return;
    const name = names[row.id];
    if (name === undefined || name.trim() === row.name) return;
    const clash = taken(name, row.id);
    if (clash) {
      toast.error("That name is taken", { description: clash });
      return;
    }
    setBusy(row.id);
    renaming.current = row.id;
    const result = await answered(() => onRename(row.id, name));
    renaming.current = null;
    setUnanswered((before) => mayBeSaved(result, before));
    if (mayBeSaved(result, false)) look();
    if (result.ok) {
      toast.success("Renamed");
    } else {
      const { title: heading, description: detail } = refusalText(result.error);
      toast.error(heading, detail ? { description: detail } : undefined);
    }
    setNames((current) => {
      const next = { ...current };
      delete next[row.id];
      return next;
    });
    setBusy(null);
  }

  async function move(index: number, direction: "up" | "down") {
    const row = rows[index];
    const position = movedPosition(rows, index, direction);
    if (!row || position === null) return;
    setBusy(row.id);
    toastResult(await answered(() => onMove(row.id, position)));
    setBusy(null);
  }

  // Drag by the handle (6b.18): the row takes a key between its new neighbours.
  const reorder = useReorder({
    count: rows.length,
    labelOf: (index) => rows[index]?.name ?? "the row",
    onMove: (from, to) => {
      const row = rows[from];
      if (!row || from === to) return;
      const position = movedKey(
        moveItem(rows, from, to).map((other) => other.position),
        to,
      );
      setBusy(row.id);
      void answered(() => onMove(row.id, position)).then((result) => {
        toastResult(result);
        setBusy(null);
      });
    },
    disabled: busy !== null,
  });

  return (
    <>
      <ReviewSheet
        open={open && !asking}
        onOpenChange={requestClose}
        title={title}
        description={description}
      >
        <div className="flex flex-col gap-3" data-slot="list-editor">
          {rows.length + shown.length === 0 ? (
            <p className="text-muted-foreground">None yet.</p>
          ) : (
            <ReorderList
              reorder={reorder}
              label={title}
              className="border-border divide-border divide-y rounded-lg border"
            >
              {rows.map((row, index) => (
                <ReorderItem
                  key={row.id}
                  reorder={reorder}
                  index={index}
                  data-slot="list-editor-row"
                  className="flex items-center gap-1 p-1"
                >
                  <DragHandle reorder={reorder} index={index} />
                  <Input
                    aria-label={`Name of ${row.name}`}
                    value={names[row.id] ?? row.name}
                    maxLength={maxLength}
                    disabled={busy === row.id}
                    onChange={(event) =>
                      setNames((current) => ({ ...current, [row.id]: event.target.value }))
                    }
                    onBlur={() => void rename(row)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void rename(row);
                      }
                    }}
                    className="min-w-0 flex-1"
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Move ${row.name} up`}
                    disabled={index === 0 || busy !== null}
                    onClick={() => void move(index, "up")}
                  >
                    <ArrowUpIcon aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Move ${row.name} down`}
                    disabled={index === rows.length - 1 || busy !== null}
                    onClick={() => void move(index, "down")}
                  >
                    <ArrowDownIcon aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${row.name}`}
                    disabled={busy !== null}
                    onClick={() => setRemoving(row)}
                  >
                    <Trash2Icon aria-hidden />
                  </Button>
                  {rowAction ? rowAction(row) : null}
                </ReorderItem>
              ))}
              {shown.map((add) => (
                <li
                  key={`pending-${add.key}`}
                  data-slot="list-editor-row"
                  data-pending=""
                  className="flex items-center gap-1 p-1 opacity-60"
                >
                  <Input
                    aria-label={`Name of ${add.name}`}
                    value={add.name}
                    disabled
                    readOnly
                    className="min-w-0 flex-1"
                  />
                </li>
              ))}
            </ReorderList>
          )}
          {rows.length + shown.length < max ? (
            <form onSubmit={add} noValidate className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <Input
                  aria-label={`New ${noun}`}
                  placeholder={`Add a ${noun}`}
                  value={adding}
                  maxLength={maxLength}
                  onChange={(event) => setAdding(event.target.value)}
                  className="min-w-0 flex-1"
                />
                {quantity ? (
                  <>
                    <span aria-hidden className="text-muted-foreground text-sm">
                      ×
                    </span>
                    <Input
                      aria-label="How many"
                      data-slot="list-editor-quantity"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={QUANTITY_MAX}
                      value={times}
                      onChange={(event) => setTimes(event.target.value)}
                      className="w-18 shrink-0"
                    />
                  </>
                ) : null}
                <Button
                  type="submit"
                  variant="secondary"
                  pending={busy === "add"}
                  pendingLabel="Adding…"
                  disabled={!adding.trim()}
                >
                  <PlusIcon aria-hidden />
                  Add
                </Button>
              </div>
              {addError ? <ErrorText>{addError}</ErrorText> : null}
            </form>
          ) : (
            <p className="text-muted-foreground text-xs">At most {max}.</p>
          )}
        </div>
      </ReviewSheet>
      <Dialog open={alsoAsk !== null} onOpenChange={(next) => (next ? null : setAlsoAsk(null))}>
        <DialogContent data-slot="also-add-dialog">
          <DialogHeader>
            <DialogTitle>{alsoAsk?.words.question}</DialogTitle>
            <DialogDescription>{alsoAsk?.words.detail}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            {/* "From ‹next period›" adds the line alone, as before; Add too is the layer's
                one neutral solid commit, the default (WORKFLOWS §5.3, ADR-0015). */}
            <Button
              type="button"
              variant="secondary"
              data-slot="also-add-list-only"
              onClick={() => answer(false)}
            >
              {alsoAsk?.words.listOnly}
            </Button>
            {/* The question closes at once; the list's Add shows the work ("Adding…", faded rows):
                pending: none. */}
            <Button
              type="button"
              variant="primary"
              data-slot="also-add-both"
              onClick={() => answer(true)}
            >
              {alsoAsk?.words.addToo}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <LeaveQuestion
        open={asking}
        onKeep={keepEditing}
        onLeave={() => {
          setAdding("");
          setAddError(null);
          setNames({});
          setUnanswered(false);
          keepEditing();
          onOpenChange(false);
        }}
        unanswered={unanswered}
        sendAgain={false}
        title="Discard what you typed?"
        description={`The ${noun}s stay as they are.`}
        confirmLabel="Discard changes"
      />
      <ConfirmDialog
        destructive
        open={removing !== null}
        onOpenChange={(next) => (next ? null : setRemoving(null))}
        title={removing ? `Remove the ${noun} ${removing.name}?` : ""}
        description={removeDescription}
        confirmLabel={`Remove ${noun}`}
        onConfirm={async () => {
          if (!removing) return;
          const done = toastResult(await onRemove(removing.id), { success: "Removed" });
          if (done) setRemoving(null);
          return done;
        }}
      />
    </>
  );
}
