"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";

import { cn } from "@/core/lib/utils";
import { systemClock } from "@/core/time/clock";
import { clockWords } from "@/core/time/clock-words";
import { ActionStatus } from "@/core/ui/action/action-status";
import { isNetworkError } from "@/core/ui/action/network-error";
import { useAction } from "@/core/ui/action/use-action";
import { ConfirmDialogLazy } from "@/core/ui/composites/confirm-dialog-lazy";
import { useFollowUpTrigger } from "@/core/ui/composites/follow-up";
import { ErrorText } from "@/core/ui/composites/error-text";
import { Button } from "@/core/ui/primitives/button";
import { toastResult } from "@/core/ui/toast";

import { endDay, startDay } from "../actions/attendance";
import { type LateRule, lateMinutesAt } from "../domain/hours";
import type { DURATION_OPTIONS } from "../domain/notes";
import {
  forgetOfflineTry,
  NO_NETWORK_MESSAGE,
  readOfflineTry,
  rememberOfflineTry,
  startTry,
} from "../domain/offline-tries";

import { LateSheetLazy } from "./hours-sheets-lazy";

/**
 * The overtime fields (a select and a note) load when "Worked late? Add an overtime note" is
 * tapped, not with the page: End day sits on the strip of My Day and /today, which hold a
 * first-load budget (`pnpm budget`), and most days end without a note.
 */
const OvertimeNoteFields = dynamic(
  () => import("./overtime-note-fields").then((module) => module.OvertimeNoteFields),
  { ssr: false },
);

/** How long a tap waits for a Late rule that isn't there yet before it is sent all the same. */
const LATE_RULE_WAIT_MS = 4_000;

/** Read at the tap, never at render: a phone that blocks it only remembers nothing. */
const phoneStorage = () => window.localStorage;

/**
 * Start day (PRODUCT §4.2, 3b.1): **the tap is the start**, so there is no confirmation in
 * between (one would move the recorded time). The database refuses a second start, a day off
 * and a day on leave, and the refusal shows as a toast. `size="sm"` on the one-line strip; the
 * 44px touch minimum still applies on a phone.
 *
 * **With no network it can still be tapped** (v7.2, owner 14 Nov 2026; the one commit besides End day
 * that isn't grey then): it sends nothing, queues nothing and says "No network, tap again." The
 * phone keeps the day's first such tap, and a request that got no answer, for the start that lands
 * (`domain/offline-tries.ts`).
 */
export function StartDayButton({
  memberId,
  size = "default",
  variant = "primary",
  label = "Start day",
  onStarted,
  statusClassName,
  showTime = false,
  late = null,
  readLate,
}: {
  /** Whose day: the phone remembers a try with no network per person. */
  memberId: string;
  size?: "default" | "sm";
  /**
   * Says the time the tap will record, live ("Start day · 9:41 am", PP-crew-2), on the strip of
   * My Day and Today. Drawn after hydration only, so the server's and the phone's clocks never
   * disagree.
   */
  showTime?: boolean;
  variant?: "primary" | "strong";
  label?: string;
  /** A caller that closes a layer first refreshes itself once that has happened. */
  onStarted?: () => void;
  /** Where the slow or failed line goes in the caller's layout (the strip: a row of its own). */
  statusClassName?: string;
  /**
   * Today's Late rule (v1.9 W4, sample §1): a tap after the start time and the grace opens "You're
   * starting N minutes late" first, whose Start day records the start with the reason. Without it
   * (or before the grace) the tap is the start, as before.
   */
  late?: LateRule | null;
  /**
   * While the rule isn't known yet (the prompt reads it after it opens, and can't with no signal): the
   * tap asks for it first, a few seconds at most, so a late one is never sent without its question.
   */
  readLate?: (() => Promise<LateRule | null | undefined>) | undefined;
}) {
  const router = useRouter();
  // The late sheet while it is open: the tap, the minutes late, and today's try with no network if any.
  const [lateSheet, setLateSheet] = useState<{
    at: Date;
    minutes: number;
    triedAt: string | null;
  } | null>(null);
  const [noNetwork, setNoNetwork] = useState(false);
  /** The one way a start is sent, from the button or the late sheet: with the phone's word, kept or used. */
  async function send(at: Date, lateReason?: string) {
    const tried = startTry(phoneStorage, memberId, at, systemClock());
    const { offlineTry } = tried;
    try {
      const result = await startDay({ ...(offlineTry ? { offlineTry } : {}), lateReason });
      tried.answered(result.ok ? null : result.error.code);
      return result;
    } catch (error) {
      tried.failed(isNetworkError(error));
      throw error;
    }
  }
  // One request per tap, "Starting…" at once, and a slow or lost connection said under it
  // (ARCHITECTURE §14.1): the tap is the start, so it must never be sent twice.
  const action = useAction(async (at: Date) => {
    if (readLate) {
      // Kept first, as with the start itself, and forgotten once MaxOff answered: that is no lost try.
      const triedAt = readOfflineTry(phoneStorage, memberId, at);
      rememberOfflineTry(phoneStorage, memberId, at);
      const rule = await Promise.race([
        readLate(),
        new Promise<undefined>((resolve) => setTimeout(resolve, LATE_RULE_WAIT_MS)),
      ]);
      if (rule !== undefined && !triedAt) forgetOfflineTry(phoneStorage, memberId);
      const minutes = lateMinutesAt(rule ?? null, at);
      if (minutes !== null) {
        setLateSheet({ minutes, at, triedAt });
        return;
      }
    }
    const result = await send(at);
    if (!toastResult(result, { success: "Your day has started" })) {
      // Refused ("Your day has already started": another device, or a prompt left open):
      // re-read today, so a prompt or strip that no longer applies goes away.
      router.refresh();
      return;
    }
    if (onStarted) onStarted();
    else router.refresh();
  });
  /** A tap on the button, or on Retry under it: the same questions, asked of the time it is now. */
  function tap() {
    const at = systemClock();
    if (!navigator.onLine) {
      rememberOfflineTry(phoneStorage, memberId, at);
      setNoNetwork(true);
      return;
    }
    setNoNetwork(false);
    const minutes = readLate ? null : lateMinutesAt(late, at);
    if (minutes === null) action.run(at);
    else setLateSheet({ minutes, at, triedAt: readOfflineTry(phoneStorage, memberId, at) });
  }
  // Siblings, not a wrapper: the button keeps its place in the caller's layout (full width in the
  // prompt), and the status line goes where the caller says, never widening the button's cell.
  return (
    <>
      <Button
        variant={variant}
        size={size}
        commits={false}
        pending={action.pending}
        pendingLabel="Starting…"
        data-slot="start-day"
        onClick={tap}
      >
        {label}
        {showTime ? <NowTime /> : null}
      </Button>
      {noNetwork ? (
        <NoNetwork slot="start-day-no-network" className={statusClassName} />
      ) : (
        <ActionStatus action={{ ...action, retry: tap }} className={statusClassName} />
      )}
      {late ? (
        <LateSheetLazy
          open={lateSheet !== null}
          onOpenChange={(open) => (open ? null : setLateSheet(null))}
          onLost={() => {
            if (lateSheet) rememberOfflineTry(phoneStorage, memberId, lateSheet.at);
          }}
          onStart={async (reason) => {
            const result = await send(systemClock(), reason);
            // Started already (the answer to an earlier tap was lost): as the button's own refusal, said,
            // and today is read again.
            if (!result.ok && result.error.code === "INVALID_STATE") {
              toastResult(result);
              setLateSheet(null);
              router.refresh();
            }
            return result;
          }}
          minutes={lateSheet?.minutes ?? 0}
          suggestion={late.suggestion}
          triedAt={lateSheet?.triedAt ?? null}
          onDone={() => {
            setLateSheet(null);
            if (onStarted) onStarted();
            else router.refresh();
          }}
        />
      ) : null}
    </>
  );
}

/** Under the button that was just tapped: nothing was sent, and nothing will be by itself. */
function NoNetwork({ slot, className }: { slot: string; className?: string | undefined }) {
  return (
    <div data-slot={slot} className={className}>
      <ErrorText slot="form-alert">{NO_NETWORK_MESSAGE}</ErrorText>
    </div>
  );
}

/** The time a tap would record, refreshed every 15 seconds; nothing before hydration. */
function NowTime() {
  const [now, setNow] = useState<string | null>(null);
  useEffect(() => {
    const tick = () => setNow(clockWords(systemClock()));
    tick();
    const timer = window.setInterval(tick, 15_000);
    return () => window.clearInterval(timer);
  }, []);
  return now ? (
    <span data-slot="start-day-time" className="font-normal tabular-nums opacity-80">
      · {now}
    </span>
  ) : null;
}

/**
 * End day: **final for the day, no resume** (kickoff 3b decision 6), so it asks first. The app
 * stays fully usable afterwards. The confirmation carries the optional overtime note (PRODUCT
 * §4.2, 3b.2: the moment someone ends late is the moment they remember it), written in the same
 * transaction as the end; a refused note keeps the confirmation open with the message. After
 * midnight the database closes yesterday's started day.
 *
 * It also asks **"Any expenses to claim today?"** (PRODUCT §4.18, decision 21) when the page put
 * the claim form in a `FollowUpHost` around the strip (the form lives in `modules/expenses`, so
 * the page composes the two): **No** ends the day as before; **Yes** ends it and then opens the
 * form for that day.
 */
export function EndDayButton({
  size = "default",
  yesterday = false,
  noteTaken = false,
  endsOn,
  statusClassName,
}: {
  size?: "default" | "sm";
  /** The open day is yesterday's (worked past midnight): the copy says so. */
  yesterday?: boolean;
  /** That day already has an overtime note: the confirmation offers none (one per day). */
  noteTaken?: boolean;
  /** The IST date the End day closes (today, or yesterday after midnight). */
  endsOn: string;
  /** Where "No network, tap again." goes in the caller's layout, as Start day's line. */
  statusClassName?: string;
}) {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [withNote, setWithNote] = useState(false);
  const [note, setNote] = useState("");
  const [minutes, setMinutes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [claim, setClaim] = useState(false);
  const [noNetwork, setNoNetwork] = useState(false);
  const openClaims = useFollowUpTrigger();

  function reset() {
    setWithNote(false);
    setNote("");
    setMinutes("");
    setError(null);
    setClaim(false);
  }

  return (
    <>
      <Button
        variant="strong"
        size={size}
        onClick={() => {
          // As Start day (v7.2): nothing is sent or queued without a network, and the tap says so.
          setNoNetwork(!navigator.onLine);
          if (navigator.onLine) setOpen(true);
        }}
        data-slot="end-day"
      >
        End day
      </Button>
      {noNetwork ? <NoNetwork slot="end-day-no-network" className={statusClassName} /> : null}
      <ConfirmDialogLazy
        open={open}
        onOpenChange={(next) => {
          if (!next) reset();
          setOpen(next);
        }}
        title={yesterday ? "End yesterday's day?" : "End your day?"}
        description={
          yesterday
            ? "You never ended yesterday. The end time recorded is now, on yesterday's day. This is final."
            : "The end time is now, and it's final for today: there's no resume. You can keep using MaxOff."
        }
        confirmLabel={claim ? "End day, add expenses" : "End day"}
        pendingLabel="Ending day…"
        onConfirm={async () => {
          const result = await endDay(
            withNote && note.trim()
              ? {
                  overtimeNote: note,
                  overtimeMinutes: minutes
                    ? (Number(minutes) as (typeof DURATION_OPTIONS)[number])
                    : null,
                }
              : {},
          );
          if (!result.ok) {
            setError(result.error.fieldErrors?.overtimeNote?.[0] ?? result.error.message);
            return false;
          }
          toastResult(result, { success: "Your day has ended" });
          router.refresh();
          if (claim && openClaims) openClaims(endsOn);
          return true;
        }}
      >
        {openClaims ? (
          <ExpensesQuestion id={id} claim={claim} onClaim={setClaim} yesterday={yesterday} />
        ) : null}
        {withNote ? (
          <OvertimeNoteFields
            id={id}
            minutes={minutes}
            onMinutes={setMinutes}
            note={note}
            onNote={(value) => {
              setNote(value);
              setError(null);
            }}
            error={error}
          />
        ) : noteTaken ? (
          error ? (
            <ErrorText>{error}</ErrorText>
          ) : null
        ) : (
          <div className="flex flex-col gap-2">
            {error ? <ErrorText>{error}</ErrorText> : null}
            <Button
              type="button"
              variant="ghost"
              className="self-start px-0"
              onClick={() => setWithNote(true)}
              data-slot="overtime-note-toggle"
            >
              Worked late? Add an overtime note
            </Button>
          </div>
        )}
      </ConfirmDialogLazy>
    </>
  );
}

/** "Any expenses to claim today?" No / Yes, inside End day's confirmation (decision 21). */
function ExpensesQuestion({
  id,
  claim,
  onClaim,
  yesterday,
}: {
  id: string;
  claim: boolean;
  onClaim: (claim: boolean) => void;
  /** Ending yesterday's day after midnight: the question is about yesterday. */
  yesterday: boolean;
}) {
  const options = [
    { value: false, label: "No" },
    { value: true, label: "Yes" },
  ];
  return (
    <fieldset className="flex flex-col gap-2" data-slot="expenses-question">
      <legend className="mb-1 text-sm font-medium">
        {yesterday ? "Any expenses to claim for yesterday?" : "Any expenses to claim today?"}
      </legend>
      <div className="grid grid-cols-2 gap-2">
        {options.map((option) => (
          <label
            key={option.label}
            className={cn(
              "border-border bg-card flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-4",
              "has-[:checked]:border-strong has-[:checked]:bg-strong/5 has-[:focus-visible]:ring-ring/50 has-[:focus-visible]:ring-3",
            )}
          >
            <input
              type="radio"
              name={`${id}-expenses`}
              checked={claim === option.value}
              onChange={() => onClaim(option.value)}
              className="accent-strong size-5 shrink-0"
            />
            <span className="font-medium">{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
