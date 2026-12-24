"use client";

import { ChevronDownIcon } from "lucide-react";
import { type FormEvent, type ReactNode, startTransition, useActionState, useState } from "react";
import { toast } from "sonner";

import type { Result } from "@/core/errors";
import {
  draftFromRules,
  LAUNCH_REMINDERS,
  type ReminderDraft,
  rulesFromDraft,
} from "@/core/lib/reminder-rules";
import { answered } from "@/core/ui/action/answered";
import { ErrorText } from "@/core/ui/composites/error-text";
import { FormField } from "@/core/ui/composites/form-field";
import { ReminderRulesEditor } from "@/core/ui/composites/reminder-rules-editor";
import { StickyActions } from "@/core/ui/composites/sticky-actions";
import { Button } from "@/core/ui/primitives/button";
import { Input } from "@/core/ui/primitives/input";
import { TimeInput } from "@/core/ui/primitives/date-time-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/core/ui/primitives/select";
import { isWeekdayIndex, type WeekdayIndex } from "@/core/time";

import { updateThresholds } from "../actions/settings";
import type { UpdateThresholdsInput } from "../domain/schemas";
import {
  lateExample,
  thresholdGroupSummaries,
  type Thresholds,
  weeklyDigestChoices,
} from "../domain/settings";
import { FormError } from "./form-error";

/**
 * The timings that drive reminders and escalations (PRODUCT §7, WORKFLOWS §9), and the workload
 * warning the task dialog shows (4.3, kickoff 4 decision 11), and the Owner's quiet hours (5B
 * decision 6), and the organisation's default task reminders (5.3: the level under every type and
 * template; "Using the default" while empty, which is the launch schedule).
 * Changing one never rewrites what already happened — each job reads the value when it runs; a
 * task's reminders are worked out when it is created or its deadline moves.
 */
export function ThresholdsForm({ thresholds }: { thresholds: Thresholds }) {
  // Re-seeded from the saved values when they change (a save here, or on another device, re-read
  // with the screen; 6b.17a), but **never while an edit is unsaved**: the remount put back an edit
  // typed straight after a save, between its "Thresholds saved" and the refresh (v2.0 X6 review,
  // fixed in v7.0). An edit since the last Save, or a Save that was refused, keeps the form as
  // typed; the next Save stores it, and the last save wins (owner Q4, 14 Nov 2026).
  const saved = JSON.stringify(thresholds);
  const [seen, setSeen] = useState(saved);
  const [seed, setSeed] = useState(0);
  const [edited, setEdited] = useState(false);
  if (saved !== seen) {
    setSeen(saved);
    if (!edited) setSeed((value) => value + 1);
  }
  return (
    <ThresholdsFields
      key={seed}
      thresholds={thresholds}
      onEdit={() => setEdited(true)}
      onSave={() => setEdited(false)}
    />
  );
}

function ThresholdsFields({
  thresholds,
  onEdit,
  onSave,
}: {
  thresholds: Thresholds;
  onEdit: () => void;
  onSave: () => void;
}) {
  const [reminders, setReminders] = useState<ReminderDraft>(() =>
    draftFromRules(thresholds.defaultTaskReminders),
  );
  const [remindersBlocked, setRemindersBlocked] = useState(false);
  const [digestDay, setDigestDay] = useState<WeekdayIndex>(thresholds.weeklyDigestDay);
  // v1.9 W4: the working hours' switch and start (for "Started at 10:16 counts as late"), and the
  // high-priority reminder times, a short list of times (1 to 8).
  const [hoursOn, setHoursOn] = useState(thresholds.workingHoursOn);
  const [startTime, setStartTime] = useState(thresholds.workStartTime);
  const [grace, setGrace] = useState(String(thresholds.lateGraceMinutes));
  const [highTimes, setHighTimes] = useState<string[]>(thresholds.approvalReminderHighTimes);
  const [state, formAction, pending] = useActionState(
    async (_previous: Result<null> | null, formData: FormData) => {
      const value = (name: string) => String(formData.get(name) ?? "");
      const result = await answered(() =>
        updateThresholds({
          logoutReminderTime: value("logoutReminderTime"),
          endDayCutoffTime: value("endDayCutoffTime"),
          ackRepeatHours: value("ackRepeatHours"),
          ackEscalateHours: value("ackEscalateHours"),
          ackEscalateOwnerHours: value("ackEscalateOwnerHours"),
          overdueEscalateHours: value("overdueEscalateHours"),
          emailDailyCapPerMember: value("emailDailyCapPerMember"),
          workloadWarningThreshold: value("workloadWarningThreshold"),
          quietHoursStart: value("quietHoursStart"),
          quietHoursEnd: value("quietHoursEnd"),
          defaultTaskReminders: readList(value("defaultTaskReminders")),
          weeklyDigestDay: value("weeklyDigestDay"),
          itemOverdueEscalateHours: value("itemOverdueEscalateHours"),
          cycleDecideEscalateDays: value("cycleDecideEscalateDays"),
          workingHoursOn: value("workingHoursOn") === "on",
          workStartTime: value("workStartTime"),
          workEndTime: value("workEndTime"),
          lateGraceMinutes: value("lateGraceMinutes"),
          earlyLeaveWaitMinutes: value("earlyLeaveWaitMinutes"),
          approvalReminderUrgentMinutes: value("approvalReminderUrgentMinutes"),
          approvalReminderHighTimes: formData
            .getAll("approvalReminderHighTimes")
            .map((time) => String(time)),
          approvalReminderDailyTime: value("approvalReminderDailyTime"),
        }),
      );
      if (result.ok) toast.success("Thresholds saved");
      // Refused: what was typed is still unsaved, so a re-read must not replace it.
      else onEdit();
      return result;
    },
    null,
  );
  const error = state && !state.ok ? state.error : null;
  // Submitted through onSubmit, not the form's `action`: React resets a form's uncontrolled
  // fields after an `action` runs, failures included, so a refused save (a field error) used to
  // put every other edit back to the saved value, and the next Save stored what nobody typed.
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // A reminder row that needs fixing says so under itself; nothing is sent until it is fixed.
    if (rulesFromDraft(reminders) === null) {
      setRemindersBlocked(true);
      return;
    }
    const data = new FormData(event.currentTarget);
    onSave();
    startTransition(() => formAction(data));
  }
  const fieldErrors = error?.fieldErrors ?? {};
  const hasError = (keys: readonly string[]) =>
    Object.keys(fieldErrors).some((key) => keys.some((name) => key.startsWith(name)));
  const summaries = thresholdGroupSummaries(thresholds);
  const remindersError =
    Object.entries(fieldErrors).find(([key]) => key.startsWith("defaultTaskReminders"))?.[1]?.[0] ??
    (remindersBlocked && rulesFromDraft(reminders) === null
      ? "Fix the reminders, or use the default."
      : undefined);

  return (
    // Any typing, tick or choice is an edit (`onInput` for the native fields; the lists and the
    // weekday call `onEdit` themselves).
    <form onSubmit={submit} onInput={onEdit} noValidate className="flex flex-col gap-4">
      <FormError error={error} />
      <p className="text-muted-foreground text-sm">
        Open a group to change it. Save keeps every group&apos;s changes at once.
      </p>
      <ThresholdGroup
        id="working-day"
        title="Working day"
        summary={summaries["working-day"]}
        forceOpen={hasError([
          "logoutReminderTime",
          "endDayCutoffTime",
          "workStartTime",
          "workEndTime",
          "lateGraceMinutes",
          "earlyLeaveWaitMinutes",
        ])}
      >
        <label
          data-slot="working-hours-switch"
          className="border-border rounded-tile flex min-h-11 cursor-pointer items-start gap-3 border px-3 py-2.5"
        >
          <input
            type="checkbox"
            name="workingHoursOn"
            checked={hoursOn}
            onChange={(event) => setHoursOn(event.target.checked)}
            className="accent-strong mt-0.5 size-5 shrink-0"
          />
          <span className="flex flex-col">
            <span className="text-sm font-medium">Working hours</span>
            <span className="text-muted-foreground text-sm">
              Late starts, the day&apos;s end time and &ldquo;Ask to leave early&rdquo;. Off, Start
              day and End day work as they did before.
            </span>
          </span>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Work starts" hint="IST." error={fieldErrors.workStartTime}>
            {(control) => (
              <TimeInput
                {...control}
                name="workStartTime"
                value={startTime}
                onChange={(event) => setStartTime(event.target.value)}
                className="max-w-40"
                required
              />
            )}
          </FormField>
          <FormField
            label="Work ends"
            hint="IST. A later shoot or Stay until moves a person's end later."
            error={fieldErrors.workEndTime}
          >
            {(control) => (
              <TimeInput
                {...control}
                name="workEndTime"
                defaultValue={thresholds.workEndTime}
                className="max-w-40"
                required
              />
            )}
          </FormField>
          <FormField
            label="Late after (minutes)"
            hint={lateExample(startTime, Number(grace)) ?? "0 to 120."}
            error={fieldErrors.lateGraceMinutes}
          >
            {(control) => (
              <Input
                {...control}
                name="lateGraceMinutes"
                type="number"
                inputMode="numeric"
                min={0}
                max={120}
                value={grace}
                onChange={(event) => setGrace(event.target.value)}
                required
              />
            )}
          </FormField>
          <FormField
            label="No answer to an early leave after (minutes)"
            hint="Then the person can end their day; it's marked “Left early, not answered”."
            error={fieldErrors.earlyLeaveWaitMinutes}
          >
            {(control) => (
              <Input
                {...control}
                name="earlyLeaveWaitMinutes"
                type="number"
                inputMode="numeric"
                min={5}
                max={240}
                defaultValue={thresholds.earlyLeaveWaitMinutes}
                required
              />
            )}
          </FormField>
        </div>
        <FormField
          label="End-of-day reminder"
          hint="IST. Anyone who started their day and hasn't ended it gets a nudge: end it, or carry on."
          error={fieldErrors.logoutReminderTime}
        >
          {(control) => (
            <TimeInput
              {...control}
              name="logoutReminderTime"
              defaultValue={thresholds.logoutReminderTime}
              className="max-w-40"
              required
            />
          )}
        </FormField>
        <FormField
          label="Late End day until"
          hint="IST, the next morning. Until then a day left open can still be ended; after it, it stays “End of day not recorded” and late work goes in an overtime note."
          error={fieldErrors.endDayCutoffTime}
        >
          {(control) => (
            <TimeInput
              {...control}
              name="endDayCutoffTime"
              defaultValue={thresholds.endDayCutoffTime}
              className="max-w-40"
              required
            />
          )}
        </FormField>
      </ThresholdGroup>

      <ThresholdGroup
        id="approvals"
        title="Approvals"
        summary={summaries.approvals}
        description="Reminders about tasks waiting for your approval. Working days only; quiet hours respected; never emailed."
        forceOpen={hasError([
          "approvalReminderUrgentMinutes",
          "approvalReminderHighTimes",
          "approvalReminderDailyTime",
        ])}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="Urgent tasks: remind every (minutes)"
            hint="Within the working hours, one reminder per task. 15 to 480."
            error={fieldErrors.approvalReminderUrgentMinutes}
          >
            {(control) => (
              <Input
                {...control}
                name="approvalReminderUrgentMinutes"
                type="number"
                inputMode="numeric"
                min={15}
                max={480}
                defaultValue={thresholds.approvalReminderUrgentMinutes}
                required
              />
            )}
          </FormField>
          <FormField
            label="Medium and low: once a day at"
            hint="IST. Leave and attendance waiting join this one as a line each."
            error={fieldErrors.approvalReminderDailyTime}
          >
            {(control) => (
              <TimeInput
                {...control}
                name="approvalReminderDailyTime"
                defaultValue={thresholds.approvalReminderDailyTime}
                className="max-w-40"
                required
              />
            )}
          </FormField>
        </div>
        <fieldset className="flex flex-col gap-2" data-slot="high-times">
          <legend className="mb-1 text-sm font-medium">High priority: remind at</legend>
          <p className="text-muted-foreground -mt-1 text-sm">
            IST, grouped into one reminder. 1 to 8 times.
          </p>
          {highTimes.map((time, index) => (
            <div key={index} className="flex items-center gap-2">
              <TimeInput
                name="approvalReminderHighTimes"
                aria-label={`High-priority reminder ${index + 1}`}
                value={time}
                onChange={(event) =>
                  setHighTimes((times) =>
                    times.map((other, at) => (at === index ? event.target.value : other)),
                  )
                }
                className="max-w-40"
                required
              />
              {highTimes.length > 1 ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    onEdit();
                    setHighTimes((times) => times.filter((_, at) => at !== index));
                  }}
                  aria-label={`Remove reminder ${index + 1}`}
                >
                  Remove
                </Button>
              ) : null}
            </div>
          ))}
          {highTimes.length < 8 ? (
            <Button
              type="button"
              variant="secondary"
              className="self-start"
              onClick={() => {
                onEdit();
                setHighTimes((times) => [...times, "16:00"]);
              }}
            >
              Add a time
            </Button>
          ) : null}
          {fieldErrors.approvalReminderHighTimes ? (
            <ErrorText alert={false}>{fieldErrors.approvalReminderHighTimes[0]}</ErrorText>
          ) : null}
        </fieldset>
      </ThresholdGroup>

      <ThresholdGroup
        id="tasks"
        title="Tasks"
        summary={summaries.tasks}
        forceOpen={
          hasError([
            "ackRepeatHours",
            "ackEscalateHours",
            "ackEscalateOwnerHours",
            "overdueEscalateHours",
            "workloadWarningThreshold",
            "defaultTaskReminders",
          ]) || remindersError !== undefined
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="Acknowledgement reminder (hours)"
            hint="How often an assignee who hasn't noted a task is reminded."
            error={fieldErrors.ackRepeatHours}
          >
            {(control) => (
              <Input
                {...control}
                name="ackRepeatHours"
                type="number"
                inputMode="numeric"
                min={1}
                max={240}
                defaultValue={thresholds.ackRepeatHours}
                required
              />
            )}
          </FormField>
          <FormField
            label="Escalate to the Admin after (hours)"
            hint="Level 1: the approving Admin, or the creator."
            error={fieldErrors.ackEscalateHours}
          >
            {(control) => (
              <Input
                {...control}
                name="ackEscalateHours"
                type="number"
                inputMode="numeric"
                min={1}
                max={240}
                defaultValue={thresholds.ackEscalateHours}
                required
              />
            )}
          </FormField>
          <FormField
            label="Escalate to the Owner after (hours)"
            hint="Level 2, so never sooner than the Admin escalation."
            error={fieldErrors.ackEscalateOwnerHours}
          >
            {(control) => (
              <Input
                {...control}
                name="ackEscalateOwnerHours"
                type="number"
                inputMode="numeric"
                min={1}
                max={240}
                defaultValue={thresholds.ackEscalateOwnerHours}
                required
              />
            )}
          </FormField>
          <FormField
            label="Overdue escalation (hours)"
            hint="Past the deadline with nothing submitted: the Admin and the Owner."
            error={fieldErrors.overdueEscalateHours}
          >
            {(control) => (
              <Input
                {...control}
                name="overdueEscalateHours"
                type="number"
                inputMode="numeric"
                min={1}
                max={240}
                defaultValue={thresholds.overdueEscalateHours}
                required
              />
            )}
          </FormField>
          <FormField
            label="Workload warning (tasks due that day)"
            hint="Assigning someone who already has this many open tasks due that day shows a warning. It never blocks."
            error={fieldErrors.workloadWarningThreshold}
          >
            {(control) => (
              <Input
                {...control}
                name="workloadWarningThreshold"
                type="number"
                inputMode="numeric"
                min={1}
                max={50}
                defaultValue={thresholds.workloadWarningThreshold}
                required
              />
            )}
          </FormField>
        </div>
        <section aria-labelledby="default-reminders" className="flex flex-col gap-3">
          <div>
            <h3 id="default-reminders" className="text-sm font-medium">
              Default reminders
            </h3>
            <p className="text-muted-foreground text-sm">
              Before a task&apos;s deadline, for every task whose type and template have none of
              their own. The overdue reminder and the escalations are fixed.
            </p>
          </div>
          <ReminderRulesEditor
            draft={reminders}
            onChange={(next) => {
              onEdit();
              setReminders(next);
              setRemindersBlocked(false);
            }}
            fallback={LAUNCH_REMINDERS}
            disabled={pending}
            error={remindersError}
          />
          <input
            type="hidden"
            name="defaultTaskReminders"
            value={JSON.stringify(rulesFromDraft(reminders) ?? [])}
          />
        </section>
      </ThresholdGroup>

      <ThresholdGroup
        id="client-work"
        title="Client work"
        summary={summaries["client-work"]}
        description="The client's Admin is told first, at 8 am. If it still isn't done, you are told, naming the Admin."
        forceOpen={hasError(["itemOverdueEscalateHours", "cycleDecideEscalateDays"])}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="Overdue deliverable → you after (hours)"
            hint="From the Admin's 8 am notice. 1 to 168."
            error={fieldErrors.itemOverdueEscalateHours}
          >
            {(control) => (
              <Input
                {...control}
                name="itemOverdueEscalateHours"
                type="number"
                inputMode="numeric"
                min={1}
                max={168}
                defaultValue={thresholds.itemOverdueEscalateHours}
                required
              />
            )}
          </FormField>
          <FormField
            label="Undecided period → you after (days)"
            hint="After the period ended with unfinished deliverables left undecided. 1 to 30."
            error={fieldErrors.cycleDecideEscalateDays}
          >
            {(control) => (
              <Input
                {...control}
                name="cycleDecideEscalateDays"
                type="number"
                inputMode="numeric"
                min={1}
                max={30}
                defaultValue={thresholds.cycleDecideEscalateDays}
                required
              />
            )}
          </FormField>
        </div>
      </ThresholdGroup>

      <ThresholdGroup
        id="notifications"
        title="Notifications"
        summary={summaries.notifications}
        forceOpen={hasError([
          "quietHoursStart",
          "quietHoursEnd",
          "emailDailyCapPerMember",
          "weeklyDigestDay",
        ])}
      >
        <section aria-labelledby="quiet-hours" className="flex flex-col gap-3">
          <div>
            <h3 id="quiet-hours" className="text-sm font-medium">
              Quiet hours
            </h3>
            <p className="text-muted-foreground text-sm">
              IST, for everyone. Notifications that arrive in these hours wait and come as one
              summary when they end. Emails and the in-app list aren&apos;t held, and a test
              notification ignores them.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Quiet from" error={fieldErrors.quietHoursStart}>
              {(control) => (
                <TimeInput
                  {...control}
                  name="quietHoursStart"
                  defaultValue={thresholds.quietHoursStart}
                  className="max-w-40"
                  required
                />
              )}
            </FormField>
            <FormField
              label="Quiet until"
              hint="The next morning when it is earlier than the start."
              error={fieldErrors.quietHoursEnd}
            >
              {(control) => (
                <TimeInput
                  {...control}
                  name="quietHoursEnd"
                  defaultValue={thresholds.quietHoursEnd}
                  className="max-w-40"
                  required
                />
              )}
            </FormField>
          </div>
        </section>
        <FormField
          label="Email cap per person per day"
          hint="Invites, email changes and escalations are sent anyway."
          error={fieldErrors.emailDailyCapPerMember}
        >
          {(control) => (
            <Input
              {...control}
              name="emailDailyCapPerMember"
              type="number"
              inputMode="numeric"
              min={0}
              max={200}
              defaultValue={thresholds.emailDailyCapPerMember}
              required
            />
          )}
        </FormField>
        <section aria-labelledby="weekly-summary" className="flex flex-col gap-3">
          <div>
            <h3 id="weekly-summary" className="text-sm font-medium">
              Weekly summary
            </h3>
            <p className="text-muted-foreground text-sm">
              Your week by email, built from the saved end-of-day reports: at 8 am on this day, or
              as soon as the last day&apos;s report is saved if that is later.
            </p>
          </div>
          <FormField label="Sent on" error={fieldErrors.weeklyDigestDay}>
            {(control) => (
              <Select
                value={String(digestDay)}
                onValueChange={(next) => {
                  const day = Number(next);
                  if (isWeekdayIndex(day)) {
                    onEdit();
                    setDigestDay(day);
                  }
                }}
              >
                <SelectTrigger
                  id={control.id}
                  className="w-full max-w-60"
                  aria-describedby={control["aria-describedby"]}
                  aria-invalid={control["aria-invalid"]}
                  // Not `data-slot`: the trigger's own `data-slot="select-trigger"` carries the
                  // phone's 44px height and 16px text (globals.css), and a prop would replace it.
                  data-field="weekly-digest-day"
                >
                  {/* The chosen day's name from the server render on, not only once the list has
                      hydrated: an empty trigger was a 42px, nameless target until then. */}
                  <SelectValue placeholder="Choose a day">
                    {weeklyDigestChoices(digestDay).find((choice) => choice.checked)?.label}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {weeklyDigestChoices(digestDay).map((choice) => (
                    <SelectItem key={choice.value} value={String(choice.value)}>
                      {choice.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FormField>
          <input type="hidden" name="weeklyDigestDay" value={digestDay} />
        </section>
      </ThresholdGroup>

      {/* P5: Save stays in reach on a laptop too, at the bottom of the window while a group's
          fields scroll under it (on a phone it is the usual bar above the bottom nav). */}
      <StickyActions className="md:bg-background/95 md:border-border soft:bottom-(--app-gap) soft:ms-auto soft:w-fit soft:rounded-full soft:border soft:border-edge soft:bg-popover soft:p-1.5 soft:shadow-floating md:sticky md:bottom-0 md:z-20 md:border-t md:py-3">
        <Button variant="primary" type="submit" pending={pending} pendingLabel="Saving…">
          Save thresholds
        </Button>
      </StickyActions>
    </form>
  );
}

/** The hidden field's list: written by this form from a checked draft; the action checks again. */
function readList(text: string): UpdateThresholdsInput["defaultTaskReminders"] {
  return JSON.parse(text) as UpdateThresholdsInput["defaultTaskReminders"];
}

/**
 * The groups open in this page view: a save re-reads the screen and can re-seed the form
 * (`ThresholdsForm`, 6b.17a), which must not fold the group being edited. Cleared on a full load.
 */
const OPEN_GROUPS = new Set<string>();

/**
 * One Thresholds group (6b.6, v1.8 V4): a row with the group's name and a one-line summary of its
 * saved values; tapped, it opens in place (native `<details>`: a view control, no history,
 * §14.2 d) to show its fields. The fields stay in the one form while closed, so the sticky Save
 * (P5) keeps every group's changes; a group whose field was refused opens by itself.
 */
function ThresholdGroup({
  id,
  title,
  summary,
  description,
  forceOpen,
  children,
}: {
  id: string;
  title: string;
  summary: string;
  description?: string;
  forceOpen: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(() => OPEN_GROUPS.has(id));
  return (
    <details
      id={id}
      data-slot="threshold-group"
      open={open || forceOpen}
      onToggle={(event) => {
        const next = event.currentTarget.open;
        if (next) OPEN_GROUPS.add(id);
        else OPEN_GROUPS.delete(id);
        setOpen(next);
      }}
      className="border-border bg-card rounded-card group/threshold border"
    >
      <summary className="pressable-row focus-visible:ring-ring flex min-h-16 cursor-pointer list-none items-center gap-3 px-4 py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-name">{title}</span>
          <span
            className="text-muted-foreground text-(length:--fact-size) leading-(--fact-line)"
            data-slot="threshold-summary"
          >
            {summary}
          </span>
        </span>
        <ChevronDownIcon
          aria-hidden
          className="text-muted-foreground size-4 shrink-0 transition-transform group-open/threshold:rotate-180"
        />
      </summary>
      <div className="border-border flex flex-col gap-4 border-t px-4 pt-3 pb-4">
        {description ? <p className="text-muted-foreground text-sm">{description}</p> : null}
        {children}
      </div>
    </details>
  );
}
