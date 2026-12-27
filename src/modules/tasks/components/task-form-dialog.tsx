"use client";

import { AlertTriangleIcon, ChevronDownIcon, Loader2Icon, PlusIcon, XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  type MouseEvent,
  type ReactNode,
  Suspense,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import type { FieldDefinition } from "@/core/custom-fields";
import { CustomFieldsForm } from "@/core/custom-fields/components/custom-fields-form";
import type { ResultError } from "@/core/errors/result";
import type { ReminderRule } from "@/core/lib/reminder-rules";
import { ROLE_LABELS } from "@/core/lib/role-labels";
import { cn } from "@/core/lib/utils";
import {
  formatDateTime,
  type ISODate,
  isISODate,
  isISTTime,
  istInstant,
  systemClock,
  toISTDate,
} from "@/core/time";
import { ActionStatus } from "@/core/ui/action/action-status";
import { useAction } from "@/core/ui/action/use-action";
import { useRequestKey } from "@/core/ui/action/use-request-key";
import { LeaveQuestion } from "@/core/ui/composites/leave-question";
import { ErrorText } from "@/core/ui/composites/error-text";
import { FormField } from "@/core/ui/composites/form-field";
import { ReminderRulesEditor } from "@/core/ui/composites/reminder-rules-editor";
import { NAV_FORWARD } from "@/core/ui/motion/nav-types";
import { nameSlide } from "@/core/ui/motion/slide";
import { closeOverlaysThen } from "@/core/ui/overlay/overlay-history";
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
import { DateInput, TimeInput } from "@/core/ui/primitives/date-time-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/core/ui/primitives/select";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { AddNameButton, ReorderNameList } from "@/core/ui/reorder/name-list";
import { Textarea } from "@/core/ui/primitives/textarea";
import { describeError } from "@/core/ui/toast";
import { isTextField } from "@/core/ui/viewport/keyboard-lift";
import { showInLayer } from "@/core/ui/viewport/show-in-layer";
import { useIsDesktop } from "@/core/ui/viewport/use-desktop";
import { toast } from "sonner";

import { convertRequest } from "../actions/requests";
import { createTask, updateTask } from "../actions/tasks";
import {
  addAssignee,
  assignmentChange,
  chosenType,
  clientMissing,
  deadlineError,
  type DraftErrors,
  draftChanges,
  draftEventWindow,
  draftFromTask,
  draftOnDate,
  emptyDraft,
  eventDeadline,
  fieldsFromTask,
  followedDeadlineWords,
  followEvent,
  isDraftDirty,
  keepFieldKeys,
  removeAssignee,
  type TaskDraft,
  taskFromDraft,
  validateDraft,
  withType,
} from "../domain/form";
import {
  DESCRIPTION_MAX,
  LOCATION_MAX,
  PURPOSE_MAX,
  STAGE_NAME_MAX,
  STAGES_MAX,
  TITLE_MAX,
} from "../domain/limits";
import {
  chosenLine,
  chosenOwnerLine,
  pickerList,
  pickerRowOf,
  dayOffNote,
  pickerSubtitle,
  type PickerWhen,
} from "../domain/people-picker";
import { taskDefaultReminders } from "../domain/reminders";
import { isFinal } from "../domain/task";
import { taskTypeAsks, taskTypeColor } from "../domain/task-types";
import { applyTemplate, type TaskTemplate } from "../domain/templates";
import {
  type AdminOption,
  type AssignablePerson,
  type ClientOption,
  PRIORITIES,
  PRIORITY_LABELS,
  type Priority,
  type Task,
  type TaskAssignee,
  type TaskType,
} from "../domain/types";
import {
  type AssignmentWarning,
  assignmentWarnings,
  availabilityDays,
  busyOn,
  dayNotes,
  eventWindow,
  type WarningLine,
  warningsToRecord,
  widestWarnings,
} from "../domain/warnings";
import { askedAhead, type DayAnswer, forgetAhead, readDays } from "./day-check";
import { type PickerCheck, type PickerFace, PeoplePicker, PeopleSheet } from "./people-picker";

/** What the dialog needs, read by the page and handed over as a promise (it opens on a tap). */
export type TaskFormSetup = {
  viewerId: string;
  isOwner: boolean;
  today: ISODate;
  /** `org_settings.weekly_off_days` and the holidays from today: Who's on it?'s day-off note. */
  weeklyOffDays: number[];
  holidays: { date: ISODate; name: string }[];
  /** `org_settings.workload_warning_threshold` (kickoff 4 decision 11). */
  threshold: number;
  types: TaskType[];
  /** Active Admins, Staff and freelancers, and the Owner (6b.2, owner 2026-10-07). */
  people: AssignablePerson[];
  /** Who is on the task being edited and has left: named on their chip, never offered. */
  leftNames?: Record<string, string>;
  /** The Owner: every client not closed; an Admin: their own (kickoff 4 decision 2). */
  clients: ClientOption[];
  /** The Owner's approver choices: every active Admin (kickoff 4 decision 3). */
  admins: AdminOption[];
  /** Task custom fields, company-wide and per type, archived included. */
  definitions: FieldDefinition[];
  /** The active task templates, for "Start from" (4.6; shared company-wide, decision 19). */
  templates: TaskTemplate[];
  /**
   * Every template's own reminders, archived ones included, by id (5.3): a task follows its
   * template's while it has none of its own, so the dialog names them as "the default".
   */
  templateReminders: Record<string, ReminderRule[]>;
  /** The organisation's default reminders (Settings → Thresholds; `[]` = the launch schedule). */
  orgReminders: ReminderRule[];
};

export type TaskFormMode =
  /** `date`: started on a calendar day, the deadline (or the event) on it (6.4b). */
  | { kind: "create"; date?: ISODate | undefined }
  /** A suggested task made into one (4.6, WORKFLOWS §3.4): the form starts from the request. */
  | { kind: "convert"; request: ConvertedRequest }
  | {
      kind: "edit";
      task: Task;
      assignees: TaskAssignee[];
      /** The label's name, when the viewer's client list does not hold it (another Admin's). */
      clientName: string | null;
    };

/**
 * The suggestion a "Make it a task" form starts from: its title, its details as the description,
 * its client label and, for the Owner, that client's Admin as "Checked first by" (Kickoff 4
 * decision 3, as picking the label does).
 */
export type ConvertedRequest = {
  id: string;
  title: string;
  details: string | null;
  clientId: string | null;
  approverId: string | null;
};

/**
 * A laptop: a wide screen with a mouse or a trackpad. A phone or a tablet would throw its keyboard up. Not
 * `finePointer()` (§14.3), which leaves out a laptop with a touchscreen: the owner's is one, and it was asked for there.
 */
const onLaptop = () =>
  window.matchMedia("(width >= 48rem) and (hover: hover) and (pointer: fine)").matches;

/** What a press is meant for. Anything else in the form is an empty place. */
const PRESSED = "a, button, input, textarea, label, [role], [tabindex]";

/**
 * On a laptop a press on an empty place of the form leaves the cursor in Title while Title is empty: the
 * form grows as the type is chosen, so a click aimed where Title just stood lands on nothing, and what is
 * typed next was lost (the owner's walk, 23 Dec 2026).
 */
function keepEmptyTitle(event: MouseEvent<HTMLElement>): void {
  const at = document.activeElement;
  if (!(at instanceof HTMLInputElement) || at.name !== "title" || at.value !== "") return;
  if (!onLaptop()) return;
  const pressed = event.target instanceof Element ? event.target.closest(PRESSED) : null;
  if (pressed === null || pressed === event.currentTarget) event.preventDefault();
}

const NO_CLIENT = "__none__";
const NO_TEMPLATE = "__no_template__";
const OWNER_APPROVES = "__owner__";

/**
 * Create or edit a task (4.3; PRODUCT §4.6, WORKFLOWS §3.1, kickoff 4 decisions 1–4, 11–15,
 * ADR-0013; **type first since v6.0**, the owner-approved samples of 13 and 14 Nov 2026). A bottom
 * sheet on a phone, a dialog from `md` up (§14.1), with the commit sticky at the sheet's foot.
 *
 * **The type is asked first** and decides the rest, from the type's data alone: an event asks
 * When / From / To, Where when the type has a location, and its deadline follows the end of the
 * event ("Done by … · the end of the event", Change to set it by hand); anything else asks one
 * deadline. A new task asks nothing else until a type is chosen.
 *
 * **Who's on it?** lists everyone at the task's time: on a phone a sheet over the form, on a
 * laptop the dialog's right-hand column (`people-picker.tsx`). The people picked get their
 * warnings (workload, overlap, leave) as soon as the deadline or the event is set, from the same
 * `member_availability()` answer the list is drawn from; the ones kept are recorded as overridden
 * when the task is saved. Never blocking.
 *
 * A layer (§14.2 a): back closes it, and asks "Discard?" first when something was typed (§14.2 f).
 * Creating backs the sheet's entry out and opens the new task (§14.2 b, e: back returns to Tasks,
 * never to the form); saving an edit closes it on the task page.
 */
export function TaskFormDialog({
  setup,
  mode,
  onClose,
}: {
  setup: Promise<TaskFormSetup | null>;
  mode: TaskFormMode;
  onClose: () => void;
}) {
  const [initial] = useState<TaskDraft>(() => {
    if (mode.kind === "edit") return draftFromTask(mode.task, mode.assignees);
    if (mode.kind === "convert") {
      return {
        ...emptyDraft(),
        title: mode.request.title,
        description: mode.request.details ?? "",
        // Suggested without one, it starts empty: the Crew's field stands on "No client" by itself.
        clientId: mode.request.clientId ?? "",
        approverId: mode.request.approverId ?? "",
      };
    }
    if (mode.kind === "create" && mode.date) return draftOnDate(mode.date, systemClock());
    return emptyDraft();
  });
  const [draft, setDraft] = useState<TaskDraft>(initial);
  const [phase, setPhase] = useState<"form" | "discard">("form");
  const busy = useRef(false);
  // Set while a save backs the layer out, so the close it causes asks nothing.
  const leaving = useRef(false);
  const dirty = isDraftDirty(initial, draft);
  const creating = mode.kind !== "edit";
  // One per opening, kept with the draft (v7.0 unit 2): "Keep editing" brings back both, so a
  // Retry after a lost reply is answered with the task already made, never a second one.
  const { key: requestKey } = useRequestKey();
  // Kept with them, though the form is drawn anew after "Keep editing": it may be saved.
  const [unanswered, setUnanswered] = useState(false);
  const noteUnanswered = useCallback(() => setUnanswered(true), []);
  // With a type the form has its people beside it from `md` up, so the dialog is wider.
  const typed = draft.taskTypeId !== "";

  function requestClose() {
    if (busy.current || leaving.current) return;
    if (dirty) setPhase("discard");
    else onClose();
  }

  return (
    <>
      <Dialog
        open={phase === "form"}
        onOpenChange={(open) => {
          if (!open) requestClose();
        }}
      >
        <DialogContent
          data-grows=""
          className={
            typed ? "soft:md:max-w-[56.5rem] md:max-w-4xl" : "soft:md:max-w-[36.5rem] md:max-w-xl"
          }
          data-slot="task-form-dialog"
          onMouseDown={keepEmptyTitle}
        >
          <DialogHeader>
            <DialogTitle>
              {mode.kind === "convert" ? "Make it a task" : creating ? "New task" : "Edit task"}
            </DialogTitle>
            <DialogDescription>
              {mode.kind === "convert"
                ? "Starts from the suggestion. Whoever suggested it sees that it became a task."
                : creating
                  ? "Everyone you assign notes it; the primary owner marks it done."
                  : "Changes are recorded in the task's history."}
            </DialogDescription>
          </DialogHeader>
          <Suspense fallback={<FormSkeleton typed={typed} />}>
            <TaskForm
              setup={setup}
              mode={mode}
              draft={draft}
              setDraft={setDraft}
              dirty={dirty}
              requestKey={requestKey}
              onCancel={requestClose}
              onBusy={(value) => {
                busy.current = value;
              }}
              onLeave={() => {
                leaving.current = true;
              }}
              onUnanswered={noteUnanswered}
              onClose={onClose}
            />
          </Suspense>
        </DialogContent>
      </Dialog>
      <LeaveQuestion
        open={phase === "discard"}
        onKeep={() => setPhase("form")}
        onLeave={onClose}
        unanswered={unanswered}
        title={creating ? "Discard this task?" : "Discard your changes?"}
        description={creating ? "What you typed has not been saved." : "The task stays as it was."}
        confirmLabel={creating ? "Discard task" : "Discard changes"}
        sendAgain={mode.kind !== "convert"}
      />
    </>
  );
}

/** A field's tracing: its label's line and its control, at the control's height on each width. */
function FieldSkeleton({ className, trace }: { className?: string; trace?: string }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <Skeleton className="h-3.5 w-20" />
      <Skeleton className="h-11 w-full md:h-(--button-h)" data-trace={trace} />
    </div>
  );
}

/**
 * The form's tracing while the setup loads (§14.1). A new task opens on its first state, **Type
 * first**: the Type field with its hint, the dimmed Title under it, the two buttons. A task being
 * edited, or a new one whose type is already chosen (the setup read again after "Keep editing"),
 * traces the full form: Type, Title, the date row, the client, the people, and from `md` up the
 * "Who's on it?" column beside them.
 */
function FormSkeleton({ typed }: { typed: boolean }) {
  // The form's own foot: a band across the sheet on a phone, a ruled row on a laptop.
  const footer = (
    <div className="bg-popover -mx-4 -mb-[calc(1rem+var(--app-safe-bottom))] flex flex-col-reverse gap-2 border-t p-4 pb-[calc(1rem+var(--app-safe-bottom))] md:-mx-(--dialog-p) md:-mb-(--dialog-p) md:flex-row md:justify-end md:px-(--dialog-p) md:py-3">
      <Skeleton className="h-11 w-full md:h-(--button-h) md:w-20" data-trace="cancel" />
      <Skeleton className="h-11 w-full md:h-(--button-h) md:w-28" data-trace="submit" />
    </div>
  );
  if (!typed) {
    return (
      <div aria-hidden className="flex flex-col gap-4" data-slot="task-form-skeleton">
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-3.5 w-10" />
          <Skeleton className="h-11 w-full md:h-(--button-h)" data-trace="type" />
          {/* The hint's line box (`text-xs`, 16px), so the Title under it does not move. */}
          <div className="flex h-4 items-center">
            <Skeleton className="h-3 w-64 max-w-full" />
          </div>
        </div>
        <FieldSkeleton className="opacity-65" trace="title" />
        {footer}
      </div>
    );
  }
  return (
    <div aria-hidden className="flex flex-col gap-4" data-slot="task-form-skeleton">
      <div className="grid min-w-0 gap-4 md:grid-cols-2 md:gap-6">
        <div className="flex min-w-0 flex-col gap-4">
          <FieldSkeleton />
          <FieldSkeleton />
          <div className="flex flex-col gap-4 sm:flex-row">
            <FieldSkeleton className="flex-1" />
            <FieldSkeleton className="sm:w-40" />
          </div>
          <FieldSkeleton />
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-11 w-40 rounded-full md:h-(--button-h)" />
          </div>
        </div>
        <div className="border-border hidden min-w-0 flex-col gap-2 border-l pl-6 md:flex">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-3 w-44" />
          <Skeleton className="h-(--field-h) w-full" />
          {[0, 1, 2, 3, 4].map((row) => (
            <Skeleton key={row} className="h-11 w-full" />
          ))}
        </div>
      </div>
      {footer}
    </div>
  );
}

/** Where a server field error shows in the form. */
const SERVER_FIELDS: Record<string, keyof DraftErrors> = {
  title: "title",
  description: "description",
  taskTypeId: "taskTypeId",
  assigneeIds: "assigneeIds",
  primaryOwnerId: "assigneeIds",
  dueAt: "dueDate",
  eventDate: "eventDate",
  eventStartAt: "eventStart",
  eventEndAt: "eventEnd",
  location: "location",
  purpose: "purpose",
  stages: "stages",
  reminderRules: "reminders",
};

function personMeta(person: AssignablePerson): string {
  if (person.engagement === "freelance") {
    return person.coordinatorName ? `Freelancer · with ${person.coordinatorName}` : "Freelancer";
  }
  return person.jobTitle ?? ROLE_LABELS[person.role];
}

/** A type as the Type field shows it: its colour's dot and its name. */
function TypeName({ type }: { type: TaskType }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span
        aria-hidden
        className="size-2 shrink-0 rounded-full"
        style={{ backgroundColor: taskTypeColor(type.color) }}
      />
      <span className="truncate">{type.name}</span>
    </span>
  );
}

/** The word beside a chosen person's name: green for Free, amber for a clash or leave. */
function statusTone(short: string): string {
  if (short === "Free") return "text-success";
  if (short.includes("Clashes") || short.includes("On leave")) return "text-attention";
  return "text-muted-foreground";
}

function TaskForm({
  setup,
  mode,
  draft,
  setDraft,
  dirty,
  requestKey,
  onCancel,
  onBusy,
  onLeave,
  onUnanswered,
  onClose,
}: {
  setup: Promise<TaskFormSetup | null>;
  mode: TaskFormMode;
  draft: TaskDraft;
  setDraft: (next: TaskDraft | ((current: TaskDraft) => TaskDraft)) => void;
  dirty: boolean;
  /** Sent with a new task, the same on every Retry (v7.0 unit 2). */
  requestKey: string;
  onCancel: () => void;
  onBusy: (busy: boolean) => void;
  onLeave: () => void;
  /** No answer came: the task may be saved. */
  onUnanswered: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const loaded = use(setup);
  const desktop = useIsDesktop();
  const [errors, setErrors] = useState<DraftErrors>({});
  const [customErrors, setCustomErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<ResultError | null>(null);
  // The phone's "Who's on it?" sheet; the laptop's list is always beside the form.
  const [picking, setPicking] = useState(false);
  // "Change" on the Done by line shows the deadline's own fields.
  const [changingDeadline, setChangingDeadline] = useState(false);
  const search = useRef<HTMLInputElement | null>(null);
  const creating = mode.kind !== "edit";

  const type = loaded ? chosenType(draft, loaded.types) : null;
  const isEvent = type?.kind === "event";
  const dueDay = type && isISODate(draft.dueDate) ? draft.dueDate : null;
  const eventDay = isEvent && isISODate(draft.eventDate) ? draft.eventDate : null;
  const days = availabilityDays(dueDay, eventDay);
  const daysKey = days.join(",");
  const needsCheck = days.length > 0;
  // Edit asked for its day as the ⋯ opened (`askAheadFor`): most often the answer is here already.
  const editing = mode.kind === "edit" ? mode.task.id : null;
  const [checked, setChecked] = useState<({ key: string } & DayAnswer) | null>(() => {
    const answer = editing ? askedAhead(editing, daysKey)?.answer : null;
    return answer && !answer.failed ? { key: daysKey, ...answer } : null;
  });
  const checking = needsCheck && checked?.key !== daysKey;
  // Edit, before its first answer: who is free then is not known, so the people list is an outline,
  // never names that move into their groups under the reader (the owner's walk, 23 Dec 2026).
  const opening = !creating && checking && checked === null;
  // An answer still on its way for people already picked (the day changed after them, or an edit just
  // opened) is late: a click aimed at Reminders once hit the field below as one landed (20 Dec 2026).
  // From the asking until the people or the day change again, what it may say keeps its room.
  const asked = `${daysKey}|${draft.assigneeIds.join(",")}`;
  const [lateFor, setLateFor] = useState("");
  if (checking && draft.assigneeIds.length > 0 && lateFor !== asked) setLateFor(asked);
  const late = lateFor === asked;

  // One availability read per set of days, for everyone (v6.0): "Who's on it?" lists them as
  // Free then / Busy then and the warnings about the people picked come from the same answer,
  // so picking someone asks nothing more. Again whenever the deadline's day or the event's moves.
  useEffect(() => {
    if (!needsCheck) return;
    let live = true;
    const land = (answer: DayAnswer) => {
      if (live) setChecked({ key: daysKey, ...answer });
    };
    const asked = editing ? askedAhead(editing, daysKey) : null;
    forgetAhead();
    if (asked) {
      void asked.read.then(land);
      return () => {
        live = false;
      };
    }
    // On a timer: a day being typed or stepped through asks once.
    const timer = setTimeout(() => void readDays(daysKey.split(",")).then(land), 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [daysKey, needsCheck, editing]);

  const current = useMemo(() => {
    if (mode.kind !== "edit") return undefined;
    return {
      memberIds: mode.assignees.filter((a) => a.removedAt === null).map((a) => a.memberId),
      dueDate: toISTDate(mode.task.dueAt),
      eventDate: mode.task.eventDate,
      eventWindow: eventWindow(mode.task.eventStartAt, mode.task.eventEndAt),
      open: !isFinal(mode.task.state),
    };
  }, [mode]);

  const answered = needsCheck && checked?.key === daysKey ? checked : null;
  const window = draftEventWindow(draft, type);
  const pickerPeople = loaded?.people;
  const viewerId = loaded?.viewerId ?? "";
  const ownerId = pickerPeople?.find((person) => person.role === "owner")?.id ?? null;
  const warnings: AssignmentWarning[] =
    loaded && answered && draft.assigneeIds.length > 0
      ? assignmentWarnings({
          memberIds: draft.assigneeIds,
          dueDate: dueDay,
          eventDate: eventDay,
          eventWindow: window,
          threshold: loaded.threshold,
          availability: answered.rows,
          current,
          viewerId,
          ownerId,
        })
      : [];

  // What the people are picked for: the event's day and time, else the deadline's day.
  const when: PickerWhen | null = !type
    ? null
    : isEvent
      ? eventDay
        ? { kind: "event", date: eventDay, window }
        : null
      : dueDay
        ? { kind: "deadline", date: dueDay }
        : null;
  const list = useMemo(
    () =>
      pickerList({
        people: (pickerPeople ?? []).map((person) => ({
          id: person.id,
          name: person.name,
          freelance: person.engagement === "freelance",
        })),
        when,
        availability: answered && !answered.failed ? answered.rows : null,
        viewerId,
        ownerId,
        current,
      }),
    // `when` is rebuilt every render: its parts are what the list depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when's parts, listed
    [
      pickerPeople,
      when?.kind,
      when?.date,
      window?.startAt,
      window?.endAt,
      answered,
      viewerId,
      ownerId,
      current,
    ],
  );
  const faces = useMemo(
    () =>
      new Map<string, PickerFace>(
        (pickerPeople ?? []).map((person) => [person.id, { meta: personMeta(person) }]),
      ),
    [pickerPeople],
  );

  // A refused Create or Save brings the first field that is wrong into sight, with the focus on it; on touch
  // never on one that is typed in, which would throw the keyboard up (§14.3 rule 5).
  const form = useRef<HTMLFormElement>(null);
  const toWrong = useRef(false);
  useEffect(() => {
    if (!toWrong.current) return;
    toWrong.current = false;
    // Its first refusal opened "More options" (`moreHasError`); whoever has closed it since would see nothing.
    const more = form.current?.querySelector<HTMLDetailsElement>('[data-slot="task-more-options"]');
    if (more?.querySelector('[aria-invalid="true"], [data-slot="field-error"]')) more.open = true;
    const wrong = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? null;
    // A message with no marked control of its own (a stage without a name): the message itself.
    if (!wrong)
      return showInLayer(form.current?.querySelector('[data-slot="field-error"]') ?? null);
    if (onLaptop() || !isTextField(wrong)) wrong.focus({ preventScroll: true });
    // Its label and its message with it.
    wrong.parentElement?.scrollIntoView({ block: "center" });
  }, [errors]);

  const titleInput = useRef<HTMLInputElement>(null);
  /** Set by the choice of the first type, read as the list of types closes. */
  const toTitle = useRef(false);

  // One request per tap, "Creating…" / "Saving…" at once, a slow or lost connection said under
  // the form (ARCHITECTURE §14.1). New task carries a request key, so its Retry never makes the
  // task twice; "Make it a task" has none and offers no Retry. `send` reads the form when it runs,
  // so a Retry sends what is on screen.
  const action = useAction(send, { creates: creating, keyed: mode.kind === "create" });
  const { pending, unanswered } = action;
  useEffect(() => {
    if (unanswered) onUnanswered();
  }, [unanswered, onUnanswered]);

  if (!loaded) {
    return (
      <div className="flex flex-col gap-4">
        <ErrorText slot="form-alert">
          The form could not be loaded. Close this and try again.
        </ErrorText>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </div>
    );
  }

  const people = new Map(loaded.people.map((person) => [person.id, person]));
  const clients: ClientOption[] =
    mode.kind === "edit" &&
    mode.task.clientId &&
    !loaded.clients.some((client) => client.id === mode.task.clientId)
      ? [
          ...loaded.clients,
          { id: mode.task.clientId, name: mode.clientName ?? "Current client", adminId: null },
        ]
      : loaded.clients;
  // In Settings → Task types' order; an archived type only for the task that still has it.
  const types = loaded.types.filter((option) => !option.archived || option.id === draft.taskTypeId);
  // A suggestion's client may have closed since (a label is Active or Paused, decision 22).
  const clientOffered = draft.clientId === "" || clients.some((c) => c.id === draft.clientId);
  const offered = clients.map((client) => client.id);
  const noClientYet = clientMissing(draft, { creating, offered });
  const templates = creating ? loaded.templates : [];
  const definitions = loaded.definitions.filter(
    (definition) => definition.taskTypeId === null || definition.taskTypeId === type?.id,
  );
  // An approver no longer offered (a suggestion's client Admin who left since) is nobody's pick.
  const approverId = loaded.admins.some((admin) => admin.id === draft.approverId)
    ? draft.approverId
    : "";

  /** Every change to the draft: an event's deadline follows it while it is not set by hand. */
  function change(next: (currentDraft: TaskDraft) => TaskDraft) {
    setDraft((currentDraft) => {
      const changed = next(currentDraft);
      return followEvent(changed, chosenType(changed, loaded?.types ?? []), systemClock());
    });
  }

  function clearErrors(keys: readonly (keyof DraftErrors)[]) {
    if (keys.length === 0) return;
    setErrors((currentErrors) => {
      const next = { ...currentErrors };
      for (const key of keys) delete next[key];
      return next;
    });
  }

  function update(patch: Partial<TaskDraft>, clear: (keyof DraftErrors)[] = []) {
    change((currentDraft) => ({ ...currentDraft, ...patch }));
    clearErrors(clear);
    setFormError(null);
  }

  function switchType(typeId: string, clear: (keyof DraftErrors)[]) {
    change((currentDraft) => withType(currentDraft, typeId, loaded?.types ?? []));
    clearErrors(clear);
    setFormError(null);
  }

  // The create function refuses a deadline not later than now (kickoff 4 decision 4): say so as
  // it is picked, not after the whole form is filled in. Set by hand, an event's deadline stops
  // following the event.
  function pickDeadline(patch: Pick<Partial<TaskDraft>, "dueDate" | "dueTime">) {
    update({ ...patch, dueFollowsEvent: false }, ["dueDate", "dueTime"]);
    const deadline = deadlineError(
      { dueDate: draft.dueDate, dueTime: draft.dueTime, ...patch },
      { creating, now: systemClock() },
    );
    if (deadline) setErrors((currentErrors) => ({ ...currentErrors, dueDate: deadline }));
  }

  function pickClient(value: string) {
    const clientId = value === NO_CLIENT ? "" : value;
    const patch: Partial<TaskDraft> = { clientId, noClient: clientId === "" };
    // Kickoff 4 decision 3: a label pre-selects that client's Admin for the Owner.
    if (loaded?.isOwner && creating) {
      const admin = clients.find((client) => client.id === clientId)?.adminId ?? null;
      if (admin && loaded.admins.some((option) => option.id === admin)) patch.approverId = admin;
    }
    update(patch, ["clientId"]);
  }

  function togglePerson(memberId: string, on: boolean) {
    change((currentDraft) =>
      on ? addAssignee(currentDraft, memberId) : removeAssignee(currentDraft, memberId),
    );
    clearErrors(["assigneeIds"]);
    setFormError(null);
  }

  // A phone opens the sheet; a laptop's list is already beside the form, so the tap goes to its
  // search. Read at the tap (`useIsDesktop`).
  function openPicker() {
    if (desktop) search.current?.focus();
    else setPicking(true);
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!loaded) return;
    const found = validateDraft(draft, type, { creating, now: systemClock(), offered });
    toWrong.current = Object.keys(found).length > 0;
    setErrors(found);
    setCustomErrors({});
    if (!type || Object.keys(found).length > 0 || savingWaits) return;
    action.run();
  }

  async function send() {
    if (!loaded || !type) return;
    const found = validateDraft(draft, type, { creating, now: systemClock(), offered });
    if (Object.keys(found).length > 0 || savingWaits) {
      // A Retry comes past `submit`: the deadline may have passed since.
      toWrong.current = Object.keys(found).length > 0;
      setErrors(found);
      return;
    }

    const applies = definitions.map((definition) => definition.key);
    const after = taskFromDraft(
      {
        ...draft,
        clientId: clientOffered ? draft.clientId : "",
        customFields: keepFieldKeys(draft.customFields, applies),
      },
      type,
    );
    const warningInput = (rows: AssignmentWarning[]) =>
      rows.map((warning) => ({
        kind: warning.kind,
        memberId: warning.memberId,
        details: warning.details,
      }));

    onBusy(true);
    try {
      if (mode.kind !== "edit") {
        const fields = {
          ...after,
          approvingAdminId: loaded.isOwner ? approverId || null : null,
          stages: draft.stages.map((stage) => stage.trim()).filter(Boolean),
          warnings: warningInput(warnings),
          templateId: draft.templateId || null,
        };
        const result =
          mode.kind === "convert"
            ? await convertRequest({ ...fields, requestId: mode.request.id })
            : await createTask({ ...fields, requestKey });
        if (!result.ok) {
          showServerError(result.error);
          return result;
        }
        onLeave();
        const href = `/tasks/${result.data.id}`;
        closeOverlaysThen(() => {
          // Said once the dialog has closed, never over its "Creating…" (owner's v6.0 walk, 19 Dec
          // 2026).
          toast.success("Task created");
          nameSlide("forward");
          router.push(href, { transitionTypes: [NAV_FORWARD] });
        });
        return result;
      }
      const before = fieldsFromTask(mode.task, mode.assignees);
      const changes = draftChanges(before, after);
      if (Object.keys(changes).length === 0) {
        setFormError({ code: "VALIDATION", message: "Nothing changed." });
        return;
      }
      const result = await updateTask({
        taskId: mode.task.id,
        changes,
        warnings: warningInput(warningsToRecord(warnings, assignmentChange(before, after))),
      });
      if (!result.ok) {
        showServerError(result.error);
        return result;
      }
      toast.success("Task saved");
      onLeave();
      closeOverlaysThen(onClose);
      return result;
    } finally {
      onBusy(false);
    }
  }

  function showServerError(error: ResultError) {
    const fields = error.fieldErrors ?? {};
    const mapped: DraftErrors = {};
    const custom: Record<string, string[]> = {};
    for (const [key, messages] of Object.entries(fields)) {
      if (key.startsWith("customFields.")) custom[key] = messages;
      else {
        const target = SERVER_FIELDS[key.split(".")[0] ?? ""];
        if (target && messages[0]) mapped[target] = messages[0];
      }
    }
    toWrong.current = Object.keys(mapped).length + Object.keys(custom).length > 0;
    setErrors(mapped);
    setCustomErrors(custom);
    if (Object.keys(mapped).length === 0 && Object.keys(custom).length === 0) setFormError(error);
  }

  // Saving waits for a check in flight when there is someone to warn about (4B).
  const savingWaits = checking && draft.assigneeIds.length > 0;
  const summary = formError ? describeError(formError) : null;
  const approverName = loaded.admins.find((admin) => admin.id === approverId)?.name;
  // "Using the default" (5.3): the template the task started from, else its type, else the
  // organisation, else the launch schedule, as `app.task_reminder_rules` resolves it when armed.
  const reminderTemplateId = mode.kind === "edit" ? mode.task.templateId : draft.templateId;
  const defaultReminders = taskDefaultReminders({
    template: reminderTemplateId ? (loaded.templateReminders[reminderTemplateId] ?? null) : null,
    type: type?.defaultReminders ?? null,
    organisation: loaded.orgReminders,
  });

  // L9: a refused field under "More options" opens it, so the message is never hidden.
  const moreHasError =
    Object.keys(customErrors).length > 0 ||
    (["reminders", "purpose", "description", "stages"] as const).some((key) =>
      Boolean(errors[key]),
    );

  const nameOf = (id: string) => people.get(id)?.name ?? loaded.leftNames?.[id] ?? "Someone";
  const chosenNames = draft.assigneeIds.map(nameOf);
  const primaryName = draft.primaryOwnerId ? nameOf(draft.primaryOwnerId) : null;
  const subtitle = type
    ? pickerSubtitle({
        typeName: type.name,
        event: isEvent,
        when,
        dueAt: dueDay && isISTTime(draft.dueTime) ? istInstant(dueDay, draft.dueTime) : null,
      })
    : "";
  const check: PickerCheck = !when
    ? "idle"
    : opening
      ? "opening"
      : checking
        ? "checking"
        : answered?.failed
          ? "failed"
          : "ready";
  const picker = (
    <PeoplePicker
      list={list}
      chosen={draft.assigneeIds}
      faces={faces}
      check={check}
      grouped={when?.kind === "event"}
      note={dayOffNote(eventDay ?? dueDay, loaded.weeklyOffDays, loaded.holidays)}
      onToggle={togglePerson}
      searchRef={search}
      className="flex-1"
    />
  );

  // What the check says of the people picked; nothing once it finds everyone free. Late, their chips say
  // nothing, so whoever is Busy is said here, in the room already kept.
  const notes = dayNotes(
    warnings,
    late && check === "ready"
      ? draft.assigneeIds.filter((id) => pickerRowOf(list, id)?.chips.includes("busy"))
      : [],
  );
  const dayCheck =
    draft.assigneeIds.length === 0 ? null : checking ? (
      <p className="text-muted-foreground flex items-center gap-1.5" data-slot="task-checking">
        <Loader2Icon className="size-3.5 animate-spin" aria-hidden />
        Checking their day…
      </p>
    ) : answered?.failed ? (
      <p className="text-muted-foreground" data-slot="task-check-failed">
        {CHECK_FAILED}
      </p>
    ) : notes.lines.length > 0 || notes.together.length > 0 ? (
      <ul className="flex flex-col gap-1" data-slot="task-warnings">
        {notes.lines.map((line) => (
          <li
            key={`${line.memberId}-${line.kind}`}
            data-slot="task-warning"
            data-kind={line.kind}
            data-member={line.memberId}
            className="text-attention"
          >
            <WarningWords name={nameOf(line.memberId)} warning={line} />
          </li>
        ))}
        {dueDay && notes.together.length > 0 ? (
          <li data-slot="task-busy" className="text-muted-foreground">
            <span className="font-medium">{notes.together.map(nameOf).join(", ")}:</span>{" "}
            {busyOn(dueDay)}
          </li>
        ) : null}
      </ul>
    ) : null;
  // The room of a late answer: the failed line, a line each for the first two people, or one clash.
  const { clash, lines } = widestWarnings({
    dueDate: dueDay,
    eventDate: eventDay,
    typeNames: types.filter((option) => option.kind === "event").map((option) => option.name),
    names: loaded.people.map((person) => person.name),
  });
  const checkRoom = late ? (
    <>
      <p>{CHECK_FAILED}</p>
      <ul className="flex flex-col gap-1">
        {draft.assigneeIds.slice(0, 2).map((id) => (
          <li key={id} className={STACK}>
            {lines.map((line) => (
              <WarningWords key={line.kind} name={nameOf(id)} warning={line} />
            ))}
          </li>
        ))}
      </ul>
      {clash ? <WarningWords name={nameOf(draft.assigneeIds[0]!)} warning={clash} /> : null}
    </>
  ) : null;

  // An event's deadline: the end of the event until it is set by hand (v6.0).
  const followed = isEvent && draft.dueFollowsEvent ? eventDeadline(draft, systemClock()) : null;
  const deadlineSet = isISODate(draft.dueDate) && isISTTime(draft.dueTime);
  const showDeadline =
    !isEvent ||
    !draft.dueFollowsEvent ||
    changingDeadline ||
    Boolean(errors.dueDate) ||
    Boolean(errors.dueTime);

  const deadlineFields = (
    <div className="flex flex-col gap-4 sm:flex-row" data-slot="task-deadline-fields">
      <FormField label="Deadline" error={errors.dueDate} className="min-w-0 flex-1">
        {(control) => (
          <DateInput
            {...control}
            name="dueDate"
            {...(creating ? { min: loaded.today } : {})}
            value={draft.dueDate}
            onChange={(event) => pickDeadline({ dueDate: event.target.value })}
            required
          />
        )}
      </FormField>
      <FormField label="Time (IST)" error={errors.dueTime} className="min-w-0 sm:w-40">
        {(control) => (
          <TimeInput
            {...control}
            name="dueTime"
            value={draft.dueTime}
            onChange={(event) => pickDeadline({ dueTime: event.target.value })}
            required
          />
        )}
      </FormField>
    </div>
  );

  const clientField = (
    <FormField
      label="Client (label)"
      hint={`${ROLE_LABELS.staff} see only the client's name and brand basics.`}
      error={errors.clientId}
      className="min-w-0"
    >
      {(control) => (
        <Select
          value={(clientOffered && draft.clientId) || (noClientYet ? "" : NO_CLIENT)}
          onValueChange={pickClient}
        >
          <SelectTrigger {...control} className="w-full" data-field="task-client">
            <SelectValue placeholder="Choose a client" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_CLIENT}>No client</SelectItem>
            {clients.map((client) => (
              <SelectItem key={client.id} value={client.id}>
                {client.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </FormField>
  );

  return (
    <form
      ref={form}
      onSubmit={submit}
      noValidate
      className="flex min-w-0 flex-col gap-4"
      data-slot="task-form"
    >
      {summary ? (
        // At the form's top: brought into view when the person is at its foot, by the button.
        <ErrorText ref={showInLayer} slot="form-alert">
          {summary.description ?? summary.title}
        </ErrorText>
      ) : null}

      <div className={cn("grid min-w-0 gap-4", type && "md:grid-cols-2 md:gap-6")}>
        <div className="flex min-w-0 flex-col gap-4" data-slot="task-fields">
          <FormField
            label="Type"
            error={errors.taskTypeId}
            hint={type ? undefined : "First, so the form asks only what this kind of task needs."}
          >
            {(control) => (
              <Select
                value={type?.id ?? ""}
                onOpenChange={(open) => {
                  if (open) toTitle.current = false;
                }}
                onValueChange={(value) => {
                  toTitle.current = !type && draft.title === "";
                  switchType(value, [
                    "taskTypeId",
                    "dueDate",
                    "dueTime",
                    "eventDate",
                    "eventStart",
                    "eventEnd",
                    "location",
                    "purpose",
                  ]);
                }}
              >
                <SelectTrigger
                  id={control.id}
                  className="w-full"
                  data-field="task-type"
                  aria-describedby={control["aria-describedby"]}
                  aria-invalid={control["aria-invalid"]}
                >
                  <SelectValue placeholder="Choose a type">
                    {type ? <TypeName type={type} /> : null}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent
                  // The first type chosen on a laptop: on with Title, without reaching for the mouse.
                  onCloseAutoFocus={(event) => {
                    const go = toTitle.current && onLaptop();
                    toTitle.current = false;
                    if (!go) return;
                    event.preventDefault();
                    titleInput.current?.focus();
                  }}
                >
                  {types.map((option) => (
                    <SelectItem
                      key={option.id}
                      value={option.id}
                      // The name at the row's start, what the type asks for at its end.
                      className="*:[span]:last:min-w-0 *:[span]:last:flex-1"
                    >
                      <span
                        className="flex w-full min-w-0 flex-wrap items-center justify-between gap-x-3"
                        data-slot="task-type-option"
                      >
                        <TypeName type={option} />
                        <span className="text-muted-foreground text-xs" data-slot="task-type-asks">
                          {taskTypeAsks(option)}
                        </span>
                      </span>
                    </SelectItem>
                  ))}
                  <p
                    className="text-muted-foreground border-border mt-1 border-t px-2 pt-2 pb-1 text-xs"
                    data-slot="task-type-note"
                  >
                    Types come from Settings → Task types. A new type shows here by itself.
                  </p>
                </SelectContent>
              </Select>
            )}
          </FormField>

          <FormField label="Title" error={errors.title} className={type ? "" : "opacity-65"}>
            {(control) => (
              <Input
                {...control}
                ref={titleInput}
                name="title"
                value={draft.title}
                maxLength={TITLE_MAX}
                autoComplete="off"
                onChange={(event) => update({ title: event.target.value }, ["title"])}
                // Nothing else is asked until the type is chosen (v6.0, type first).
                disabled={!type}
                required
              />
            )}
          </FormField>

          {type && isEvent ? (
            <>
              <div
                // From md up the form is half the dialog (the people list beside it), as narrow
                // as a phone: When takes its own row there too, so "Choose a time" fits.
                className="grid grid-cols-2 gap-4 sm:grid-cols-[1.4fr_1fr_1fr] md:grid-cols-2"
                data-slot="task-event-fields"
              >
                <FormField
                  label="When"
                  error={errors.eventDate}
                  className="col-span-2 min-w-0 sm:col-span-1 md:col-span-2"
                >
                  {(control) => (
                    <DateInput
                      {...control}
                      name="eventDate"
                      value={draft.eventDate}
                      onChange={(event) => update({ eventDate: event.target.value }, ["eventDate"])}
                      required
                    />
                  )}
                </FormField>
                <FormField label="From" error={errors.eventStart} className="min-w-0">
                  {(control) => (
                    <TimeInput
                      {...control}
                      name="eventStart"
                      value={draft.eventStart}
                      onChange={(event) =>
                        update({ eventStart: event.target.value }, ["eventStart", "eventEnd"])
                      }
                    />
                  )}
                </FormField>
                <FormField label="To" error={errors.eventEnd} className="min-w-0">
                  {(control) => (
                    <TimeInput
                      {...control}
                      name="eventEnd"
                      value={draft.eventEnd}
                      onChange={(event) =>
                        update({ eventEnd: event.target.value }, ["eventEnd", "eventStart"])
                      }
                    />
                  )}
                </FormField>
              </div>
              {/* Beside Where the two share the row; in a deadline type the client field keeps its
                  own height (a grow there stretched it to the people list's height). */}
              <div className="flex flex-col gap-4 sm:flex-row sm:*:flex-1">
                {type.hasLocation ? (
                  <FormField label="Where" error={errors.location} className="min-w-0 flex-1">
                    {(control) => (
                      <Input
                        {...control}
                        name="location"
                        value={draft.location}
                        maxLength={LOCATION_MAX}
                        autoComplete="off"
                        onChange={(event) => update({ location: event.target.value }, ["location"])}
                      />
                    )}
                  </FormField>
                ) : null}
                {clientField}
              </div>
            </>
          ) : null}

          {type && !isEvent ? (
            <>
              {deadlineFields}
              {clientField}
            </>
          ) : null}

          {type ? (
            <fieldset className="flex min-w-0 flex-col gap-3" data-slot="task-assignees">
              <legend className="mb-1.5 text-sm font-medium">Who&apos;s on it?</legend>
              <ul className="flex min-w-0 flex-wrap items-center gap-2">
                {draft.assigneeIds.map((id) => {
                  const name = nameOf(id);
                  // No word on a chip once their day's answer is late: it would push the next chip and
                  // "Add a person" along; the line under them says who is busy or what is wrong.
                  const short =
                    check === "ready" && !late ? (pickerRowOf(list, id)?.short ?? "") : "";
                  return (
                    <li
                      key={id}
                      data-slot="task-assignee"
                      data-member={id}
                      data-primary={draft.primaryOwnerId === id ? "" : undefined}
                      className="border-control-border flex max-w-full min-w-0 items-center gap-1.5 rounded-full border py-0.5 pr-0.5 pl-3"
                    >
                      <span className="min-w-0 truncate text-sm font-medium">{name}</span>
                      {loaded.leftNames?.[id] ? (
                        <span
                          className="text-muted-foreground shrink-0 text-xs"
                          data-slot="task-assignee-left"
                        >
                          left
                        </span>
                      ) : null}
                      {draft.primaryOwnerId === id && draft.assigneeIds.length > 1 ? (
                        <span className="text-muted-foreground shrink-0 text-xs">
                          Primary owner
                        </span>
                      ) : null}
                      {short ? (
                        <span
                          className={cn("shrink-0 text-xs", statusTone(short))}
                          data-slot="task-assignee-status"
                        >
                          {short}
                        </span>
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-11 shrink-0 rounded-full md:size-7"
                        aria-label={`Remove ${name}`}
                        onClick={() => togglePerson(id, false)}
                      >
                        <XIcon aria-hidden />
                      </Button>
                    </li>
                  );
                })}
                <li className="flex">
                  <Button
                    type="button"
                    variant="secondary"
                    className="h-11 rounded-full border-dashed px-3 md:h-(--button-h)"
                    aria-invalid={errors.assigneeIds ? true : undefined}
                    aria-haspopup={desktop ? undefined : "dialog"}
                    data-slot="add-person"
                    onClick={openPicker}
                  >
                    <PlusIcon aria-hidden />
                    Add a person
                  </Button>
                </li>
              </ul>
              {errors.assigneeIds ? (
                <ErrorText slot="field-error">{errors.assigneeIds}</ErrorText>
              ) : null}
              {draft.assigneeIds.length > 1 ? (
                <FormField label="Primary owner">
                  {(control) => (
                    <>
                      <Select
                        value={draft.primaryOwnerId}
                        onValueChange={(value) => update({ primaryOwnerId: value })}
                      >
                        <SelectTrigger
                          id={control.id}
                          className="w-full"
                          aria-describedby={`${control.id}-line`}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {draft.assigneeIds.map((id) => (
                            <SelectItem key={id} value={id}>
                              {nameOf(id)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <PeopleLine id={`${control.id}-line`} hint="Marks it done." room={checkRoom}>
                        {dayCheck}
                      </PeopleLine>
                    </>
                  )}
                </FormField>
              ) : (
                // PP-forms-6: one short line; the freelancer's coordinator rule is in the guide.
                <PeopleLine hint="The primary owner marks it done." room={checkRoom}>
                  {dayCheck}
                </PeopleLine>
              )}
            </fieldset>
          ) : null}

          {type && isEvent ? (
            <>
              <div
                className="border-border bg-muted/40 rounded-card soft:gap-2 soft:pr-1.5 flex items-center justify-between gap-3 border px-3 py-2"
                data-slot="task-done-by"
                data-follows={draft.dueFollowsEvent ? "" : undefined}
              >
                <p className="min-w-0 text-sm">
                  Done by{" "}
                  {followed ? (
                    <>
                      <span className="font-semibold">
                        {formatDateTime(istInstant(followed.date, followed.time), "EEE d MMM")}
                      </span>{" "}
                      <span className="text-muted-foreground">
                        · {followedDeadlineWords(followed.from, type.name)}
                      </span>
                    </>
                  ) : draft.dueFollowsEvent ? (
                    <span className="text-muted-foreground">
                      {followedDeadlineWords("end", type.name)}, once When is set
                    </span>
                  ) : deadlineSet ? (
                    <span className="font-semibold">
                      {formatDateTime(istInstant(draft.dueDate, draft.dueTime), "EEE d MMM")}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">the deadline you set below</span>
                  )}
                </p>
                {showDeadline ? null : (
                  <Button
                    type="button"
                    variant="secondary"
                    className="h-11 shrink-0 md:h-(--button-h)"
                    onClick={() => setChangingDeadline(true)}
                  >
                    Change
                  </Button>
                )}
              </div>
              {showDeadline ? deadlineFields : null}
            </>
          ) : null}

          {type ? (
            <MoreOptions collapsible={creating} forceOpen={moreHasError}>
              {templates.length > 0 ? (
                <FormField
                  label="Start from"
                  hint="A template sets the type, priority, stages and field defaults. You pick the people, the deadline and the client."
                >
                  {(control) => (
                    <Select
                      value={
                        templates.some((option) => option.id === draft.templateId)
                          ? draft.templateId
                          : NO_TEMPLATE
                      }
                      onValueChange={(value) => {
                        const template = templates.find((option) => option.id === value);
                        // "No template" keeps what one gave and records none.
                        if (template) {
                          change((currentDraft) => applyTemplate(currentDraft, template));
                        } else update({ templateId: "" });
                        setErrors({});
                      }}
                    >
                      <SelectTrigger
                        id={control.id}
                        className="w-full"
                        aria-describedby={control["aria-describedby"]}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NO_TEMPLATE}>No template</SelectItem>
                        {templates.map((template) => (
                          <SelectItem key={template.id} value={template.id}>
                            {template.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </FormField>
              ) : null}

              <FormField label="Priority">
                {(control) => (
                  <Select
                    value={draft.priority}
                    onValueChange={(value) => update({ priority: value as Priority })}
                  >
                    <SelectTrigger
                      id={control.id}
                      className="w-full"
                      aria-describedby={control["aria-describedby"]}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PRIORITIES.map((priority) => (
                        <SelectItem key={priority} value={priority}>
                          {PRIORITY_LABELS[priority]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FormField>

              <ReminderRulesEditor
                draft={draft.reminders}
                onChange={(reminders) => update({ reminders }, ["reminders"])}
                fallback={defaultReminders}
                disabled={pending}
                error={errors.reminders}
              />

              {isEvent ? (
                <FormField label="Purpose" error={errors.purpose}>
                  {(control) => (
                    <Textarea
                      {...control}
                      name="purpose"
                      rows={2}
                      maxLength={PURPOSE_MAX}
                      value={draft.purpose}
                      onChange={(event) => update({ purpose: event.target.value }, ["purpose"])}
                    />
                  )}
                </FormField>
              ) : null}

              {creating ? (
                loaded.isOwner ? (
                  <FormField
                    label="Checked first by"
                    hint={
                      approverName
                        ? `${approverName} checks it, then you approve it.`
                        : "Nobody: it comes straight to you."
                    }
                  >
                    {(control) => (
                      <Select
                        value={approverId || OWNER_APPROVES}
                        onValueChange={(value) =>
                          update({ approverId: value === OWNER_APPROVES ? "" : value })
                        }
                      >
                        <SelectTrigger
                          id={control.id}
                          className="w-full"
                          aria-describedby={control["aria-describedby"]}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={OWNER_APPROVES}>Nobody: you approve it</SelectItem>
                          {loaded.admins.map((admin) => (
                            <SelectItem key={admin.id} value={admin.id}>
                              {admin.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </FormField>
                ) : (
                  <p className="text-muted-foreground text-sm" data-slot="task-route">
                    You check it when it&apos;s done, then the Owner approves it.
                  </p>
                )
              ) : null}

              <FormField
                label="Description"
                hint="Optional. Links to a brief go here."
                error={errors.description}
              >
                {(control) => (
                  <Textarea
                    {...control}
                    name="description"
                    rows={3}
                    maxLength={DESCRIPTION_MAX}
                    value={draft.description}
                    onChange={(event) =>
                      update({ description: event.target.value }, ["description"])
                    }
                  />
                )}
              </FormField>

              {creating ? (
                <fieldset className="flex min-w-0 flex-col gap-2" data-slot="task-stage-fields">
                  <legend className="mb-1.5 text-sm font-medium">
                    Stages <span className="text-muted-foreground font-normal">(optional)</span>
                  </legend>
                  <ReorderNameList
                    names={draft.stages}
                    onChange={(stages) => update({ stages }, ["stages"])}
                    label="Stages"
                    itemLabel={(index) => `Stage ${index + 1}`}
                    removeLabel="Remove stage"
                    namePrefix="stage"
                    maxLength={STAGE_NAME_MAX}
                    slot="task-stage-field"
                  />
                  {errors.stages ? <ErrorText slot="field-error">{errors.stages}</ErrorText> : null}
                  {draft.stages.length < STAGES_MAX ? (
                    <AddNameButton onAdd={() => update({ stages: [...draft.stages, ""] })}>
                      Add stage
                    </AddNameButton>
                  ) : null}
                </fieldset>
              ) : null}

              <CustomFieldsForm
                definitions={definitions}
                values={draft.customFields}
                onChange={(customFields) => update({ customFields })}
                errors={customErrors}
                members={loaded.people.map((person) => ({ id: person.id, name: person.name }))}
                disabled={pending}
              />
            </MoreOptions>
          ) : null}
        </div>

        {type && desktop ? (
          <section
            aria-label="Who's on it?"
            data-slot="people-column"
            className="border-border flex min-w-0 flex-col gap-2 border-l pl-6 md:sticky md:top-0 md:h-[min(40rem,calc(100dvh-13rem))] md:self-start"
          >
            <div className="flex shrink-0 flex-col gap-0.5">
              <h3 className="text-sm font-medium">Who&apos;s on it?</h3>
              <p className="text-muted-foreground text-xs" data-slot="people-subtitle">
                {subtitle}
              </p>
            </div>
            {picker}
            {isEvent ? (
              <p className="text-muted-foreground shrink-0 text-xs" data-slot="people-follow-note">
                Follows the date and time you pick.
              </p>
            ) : null}
          </section>
        ) : null}
      </div>

      {type && !desktop ? (
        <PeopleSheet
          open={picking}
          onClose={() => setPicking(false)}
          subtitle={subtitle}
          chosenWords={chosenLine(chosenNames)}
        >
          {picker}
        </PeopleSheet>
      ) : null}

      {warnings.length > 0 || late ? (
        <div className={STACK}>
          {late ? <SummaryWords aria-hidden className="invisible select-none" count={2} /> : null}
          {warnings.length > 0 ? (
            <SummaryWords
              className="text-attention"
              data-slot="task-warning-summary"
              count={warnings.length}
            />
          ) : null}
        </div>
      ) : null}

      <ActionStatus action={action} />

      {/* Pinned on a laptop too since v6.0: with the people beside it the form is taller. */}
      <DialogFooter className="md:bg-popover sticky bottom-[calc(-1rem-var(--app-safe-bottom))] z-10 md:bottom-[calc(-1*var(--dialog-p)-var(--app-safe-bottom))] md:-mx-(--dialog-p) md:-mb-(--dialog-p) md:items-center md:border-t md:px-(--dialog-p) md:py-3">
        {type ? (
          <p
            className="text-muted-foreground min-w-0 truncate text-sm max-md:hidden md:flex-1"
            data-slot="task-chosen"
          >
            {chosenOwnerLine(draft.assigneeIds.length, primaryName)}
          </p>
        ) : null}
        <Button
          type="button"
          variant="secondary"
          onClick={onCancel}
          disabled={pending}
          data-dismiss=""
        >
          Cancel
        </Button>
        <Button
          variant="primary"
          type="submit"
          disabled={!type || savingWaits || (!creating && !dirty)}
          pending={pending}
          pendingLabel={creating ? "Creating…" : "Saving…"}
        >
          {creating ? "Create task" : "Save changes"}
        </Button>
      </DialogFooter>
    </form>
  );
}

const CHECK_FAILED = "Their day could not be checked. You can still save.";

/** Everything in it lies in one place, the tallest and the widest giving the size. */
const STACK = "grid grid-cols-1 *:col-start-1 *:row-start-1";

/**
 * An overlap reads as one sentence ("Ravi clashes with Shoot …"; owner, 10 Dec 2026); the others as
 * "Ravi: On leave on Mon 14 Dec".
 */
function WarningWords({ name, warning }: { name: string; warning: WarningLine }) {
  return (
    <span className="flex items-start gap-1.5">
      <AlertTriangleIcon className="mt-px size-3.5 shrink-0" aria-hidden />
      <span>
        <span className="font-medium">
          {name}
          {warning.kind === "overlap" ? "" : ":"}
        </span>{" "}
        {warning.text}
      </span>
    </span>
  );
}

function SummaryWords({
  count,
  className,
  ...props
}: { count: number } & React.ComponentProps<"p">) {
  return (
    <p className={cn("flex items-start gap-1.5 text-sm", className)} {...props}>
      <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        {count === 1
          ? "1 warning. Saving keeps the person on the task and records that you saw it."
          : `${count} warnings. Saving keeps the people on the task and records that you saw them.`}
      </span>
    </p>
  );
}

/**
 * The line under the people: who marks the task done and, in its place, their day's check and what
 * it found, read out as it lands. The hint keeps its room while it is unseen, and so does `room`,
 * what a late answer may say: neither is read out, found or selected.
 */
function PeopleLine({
  id,
  hint,
  room,
  children,
}: {
  id?: string;
  hint: string;
  room: ReactNode;
  children: ReactNode;
}) {
  return (
    <div id={id} className={cn("items-start text-xs", STACK)}>
      <p className={cn("text-muted-foreground", children && "invisible")} data-slot="assign-hint">
        {hint}
      </p>
      {room ? (
        <div aria-hidden className={cn("invisible select-none", STACK)}>
          {room}
        </div>
      ) : null}
      <div aria-live="polite">{children}</div>
    </div>
  );
}

/**
 * L9 (v1.8 V4), as it stands since v6.0 (type first): a new task asks its type, title, dates,
 * client and people in the open; the rest (Start from, priority, reminders, an event's purpose,
 * who checks it, the description, stages and custom fields) sits under "More options", a native
 * `<details>` (a view control: no history, §14.2 d). Its fields stay in the form while closed,
 * with their defaults (Medium, the default reminders). It opens by itself when one of its fields
 * is refused. Editing a task shows every field, as before.
 */
function MoreOptions({
  collapsible,
  forceOpen,
  children,
}: {
  collapsible: boolean;
  forceOpen: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  if (!collapsible) return <>{children}</>;
  return (
    <details
      data-slot="task-more-options"
      open={open || forceOpen}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="group/more border-border rounded-card border"
    >
      <summary className="pressable-row focus-visible:ring-ring flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-col py-2">
          More options
          <span className="text-muted-foreground text-xs font-normal">
            Template, priority, reminders, description, stages
          </span>
        </span>
        <ChevronDownIcon
          aria-hidden
          className="text-muted-foreground size-4 shrink-0 transition-transform group-open/more:rotate-180"
        />
      </summary>
      <div className="border-border flex min-w-0 flex-col gap-4 border-t px-3 pt-3 pb-3">
        {children}
      </div>
    </details>
  );
}
