"use client";

import { ExternalLinkIcon, PencilIcon, PlusIcon } from "lucide-react";
import { type ComponentProps, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";

import type { Result } from "@/core/errors/result";
import { cn } from "@/core/lib/utils";
import { mayBeSaved } from "@/core/ui/action/network-error";
import { isNetworkError } from "@/core/ui/action/stale-deploy";
import { ConfirmDialog } from "@/core/ui/composites/confirm-dialog";
import { ErrorText } from "@/core/ui/composites/error-text";
import { FormField } from "@/core/ui/composites/form-field";
import { mayBeSavedWords, useLook } from "@/core/ui/composites/leave-question";
import { SectionCard, SectionHeading } from "@/core/ui/composites/page-section";
import { StickyActions } from "@/core/ui/composites/sticky-actions";
import { type ChangeSubject, describeChange, diffFields } from "@/core/ui/edit/changes";
import { claimEditor, releaseEditor, useActiveEditor } from "@/core/ui/edit/active-editor";
import { useEditRequest } from "@/core/ui/edit/edit-requests";
import { useLeaveGuard } from "@/core/ui/edit/use-leave-guard";
import { isComposing } from "@/core/ui/keyboard/keys";
import { useFinePointer } from "@/core/ui/keyboard/pointer";
import { closeOverlaysThen, useOverlayHistory } from "@/core/ui/overlay/overlay-history";
import { Button } from "@/core/ui/primitives/button";
import { Input } from "@/core/ui/primitives/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/core/ui/primitives/select";
import { Textarea } from "@/core/ui/primitives/textarea";
import { describeError } from "@/core/ui/toast";

export interface EditableOption {
  value: string;
  label: string;
}

export interface EditableField<K extends string> {
  name: K;
  label: string;
  /** How the field reads in the confirmation: "Your **phone number** will change …". */
  noun: string;
  /** The saved value; `null` or "" shows `emptyLabel`. A select holds the option's `value`. */
  value: string | null;
  emptyLabel?: string;
  hint?: string;
  /**
   * The control (3.4): a one-line `Input` (typed through `input.type`: email, tel, url, date,
   * number…), a `textarea`, or a `select` of `options` (read mode and the confirmation show the
   * option's label, never its value).
   */
  kind?: "text" | "textarea" | "select";
  options?: readonly EditableOption[];
  /** A select that may be left empty offers this choice (value ""), e.g. "None". */
  noneLabel?: string;
  /** Lines a textarea opens with. */
  rows?: number;
  /**
   * How read mode shows the value: plain text (default), `multiline` (line breaks kept), a
   * `link` that opens in a new tab, or an `email` or `tel` link. (A brand's colours are a
   * structured `extra`, not a display of a string: `modules/clients` `BrandRecord`.)
   */
  display?: "text" | "multiline" | "link" | "email" | "tel";
  /**
   * Left out of read mode (still edited): a value the record's `header` already shows, such as
   * Me's name in its identity block (V5b, the Me restructure).
   */
  hideInRead?: boolean;
  input?: Pick<
    ComponentProps<typeof Input>,
    "type" | "autoComplete" | "inputMode" | "maxLength" | "required" | "placeholder"
  >;
}

/**
 * A part of the record that is not a string field (3.4): a record's custom fields. It brings
 * its own controls and its own sentences for the confirmation; the record keeps one draft, one
 * Save and one "Discard changes?" for everything. `changes` names each difference as a full line
 * ("Sharma Weddings' Industry will change from A to B.") and returns none when nothing changed.
 */
export interface EditableExtra<V> {
  value: V;
  changes: (before: V, after: V) => string[];
  edit: (props: {
    value: V;
    onChange: (next: V) => void;
    errors: Record<string, string[]>;
  }) => ReactNode;
  read: (value: V) => ReactNode;
  /**
   * The server's field-error keys this part shows itself (under its own rows); any other key a
   * record does not show goes above the fields. Default: `customFields.*`.
   */
  owns?: (key: string) => boolean;
  /** Shown before the string fields instead of after them (a brand's colours and fonts). */
  first?: boolean;
}

type Mode = "read" | "edit" | "confirm" | "discard";

/** Scrolled to, a record stops under the phone's title bar and the laptop's top bar. */
const BELOW_BAR =
  "scroll-mt-[calc(var(--app-safe-top)+2.75rem+1px+1rem)] md:scroll-mt-[calc(var(--app-top-bar-h)+1rem)]";

/**
 * The edit pattern (ARCHITECTURE §14.1, task 2.9): **read-only by default, explicit Edit,
 * explicit Save, confirm what changed, guard unsaved work.** Built once, copied everywhere a
 * record is edited (/me, a person's profile, a client, a contact, a brand).
 *
 * - **Read:** the values as plain text (a link, a phone where `display` says so) and
 *   a pencil **Edit**; with `canEdit` false, just the values.
 * - **Edit:** the fields (a typed input, a textarea or a select, 3.4) and any `extra` part (a
 *   record's custom fields), and Cancel and Save in a sticky bar; Save stays disabled until a
 *   value really differs from what was there when Edit was tapped (the baseline is taken then,
 *   so a refresh on return cannot move it).
 * - **Save** opens a confirmation that names each change ("Your name will change from X to
 *   Y"; a select by its label); confirming runs `onSave`. Success returns to read mode with
 *   "Saved"; field errors land under their fields, in edit mode.
 * - **Leaving with unsaved changes asks "Discard changes?"**: Cancel, the back gesture (edit mode
 *   is a history layer, §14.2 a and f), any in-app link, Log out and a reload (`useLeaveGuard`).
 *   Back with nothing changed simply leaves edit mode.
 * - **Edit from elsewhere** (a header ⋯ menu, 3.4): `requestEdit(editKey)`.
 * - **As a section of a page** (`look="section"`, the calm Clients, 23 Dec 2026): the heading stands on
 *   the page with a quiet Edit beside it, as every other section's (`SectionHeading`), and what is
 *   filled in under it in one card: `read`, or the values in two columns (`RecordCells`). Nothing
 *   filled in: `empty`, in muted words. The empty fields are one line, "Add details · 3 not added"
 *   (`missing`). Everything else above is the same.
 *
 * Every way out of edit mode backs out the layer's history entry (`closeOverlaysThen`), so a save
 * or a cancel never leaves a back press that lands on the same page.
 */
export function EditableRecord<K extends string, V = undefined>({
  title,
  subject,
  fields,
  extra,
  onSave,
  confirmation,
  savedMessage,
  editLabel = "Edit",
  canEdit = true,
  editKey,
  header,
  look = "card",
  slot = "editable-record",
  read,
  empty,
  missing = 0,
  summary,
}: {
  /** A section of the page rather than a block inside a card of its caller's. */
  look?: "card" | "section";
  slot?: string;
  /** `look="section"`: what the card holds while reading, in place of the values. */
  read?: ReactNode;
  /** `look="section"`: said when nothing is filled in; the caller decides that. */
  empty?: string | undefined;
  /**
   * `look="section"`: how many fields are empty (L6, UX review 2026-10-21). They fold into one "Add
   * details · 3 not added", which opens Edit, or the count alone for a viewer who may not edit.
   */
  missing?: number;
  /**
   * What the record says, drawn by the caller with the Edit button where it belongs (a person's details card,
   * owner 23 Dec 2026), in place of the title and the fields' values. It stays while the form is open: the form
   * is under it, and on a phone above it, where Edit was tapped.
   */
  summary?: (edit: ReactNode) => ReactNode;
  /**
   * Drawn in place of the title (V5b, the Me restructure): an identity block with the Edit button
   * beside it. The title stays the section's accessible name. Without it, the title heading.
   */
  header?: ReactNode;
  title: string;
  subject: ChangeSubject;
  fields: readonly EditableField<K>[];
  /** Custom fields and the like (3.4), edited and saved with the fields. */
  extra?: EditableExtra<V>;
  onSave: (values: Record<K, string>, extra: V) => Promise<Result<unknown>>;
  /**
   * More for the save confirmation, from the draft: content under the named changes and whether
   * Save may run yet (a demoted Admin's clients still to hand over, phase 3 review). Null: none.
   */
  confirmation?: (values: Record<K, string>) => { content: ReactNode; ready: boolean } | null;
  savedMessage: string;
  editLabel?: string;
  /** False shows the record read-only with no Edit (a viewer who may not change it). */
  canEdit?: boolean;
  /** Lets a ⋯ menu start editing (`requestEdit(editKey)`, `core/ui/edit/edit-requests`). */
  editKey?: string;
}) {
  const formId = useId();
  const editButton = useRef<HTMLButtonElement>(null);
  const [mode, setMode] = useState<Mode>("read");
  const [baseline, setBaseline] = useState<Record<K, string>>(() => valuesOf(fields));
  const [draft, setDraft] = useState<Record<K, string>>(() => valuesOf(fields));
  const [extraBaseline, setExtraBaseline] = useState<V | undefined>(() => extra?.value);
  const [extraDraft, setExtraDraft] = useState<V | undefined>(() => extra?.value);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  // Set while a way out of edit mode is backing out the history entry, so a dialog closing on
  // the way does not re-open edit mode.
  const leaving = useRef(false);
  // A navigation held by the leave guard, replayed once the changes are discarded.
  const pendingLeave = useRef<(() => void) | null>(null);
  // The last save got no answer: what was changed may be saved (`ActionState.unanswered`).
  const [unanswered, setUnanswered] = useState(false);
  const readAgain = useLook();

  const names = fields.map((field) => field.name);
  const editing = mode !== "read";
  const changes = diffFields(names, baseline, draft);
  const extraLines =
    extra && editing ? extra.changes(extraBaseline as V, extraDraft as V) : ([] as string[]);
  const changeCount = changes.length + extraLines.length;
  const dirty = editing && changeCount > 0;
  // Another record on the page is in edit mode: this one waits (3.4 review).
  const activeEditor = useActiveEditor();
  const blocked = activeEditor !== null && activeEditor !== formId;
  // The first field takes focus on Edit on a laptop only: a phone's keyboard never opens by
  // itself (ARCHITECTURE §14.3 rule 5).
  const laptop = useFinePointer();
  useEffect(() => {
    if (!editing) releaseEditor(formId);
  }, [editing, formId]);
  useEffect(() => () => releaseEditor(formId), [formId]);

  function clearMessages() {
    setFieldErrors({});
    setFormError(null);
  }

  function toRead(after?: () => void) {
    leaving.current = true;
    const done = () => {
      leaving.current = false;
      setMode("read");
      clearMessages();
      requestAnimationFrame(() => editButton.current?.focus());
      after?.();
    };
    if (!closeOverlaysThen(done)) done();
  }

  function askDiscard(resume: (() => void) | null) {
    pendingLeave.current = resume;
    setMode("discard");
  }

  // Back in edit mode: nothing changed → leave edit mode; changes → ask first.
  const { isTop: isTopLayer } = useOverlayHistory(mode === "edit", () => {
    if (leaving.current) return;
    if (dirty || unanswered) {
      askDiscard(null);
    } else {
      setMode("read");
      clearMessages();
    }
  });
  useLeaveGuard(dirty, (resume) => askDiscard(resume));

  function startEdit() {
    if (!canEdit || mode !== "read" || !claimEditor(formId)) return;
    const current = valuesOf(fields);
    setBaseline(current);
    setDraft(current);
    setExtraBaseline(extra?.value);
    setExtraDraft(extra?.value);
    setUnanswered(false);
    clearMessages();
    setMode("edit");
  }
  // Asked for from elsewhere (the header's ⋯), the record may be below the fold: it comes into view.
  const section = useRef<HTMLElement>(null);
  useEditRequest(canEdit ? editKey : undefined, () => {
    startEdit();
    requestAnimationFrame(() => section.current?.scrollIntoView({ block: "start" }));
  });

  function cancel() {
    if (dirty || unanswered) askDiscard(null);
    else toRead();
  }

  // Escape on a laptop is Cancel (ARCHITECTURE §14.3 rule 4): with changes it asks "Discard
  // changes?", without it leaves edit mode and backs its history entry out. Only while edit mode
  // is the top layer and nothing else took the key (a select's open list closes first).
  const cancelOnEscape = useRef(cancel);
  useEffect(() => {
    cancelOnEscape.current = cancel;
  });
  useEffect(() => {
    if (mode !== "edit") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || isComposing(event)) return;
      if (!isTopLayer()) return;
      event.preventDefault();
      cancelOnEscape.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, isTopLayer]);

  async function save(): Promise<boolean> {
    const result = await onSave(draft, extraDraft as V).catch((error: unknown) => {
      // Not after an update of MaxOff or an ended session: then nothing ran (`useAction`).
      if (isNetworkError(error)) setUnanswered(true);
      throw error;
    });
    setUnanswered((before) => mayBeSaved(result, before));
    if (result.ok) {
      toast.success(savedMessage);
      toRead();
      return true;
    }
    const { error } = result;
    const errors = error.fieldErrors ?? {};
    setFieldErrors(errors);
    const { title: errorTitle, description } = describeError(error);
    // A message for a field this record does not show (a required custom field on a record
    // without that part) must still be seen: it goes above the fields.
    const unshown = Object.keys(errors).find(
      (key) =>
        !names.includes(key as K) &&
        !(extra !== undefined && (extra.owns ?? isCustomFieldKey)(key)),
    );
    setFormError(
      unshown !== undefined
        ? (errors[unshown]?.[0] ?? description ?? errorTitle)
        : error.fieldErrors
          ? null
          : (description ?? errorTitle),
    );
    // Back to the fields, where the message is.
    setMode("edit");
    return true;
  }

  const fieldLines = [
    ...changes.map((change) => {
      const field = fields.find((candidate) => candidate.name === change.name);
      return describeChange(
        field
          ? { ...change, from: shown(field, change.from), to: shown(field, change.to) }
          : change,
        field?.noun ?? change.name,
        subject,
      );
    }),
  ];
  const lines = extra?.first ? [...extraLines, ...fieldLines] : [...fieldLines, ...extraLines];
  const more = mode === "confirm" && confirmation ? confirmation(draft) : null;
  const extraEditor =
    extra && editing
      ? extra.edit({ value: extraDraft as V, onChange: setExtraDraft, errors: fieldErrors })
      : null;

  const asSection = look === "section";
  const drawn = summary !== undefined;
  const editControl =
    editing || !canEdit || blocked ? null : (
      <Button
        ref={editButton}
        type="button"
        variant={asSection ? "ghost" : "secondary"}
        {...(asSection
          ? {
              size: "sm" as const,
              // Several on one page: each says what it edits, starting with the word it shows.
              "aria-label": `${editLabel} ${title.charAt(0).toLowerCase()}${title.slice(1)}`,
            }
          : {})}
        onClick={startEdit}
        data-slot="edit-record"
      >
        <PencilIcon aria-hidden />
        {editLabel}
      </Button>
    );
  const form = (
    <form
      noValidate
      className={cn(
        "flex flex-col gap-4",
        asSection ? null : drawn ? "max-md:mb-6 md:mt-6" : "mt-3",
      )}
      onSubmit={(event) => {
        event.preventDefault();
        if (changeCount > 0) setMode("confirm");
      }}
    >
      {formError ? <ErrorText slot="form-alert">{formError}</ErrorText> : null}
      {extra?.first ? extraEditor : null}
      {fields.map((field, index) => (
        <FormField
          key={field.name}
          label={field.label}
          hint={field.hint}
          error={fieldErrors[field.name]}
        >
          {(control) => (
            <FieldControl
              field={field}
              control={control}
              value={draft[field.name]}
              autoFocus={laptop && index === 0 && !extra?.first}
              onChange={(next) => setDraft({ ...draft, [field.name]: next })}
            />
          )}
        </FormField>
      ))}
      {extra?.first ? null : extraEditor}
      {/* Only while editing, so it never hangs over the rest of the page (§14.1). */}
      <StickyActions>
        <Button type="button" variant="secondary" onClick={cancel} data-dismiss="">
          Cancel
        </Button>
        {/* pending: none (it opens the confirmation; the confirmation's Save commits) */}
        <Button
          variant="primary"
          type="submit"
          disabled={changeCount === 0}
          data-slot="save-record"
        >
          Save
        </Button>
      </StickyActions>
    </form>
  );

  return (
    <section
      ref={section}
      data-slot={slot}
      aria-labelledby={`${formId}-title`}
      className={cn(
        BELOW_BAR,
        asSection && "flex min-w-0 flex-col gap-2",
        drawn && "flex flex-col",
      )}
    >
      {asSection ? (
        <SectionHeading id={`${formId}-title`} title={title} action={editControl} level />
      ) : (
        /* Wraps: at 200% system text "Profile" and "Edit profile" no longer share a phone's width. */
        <div
          className={
            drawn
              ? "max-md:order-last"
              : "flex min-h-11 flex-wrap items-center justify-between gap-3"
          }
        >
          <h2
            id={`${formId}-title`}
            className={header === undefined && !drawn ? "text-sm font-medium" : "sr-only"}
          >
            {title}
          </h2>
          {/* 16rem: beside a 64 px photo (V5b-D) the name and email keep a phone's whole width,
              Edit dropping under them, so their lines wrap the same at 375 and 430. */}
          {header === undefined ? null : <div className="min-w-0 flex-[1_1_16rem]">{header}</div>}
          {drawn ? summary(editControl) : editControl}
        </div>
      )}

      {asSection ? (
        <SectionCard>
          {editing ? (
            form
          ) : (
            <>
              {empty !== undefined ? (
                <p data-slot="record-empty" className="text-muted-foreground">
                  {empty}
                </p>
              ) : (
                (read ?? (
                  <>
                    <RecordCells fields={fields.filter((field) => !field.hideInRead)} />
                    {extra ? extra.read(extra.value) : null}
                  </>
                ))
              )}
              <FoldedEmpty count={missing} onAdd={canEdit && !blocked ? startEdit : null} />
            </>
          )}
        </SectionCard>
      ) : editing ? (
        form
      ) : drawn ? null : (
        <div className="mt-3 flex flex-col gap-3">
          {extra?.first ? extra.read(extra.value) : null}
          <dl className="flex flex-col gap-3 text-sm">
            {fields
              .filter((field) => !field.hideInRead)
              .map((field) => (
                <div key={field.name} data-slot="record-value">
                  <dt className="text-muted-foreground">{field.label}</dt>
                  <dd className="font-medium break-words">
                    <ReadValue field={field} />
                  </dd>
                </div>
              ))}
          </dl>
          {extra && !extra.first ? extra.read(extra.value) : null}
        </div>
      )}

      <ConfirmDialog
        open={mode === "confirm"}
        onOpenChange={(open) => {
          // As it is now, not as it was drawn: saved meanwhile, it stays closed.
          if (!open && !leaving.current) setMode((now) => (now === "confirm" ? "edit" : now));
        }}
        title="Save these changes?"
        confirmLabel="Save"
        cancelLabel="Keep editing"
        onConfirm={save}
        confirmDisabled={more ? !more.ready : false}
      >
        <ChangeList lines={lines} />
        {more?.content}
      </ConfirmDialog>

      <ConfirmDialog
        leaves
        open={mode === "discard"}
        onOpenChange={(open) => {
          if (!open && !leaving.current && mode === "discard") {
            pendingLeave.current = null;
            setMode((now) => (now === "discard" ? "edit" : now));
          }
        }}
        {...(unanswered
          ? mayBeSavedWords(true)
          : {
              destructive: true,
              title: "Discard changes?",
              description: "What you changed here has not been saved.",
              confirmLabel: "Discard changes",
            })}
        cancelLabel="Keep editing"
        onConfirm={() => {
          const resume = pendingLeave.current;
          pendingLeave.current = null;
          // Read again once the way out has been taken: a sheet around it has closed, or a link has gone (then
          // `rereadPage` leaves the page alone).
          toRead(() => {
            resume?.();
            if (unanswered) readAgain();
          });
          return true;
        }}
      />
    </section>
  );
}

/** "Add details · 3 not added": the empty fields as one line, which opens Edit. */
function FoldedEmpty({ count, onAdd }: { count: number; onAdd: (() => void) | null }) {
  if (count === 0) return null;
  return (
    <p
      data-slot="record-folded"
      className="mt-2 -mb-1 flex min-h-11 flex-wrap items-center gap-x-2 md:min-h-(--button-h)"
    >
      {onAdd ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-2.5 h-11 md:h-7"
          data-slot="record-add-details"
          onClick={onAdd}
        >
          <PlusIcon aria-hidden />
          Add details
        </Button>
      ) : null}
      <span className="text-muted-foreground">{count} not added</span>
    </p>
  );
}

/**
 * What is filled in, a small label over its value, in two columns (the calm Clients, 23 Dec 2026): the
 * read view of a `look="section"` record. `children`: more cells after them (`CustomFieldCells`).
 */
export function RecordCells({
  fields,
  children,
}: {
  fields: readonly EditableField<string>[];
  children?: ReactNode;
}) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
      {fields
        .filter((field) => (field.value ?? "") !== "")
        .map((field) => (
          <div key={field.name} data-slot="record-value" className={RECORD_CELL}>
            <dt className="text-muted-foreground text-xs">{field.label}</dt>
            <dd className="break-words">
              <ReadValue field={field} compact />
            </dd>
          </div>
        ))}
      {children}
    </dl>
  );
}

/** One cell of `RecordCells`, for the cells a caller adds. */
export const RECORD_CELL = "flex min-w-0 flex-col gap-0.5";

/** The named changes inside a save confirmation. Shared with dialogs that edit a record. */
export function ChangeList({ lines }: { lines: readonly string[] }) {
  return (
    <ul data-slot="change-list" className="flex list-disc flex-col gap-1 pl-5 text-sm">
      {lines.map((line, index) => (
        <li key={index}>{line}</li>
      ))}
    </ul>
  );
}

/** What a value reads as: a select's option label, anything else as it is. */
export function shownValue(
  field: Pick<EditableField<string>, "kind" | "options">,
  value: string,
): string {
  if (field.kind !== "select" || value === "") return value;
  return field.options?.find((option) => option.value === value)?.label ?? value;
}

function shown<K extends string>(field: EditableField<K>, value: string): string {
  return shownValue(field, value);
}

const NONE = "__none__";

function isCustomFieldKey(key: string): boolean {
  return key.startsWith("customFields.");
}

function FieldControl<K extends string>({
  field,
  control,
  value,
  autoFocus,
  onChange,
}: {
  field: EditableField<K>;
  control: { id: string; "aria-invalid": true | undefined; "aria-describedby": string | undefined };
  value: string;
  autoFocus: boolean;
  onChange: (next: string) => void;
}) {
  if (field.kind === "select") {
    return (
      <Select
        value={value === "" ? NONE : value}
        onValueChange={(next) => onChange(next === NONE ? "" : next)}
      >
        <SelectTrigger
          id={control.id}
          className="w-full"
          aria-describedby={control["aria-describedby"]}
          aria-invalid={control["aria-invalid"]}
          name={field.name}
          autoFocus={autoFocus}
        >
          <SelectValue placeholder="Choose" />
        </SelectTrigger>
        <SelectContent>
          {field.noneLabel !== undefined ? (
            <SelectItem value={NONE}>{field.noneLabel}</SelectItem>
          ) : null}
          {(field.options ?? []).map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
  if (field.kind === "textarea") {
    return (
      <Textarea
        {...control}
        name={field.name}
        value={value}
        rows={field.rows ?? 3}
        maxLength={field.input?.maxLength}
        placeholder={field.input?.placeholder}
        autoFocus={autoFocus}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }
  return (
    <Input
      {...control}
      {...field.input}
      name={field.name}
      value={value}
      autoFocus={autoFocus}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

/** A link that is a value: 44 px tall everywhere it stands on a line of its own. */
const VALUE_LINK = "inline-flex min-h-11 items-center underline underline-offset-4";
/** In a section's two columns: the same target on a phone, reaching over the label, no taller line. */
const CELL_LINK =
  "inline-flex items-center underline underline-offset-4 max-md:-my-3 max-md:min-h-11";

function ReadValue<K extends string>({
  field,
  compact = false,
}: {
  field: EditableField<K>;
  /** In a section's two columns. */
  compact?: boolean;
}) {
  const text = field.value ? shown(field, field.value) : "";
  if (!text.trim()) {
    return (
      <span className="text-muted-foreground font-normal">{field.emptyLabel ?? "Not added"}</span>
    );
  }
  const link = compact ? CELL_LINK : VALUE_LINK;
  switch (field.display) {
    case "multiline":
      return <span className="whitespace-pre-line">{text}</span>;
    case "link":
      return (
        <a
          href={text}
          target="_blank"
          rel="noreferrer"
          data-slot="record-link"
          aria-label={`${text} (opens in a new tab)`}
          className={cn("pressable-row", link, "max-w-full gap-1")}
        >
          {/* A flex item keeps its text's width unless told otherwise: a long URL would overflow. */}
          <span className="min-w-0 break-all">
            {compact ? text.replace(/^https?:\/\//, "").replace(/\/$/, "") : text}
          </span>
          <ExternalLinkIcon className="size-3.5 shrink-0" aria-hidden />
        </a>
      );
    case "email":
      return (
        <a href={`mailto:${text}`} className={cn("pressable-row", link, "max-w-full min-w-11")}>
          <span className="min-w-0 break-all">{text}</span>
        </a>
      );
    case "tel":
      return (
        <a
          href={`tel:${text.replace(/\s+/g, "")}`}
          className={cn("pressable-row", link, "min-w-11")}
        >
          {text}
        </a>
      );
    default:
      return <>{text}</>;
  }
}

function valuesOf<K extends string>(fields: readonly EditableField<K>[]): Record<K, string> {
  return Object.fromEntries(fields.map((field) => [field.name, field.value ?? ""])) as Record<
    K,
    string
  >;
}
