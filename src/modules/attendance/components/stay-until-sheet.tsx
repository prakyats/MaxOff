"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { ResultError } from "@/core/errors";
import { addISTDays, formatWallTime, todayIST } from "@/core/time";
import { ActionStatus } from "@/core/ui/action/action-status";
import { useAction } from "@/core/ui/action/use-action";
import { ErrorText } from "@/core/ui/composites/error-text";
import { FormField } from "@/core/ui/composites/form-field";
import { Button } from "@/core/ui/primitives/button";
import { DateInput, TimeInput } from "@/core/ui/primitives/date-time-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/core/ui/primitives/dialog";
import { describeError, toastResult } from "@/core/ui/toast";

import { clearStayPlan, setStayPlan, setStayUntil } from "../actions/hours";
import { STAY_DAYS_AHEAD, stayDay, type StayOn } from "../domain/stay-plans";

/** Who the sheet is for, and the times it starts from (`HH:MM`, IST). */
export type StayUntilTarget = {
  memberId: string;
  name: string;
  /** `org_settings.work_end_time`: Stay until must be after it. */
  workEnd: string;
  /** Everyone today: today's Stay until, when one is set. */
  current: string | null;
  /** From the person's page (v7.2): the day is part of the sheet. Everyone today's is about today alone. */
  ahead?: StayAhead | undefined;
};

export type StayAhead = {
  /** The day it opens on: the one being changed, or tomorrow for a new one. */
  day: string;
  /** The one being changed, set ahead of its day. */
  planId: string | null;
  /** Every day already set: the sheet says what stands on the day that is chosen. */
  set: readonly StayOn[];
};

/**
 * "Stay until" (v1.9 W4; the working-hours sample §3; WORKFLOWS §1: the Owner only): a time later
 * today, after the end time; the person is told at once. **Set ‹time›** saves it; the outline
 * button keeps the end time as it is, or, once a Stay until is set, takes it away ("Back to
 * 6:00 pm"). One layer, a bottom sheet on a phone (§14.2 a). **From the person's page it has a day
 * too** (v7.2, owner 23 Dec 2026): today or up to 60 days ahead, one day at a time.
 */
export function StayUntilSheet({
  target,
  onOpenChange,
}: {
  target: StayUntilTarget | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={target !== null} onOpenChange={onOpenChange}>
      <DialogContent data-slot="stay-until-sheet">
        {target ? (
          <StayForm
            key={target.ahead?.planId ?? target.memberId}
            target={target}
            onClose={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function StayForm({ target, onClose }: { target: StayUntilTarget; onClose: () => void }) {
  const router = useRouter();
  const today = todayIST();
  // Null on Everyone today: that sheet is about today.
  const [day, setDay] = useState(target.ahead?.day ?? null);
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<ResultError | null>(null);
  const set = target.ahead?.set ?? [];
  // What stands on the chosen day: the sentence, the first time and the left button are about it.
  const chosen: StayOn | null = target.ahead
    ? (set.find((one) => one.workDate === day) ?? null)
    : target.current
      ? { id: null, workDate: today, time: target.current, counts: true }
      : null;
  const changing = set.find((one) => one.id !== null && one.id === target.ahead?.planId);
  const until = typed ?? chosen?.time ?? changing?.time ?? laterBy(target.workEnd, 120);
  const endWords = formatWallTime(target.workEnd);
  /** "Ravi was asked to stay until 8 pm on Thu 24 Dec"; Everyone today's words stay as they are. */
  function saidAfter(clear: boolean): string {
    if (day === null) {
      return clear
        ? `${target.name}'s day ends at ${endWords} again`
        : `${target.name} was asked to stay until ${safeWords(until)}`;
    }
    const first = target.name.trim().split(/\s+/)[0] ?? target.name;
    const on = day === today ? "today" : `on ${stayDay(day, today)}`;
    if (!clear) return `${first} was asked to stay until ${safeWords(until)} ${on}`;
    return chosen?.counts === false
      ? `${first} isn't asked to stay ${on} any more`
      : `${first}'s day ends at ${endWords} ${on} again`;
  }
  const action = useAction(async (clear: boolean) => {
    const { memberId } = target;
    const result = clear
      ? chosen?.id
        ? await clearStayPlan({ planId: chosen.id })
        : await setStayUntil({ memberId, until: null })
      : day === null
        ? await setStayUntil({ memberId, until })
        : await setStayPlan({
            memberId,
            workDate: day,
            until,
            planId: target.ahead?.planId ?? null,
          });
    if (!result.ok) {
      toastResult(result);
      setError(result.error);
      return;
    }
    // Worded only now: a day that was emptied is refused above, and has no words.
    toastResult(result, { success: saidAfter(clear) });
    onClose();
    router.refresh();
  });
  const { pending } = action;
  const summary = error && !error.fieldErrors ? describeError(error) : null;

  const time = (
    <FormField
      label="Stay until"
      hint={day === null ? `Later today, after ${endWords}.` : undefined}
      error={error?.fieldErrors?.until}
      className={day === null ? "" : "min-w-0 flex-[2_1_7.5rem]"}
    >
      {(control) => (
        <TimeInput
          {...control}
          name="until"
          value={until}
          onChange={(event) => {
            setTyped(event.target.value);
            setError(null);
          }}
          className={day === null ? "max-w-40" : undefined}
          required
        />
      )}
    </FormField>
  );

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        action.run(false);
      }}
    >
      <DialogHeader>
        <DialogTitle>{target.name} · Stay until</DialogTitle>
        <DialogDescription>
          {chosen?.counts === false
            ? "They'll be told right away."
            : `Their day ends at ${chosen ? safeWords(chosen.time) : endWords}. They'll be told right away.`}
        </DialogDescription>
      </DialogHeader>
      {summary ? (
        <ErrorText slot="form-alert">{summary.description ?? summary.title}</ErrorText>
      ) : null}
      {day === null ? (
        time
      ) : (
        // Side by side from a 360 px phone, with room for "Wed 20 Jan 2027" in the day; at large text the
        // time drops under it.
        <div className="flex flex-wrap gap-3">
          <FormField
            label="Day"
            error={error?.fieldErrors?.workDate}
            className="min-w-0 flex-[3_1_11.5rem]"
          >
            {(control) => (
              <DateInput
                {...control}
                name="workDate"
                value={day}
                min={today}
                max={addISTDays(today, STAY_DAYS_AHEAD)}
                onChange={(event) => {
                  setDay(event.target.value);
                  setError(null);
                }}
                required
              />
            )}
          </FormField>
          {time}
        </div>
      )}
      <ActionStatus action={action} />
      <DialogFooter>
        {chosen ? (
          <Button
            type="button"
            variant="secondary"
            disabled={pending}
            onClick={() => action.run(true)}
            data-slot="stay-until-clear"
          >
            {chosen.counts ? `Back to ${endWords}` : "Take it back"}
          </Button>
        ) : (
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={pending}
            data-dismiss=""
          >
            Keep {endWords}
          </Button>
        )}
        <Button
          variant="primary"
          type="submit"
          pending={pending}
          pendingLabel="Saving…"
          data-slot="stay-until-set"
        >
          Set {safeWords(until)}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** "8:00 pm" for a typed `HH:MM`; the bare value while it is half typed. */
function safeWords(time: string): string {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? formatWallTime(time) : time;
}

/** `HH:MM` plus `minutes`, held to 23:30 (the sheet starts two hours after the end time). */
function laterBy(time: string, minutes: number): string {
  const [h, m] = time.split(":").map(Number);
  const total = Math.min((h ?? 18) * 60 + (m ?? 0) + minutes, 23 * 60 + 30);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
