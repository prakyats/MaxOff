"use client";

import { CheckIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { getInBackground } from "@/core/http/background";
import { cn } from "@/core/lib/utils";
import { businessDateProblem } from "@/core/time/business-date";
import { ActionStatus } from "@/core/ui/action/action-status";
import { useAction } from "@/core/ui/action/use-action";
import { LeaveQuestion } from "@/core/ui/composites/leave-question";
import { ErrorText } from "@/core/ui/composites/error-text";
import { Button } from "@/core/ui/primitives/button";
import { DateInput } from "@/core/ui/primitives/date-time-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/core/ui/primitives/dialog";
import { describeError } from "@/core/ui/toast";

import { setDates } from "../actions/bulk";
import { saveDatesLabel } from "../domain/dates";

/** A deliverable to date: its title and, where several projects are listed, where it is. */
export type DateRow = { id: string; title: string; where?: string | undefined };

type QuickPick = { date: string; label: string };

/** Three quick picks' room while they load, so nothing moves when they arrive. */
const PICK_SLOTS = 3;

/**
 * **Set dates** (v3.16 "Dates first", owner 17 Dec 2026): a planned date for each deliverable
 * listed, through the existing `items_set_planned_date` (`setDates`, one call per date). Each row
 * offers the next 3 working days from Settings as quick picks (read as it opens:
 * `/api/client-work/date-picks`) and any other day in its date field. **Save counts what was
 * picked** ("Save 3 dates"); rows left without one keep no date. A layer (§14.2 a; a bottom sheet
 * on a phone): back closes it, and asks "Discard these dates?" first when something was picked
 * (§14.2 f); back on that keeps picking.
 */
export function SetDatesDialog({
  rows,
  onClose,
  slot = "set-dates",
}: {
  rows: readonly DateRow[];
  onClose: () => void;
  slot?: string;
}) {
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [quick, setQuick] = useState<readonly QuickPick[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The one row whose date cannot be saved, and what to do about it. */
  const [wrongDate, setWrongDate] = useState<{ id: string; message: string } | null>(null);
  const [phase, setPhase] = useState<"form" | "discard">("form");
  const picked = Object.values(picks).filter((date) => date !== "").length;

  useEffect(() => {
    let live = true;
    // A plain request, never a server action (ARCHITECTURE §4.4): an effect sends it.
    void getInBackground<QuickPick[]>("/api/client-work/date-picks", {}).then((result) => {
      if (live) setQuick(result.ok ? result.data : []);
    });
    return () => {
      live = false;
    };
  }, []);

  function pick(id: string, date: string) {
    setPicks((current) => ({ ...current, [id]: date }));
    setError(null);
    setWrongDate(null);
  }

  const action = useAction(async () => {
    const result = await setDates({
      picks: Object.entries(picks)
        .filter(([, date]) => date !== "")
        .map(([itemId, plannedDate]) => ({ itemId, plannedDate })),
    });
    if (!result.ok) {
      const { title, description } = describeError(result.error);
      setError(description ?? title);
      return result;
    }
    toast.success(picked === 1 ? "1 date saved" : `${picked} dates saved`);
    onClose();
    return result;
  });
  const { pending } = action;

  function requestClose() {
    if (pending) return;
    if (picked > 0 || action.unanswered) setPhase("discard");
    else onClose();
  }

  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (picked === 0) {
      setError("Pick a date for at least one deliverable.");
      return;
    }
    for (const { id } of rows) {
      const message = picks[id] ? businessDateProblem(picks[id], "Pick a date.") : null;
      if (message) {
        setWrongDate({ id, message });
        document.getElementById(`set-date-${id}`)?.focus();
        return;
      }
    }
    action.run();
  }

  return (
    <>
      <Dialog
        open={phase === "form"}
        onOpenChange={(open) => {
          if (!open) requestClose();
        }}
      >
        <DialogContent data-slot={slot}>
          <form onSubmit={save} noValidate className="flex min-w-0 flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Set dates</DialogTitle>
              <DialogDescription>
                {rows.length === 1
                  ? "Pick the day it is planned for."
                  : "Pick the day each is planned for. Any left blank keep no date."}
              </DialogDescription>
            </DialogHeader>
            {error ? <ErrorText slot="set-dates-error">{error}</ErrorText> : null}
            <ul className="flex min-w-0 flex-col gap-4" data-slot="set-dates-rows">
              {rows.map((row) => {
                const value = picks[row.id] ?? "";
                const fieldId = `set-date-${row.id}`;
                return (
                  <li
                    key={row.id}
                    className="flex min-w-0 flex-col gap-2"
                    data-slot="set-dates-row"
                  >
                    <label htmlFor={fieldId} className="flex min-w-0 flex-col">
                      <span className="text-sm font-medium break-words">{row.title}</span>
                      {row.where ? (
                        <span className="text-muted-foreground text-xs break-words">
                          {row.where}
                        </span>
                      ) : null}
                    </label>
                    <div
                      role="group"
                      aria-label={`Quick picks for ${row.title}`}
                      className="flex min-w-0 flex-wrap gap-2"
                      data-slot="set-dates-picks"
                    >
                      {quick === null
                        ? Array.from({ length: PICK_SLOTS }, (_, index) => (
                            <span
                              key={index}
                              aria-hidden
                              className="bg-muted h-11 w-24 max-w-full rounded-lg motion-safe:animate-pulse"
                            />
                          ))
                        : quick.map((option) => {
                            const on = value === option.date;
                            return (
                              <Button
                                key={option.date}
                                type="button"
                                // A choice, not a commit: never solid beside Save (§14.1).
                                variant="secondary"
                                aria-pressed={on}
                                className={cn(
                                  "min-h-11",
                                  on && "border-foreground text-foreground font-semibold",
                                )}
                                onClick={() => pick(row.id, on ? "" : option.date)}
                              >
                                {on ? <CheckIcon aria-hidden /> : null}
                                {option.label}
                              </Button>
                            );
                          })}
                    </div>
                    <DateInput
                      id={fieldId}
                      name={`date-${row.id}`}
                      aria-label={`Another day for ${row.title}`}
                      value={value}
                      onChange={(event) => pick(row.id, event.target.value)}
                      aria-invalid={wrongDate?.id === row.id || undefined}
                      aria-describedby={wrongDate?.id === row.id ? `${fieldId}-error` : undefined}
                    />
                    {wrongDate?.id === row.id ? (
                      <ErrorText id={`${fieldId}-error`}>{wrongDate.message}</ErrorText>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <ActionStatus action={action} />
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={requestClose}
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
                disabled={picked === 0}
                data-slot="set-dates-save"
              >
                {saveDatesLabel(picked)}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <LeaveQuestion
        open={phase === "discard"}
        onKeep={() => setPhase("form")}
        onLeave={onClose}
        unanswered={action.unanswered}
        title="Discard these dates?"
        description="The dates you picked have not been saved."
        confirmLabel="Discard dates"
        cancelLabel="Keep picking"
      />
    </>
  );
}
