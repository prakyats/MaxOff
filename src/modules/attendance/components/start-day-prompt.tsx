"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import type { ResultError } from "@/core/errors";
import { getInBackground } from "@/core/http/background";
import { cn } from "@/core/lib/utils";
import { systemClock } from "@/core/time";
import { ActionStatus } from "@/core/ui/action/action-status";
import { useAction } from "@/core/ui/action/use-action";
import { useOnline } from "@/core/ui/connection/online";
import { ErrorText } from "@/core/ui/composites/error-text";
import { Button } from "@/core/ui/primitives/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/core/ui/primitives/dialog";
import { Label } from "@/core/ui/primitives/label";
import { Textarea } from "@/core/ui/primitives/textarea";
import { closeOverlaysThen } from "@/core/ui/overlay/overlay-history";
import { toastResult } from "@/core/ui/toast";

import { chooseLeaveToday } from "../actions/attendance";
import { CHOICE_COPY, PROMPT_LEAVE_CHOICES, type PromptLeaveChoice } from "../domain/choices";
import { type Half, HALF_COPY, HALVES, type LateRule } from "../domain/hours";

/** Today's Late rule (v1.9 W4), a background read when the prompt opens (ARCHITECTURE §4.4). */
const LATE_RULE_URL = "/api/attendance/late-rule";
const LATE_RULE_AGAIN_MS = 3_000;
import { ATTENDANCE_REASON_MAX_LENGTH } from "../domain/limits";
import { parseShownAt, promptDueNow, promptSnoozeKey } from "../domain/prompt";
import { dayLabel } from "../domain/today";

import { StartDayButton } from "./day-actions";

/**
 * The Start-day prompt (PRODUCT §4.2, kickoff 3b decision 3), mounted by the `(app)` layout on a
 * working day until the member has started or chosen leave. "Started working? Start your day to
 * record it." with **Start day**, "On leave today? Choose leave" (Leave / Half day: comp leave is
 * requested from the leave form) and **Just looking**. It opens when the app opens or comes back
 * to the foreground, **at most once every 30 minutes** (`domain/prompt.ts`; the timestamp lives in
 * `localStorage`, a per-device convenience). A bottom sheet on a phone (`Dialog`), one layer:
 * back, the backdrop and Just looking all close it and count as "not now" (ARCHITECTURE §14.2 a).
 * The leave choice is a second view of the same layer, never a second entry. Loaded after the
 * page by `StartDayPromptLazy` (6.0), which also draws the mount marker.
 */
export function StartDayPrompt({ memberId, workDate }: { memberId: string; workDate: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"ask" | "leave">("ask");
  // v1.9 W4: today's Late rule, read once the prompt opens (never by the layout), so a late Start
  // day asks the reason first (the working-hours sample §1). Undefined until a read has answered.
  const [late, setLate] = useState<LateRule | null | undefined>(undefined);
  const key = promptSnoozeKey(memberId, workDate);

  // Opened with no signal, the rule can't be read: again once the signal is back, and every few seconds
  // on one that looks alive and isn't, or a late start would skip the sheet that says so (v7.2). A tap
  // that comes before the answer waits for the same read.
  const online = useOnline();
  const reading = useRef<Promise<LateRule | null | undefined> | null>(null);
  const readLate = useCallback(() => {
    const read = getInBackground<LateRule | null>(LATE_RULE_URL).then((result) => {
      if (!result.ok) return undefined;
      setLate(result.data);
      return result.data;
    });
    reading.current = read;
    return read;
  }, []);
  useEffect(() => {
    if (!open || !online) return;
    let timer: number | undefined;
    let over = false;
    const read = async () => {
      const rule = await readLate();
      if (rule === undefined && !over) timer = window.setTimeout(read, LATE_RULE_AGAIN_MS);
    };
    void read();
    return () => {
      over = true;
      window.clearTimeout(timer);
    };
  }, [open, online, readLate]);

  useEffect(() => {
    const check = () => {
      if (document.visibilityState === "hidden") return;
      let last: number | null = null;
      try {
        last = parseShownAt(localStorage.getItem(key));
      } catch {
        // No storage (a private window, blocked site data): ask as if never asked.
      }
      if (promptDueNow(last, systemClock().getTime())) setOpen(true);
    };
    check();
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [key]);

  /** The read that is under way, or, once it has failed, another. */
  const askLate = async () => {
    const rule = await reading.current;
    return rule === undefined ? readLate() : rule;
  };

  function dismiss() {
    try {
      localStorage.setItem(key, String(systemClock().getTime()));
    } catch {
      // Without storage the prompt asks again on the next open, which is the safe side.
    }
    setOpen(false);
    setView("ask");
  }

  /**
   * Closes through history when the prompt owns the top entry (§14.2 e: a one-time layer never
   * stays in the back stack), else directly; then runs `after`. Both paths end in `dismiss()`.
   */
  function close(after?: () => void) {
    const done = () => {
      after?.();
    };
    if (!closeOverlaysThen(done)) {
      dismiss();
      done();
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : dismiss())}>
      <DialogContent data-slot="start-day-prompt">
        {view === "ask" ? (
          <>
            <DialogHeader>
              <DialogTitle>Started working?</DialogTitle>
              <DialogDescription>
                {dayLabel(workDate)}. Start your day to record it: the start time is the moment you
                tap.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2">
              <StartDayButton
                memberId={memberId}
                onStarted={() => close(() => router.refresh())}
                late={late ?? null}
                readLate={late === undefined ? askLate : undefined}
              />
              {/* Its words wrap: on one line at very large text it pushed the sheet past the phone. */}
              <Button
                variant="secondary"
                className="h-auto min-h-11 whitespace-normal md:min-h-(--button-h)"
                onClick={() => setView("leave")}
              >
                On leave today? Choose leave
              </Button>
              <Button variant="ghost" onClick={() => close()} data-slot="just-looking">
                Just looking
              </Button>
            </div>
          </>
        ) : (
          <LeaveChoice
            workDate={workDate}
            onBack={() => setView("ask")}
            onDone={() => close(() => router.refresh())}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The prompt's leave view: Leave or Half day for today, an optional reason, sent to the Owner. */
function LeaveChoice({
  workDate,
  onBack,
  onDone,
}: {
  workDate: string;
  onBack: () => void;
  onDone: () => void;
}) {
  const id = useId();
  const [choice, setChoice] = useState<PromptLeaveChoice | null>(null);
  // The first card is chosen, as the approved sample shows it (§4).
  const [half, setHalf] = useState<Half | null>("morning");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<ResultError | null>(null);
  const action = useAction(async () => {
    // Unchecked sends "": zod answers "Choose Leave or Half day."
    const result = await chooseLeaveToday({
      choice: (choice ?? "") as PromptLeaveChoice,
      reason,
      half: choice === "half_day" ? half : null,
    });
    if (toastResult(result, { success: "Sent to the Owner" })) onDone();
    else if (!result.ok) setError(result.error);
  });
  const { pending } = action;
  const choiceError = error?.fieldErrors?.choice?.[0];
  const reasonError = error?.fieldErrors?.reason?.[0];
  const halfError = error?.fieldErrors?.half?.[0];

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    action.run();
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>On leave today?</DialogTitle>
        <DialogDescription>
          {dayLabel(workDate)}. The Owner reviews it. Comp leave is requested from Attendance &amp;
          leave.
        </DialogDescription>
      </DialogHeader>
      {error && !error.fieldErrors ? (
        <ErrorText slot="form-alert">{error.message}</ErrorText>
      ) : null}
      <fieldset className="flex flex-col gap-2" aria-invalid={choiceError ? true : undefined}>
        <legend className="mb-1 text-sm font-medium">Today I am on</legend>
        {PROMPT_LEAVE_CHOICES.map((option) => (
          <label
            key={option}
            data-slot="choice-option"
            className={cn(
              "border-border bg-card flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-4 py-2",
              "has-[:checked]:border-strong has-[:checked]:bg-strong/5 has-[:focus-visible]:ring-ring/50 has-[:focus-visible]:ring-3",
            )}
          >
            <input
              type="radio"
              name="choice"
              value={option}
              checked={choice === option}
              onChange={() => {
                setChoice(option);
                setError(null);
              }}
              className="accent-strong size-5 shrink-0"
            />
            <span className="flex flex-col">
              <span className="font-medium">{CHOICE_COPY[option].label}</span>
              <span className="text-muted-foreground text-sm">{CHOICE_COPY[option].hint}</span>
            </span>
          </label>
        ))}
        {choiceError ? <ErrorText alert={false}>{choiceError}</ErrorText> : null}
      </fieldset>
      {choice === "half_day" ? (
        <HalfChoice
          name="half"
          legend="Which half?"
          value={half}
          onChange={(next) => {
            setHalf(next);
            setError(null);
          }}
          error={halfError}
        />
      ) : null}
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-reason`}>Reason (optional)</Label>
        <Textarea
          id={`${id}-reason`}
          rows={2}
          maxLength={ATTENDANCE_REASON_MAX_LENGTH}
          placeholder="Anything the Owner should know."
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          aria-invalid={reasonError ? true : undefined}
        />
        {reasonError ? <ErrorText alert={false}>{reasonError}</ErrorText> : null}
      </div>
      <ActionStatus action={action} />
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onBack} disabled={pending}>
          Back
        </Button>
        <Button variant="primary" type="submit" pending={pending} pendingLabel="Recording leave…">
          Record leave
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Morning off / Afternoon off (v1.9 W4, the working-hours sample §4): two clear cards. A morning
 * half is never Late; an afternoon half never needs "Ask to leave early" (WORKFLOWS §1).
 */
export function HalfChoice({
  name,
  legend,
  value,
  onChange,
  error,
}: {
  name: string;
  legend: string;
  value: Half | null;
  onChange: (half: Half) => void;
  error?: string | undefined;
}) {
  return (
    <fieldset
      className="flex flex-col gap-2"
      data-slot="half-choice"
      aria-invalid={error ? true : undefined}
    >
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      {HALVES.map((option) => (
        <label
          key={option}
          data-slot="half-option"
          className={cn(
            "border-border bg-card flex min-h-12 cursor-pointer items-start gap-3 rounded-lg border px-4 py-2.5",
            "has-[:checked]:border-strong has-[:checked]:bg-strong/5 has-[:focus-visible]:ring-ring/50 has-[:focus-visible]:ring-3",
          )}
        >
          <input
            type="radio"
            name={name}
            value={option}
            checked={value === option}
            onChange={() => onChange(option)}
            className="accent-strong mt-0.5 size-5 shrink-0"
          />
          <span className="flex flex-col">
            <span className="font-medium">{HALF_COPY[option].label}</span>
            <span className="text-muted-foreground text-sm">{HALF_COPY[option].hint}</span>
          </span>
        </label>
      ))}
      {error ? <ErrorText alert={false}>{error}</ErrorText> : null}
    </fieldset>
  );
}
