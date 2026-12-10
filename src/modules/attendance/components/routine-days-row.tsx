"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { cn } from "@/core/lib/utils";
import { NETWORK_ERROR_MESSAGE } from "@/core/ui/action/network-error";
import { ConfirmDialog } from "@/core/ui/composites/confirm-dialog";
import { PersonAvatar } from "@/core/ui/composites/person-avatar";
import {
  APPROVAL_ROW_BUTTON,
  APPROVAL_ROW_MIN_H,
  APPROVAL_ROW_WORDS,
  APPROVAL_ROW_WRAP,
} from "@/core/ui/composites/row-metrics";
import { UNDO_MS } from "@/core/ui/delayed-sends";
import { postKeepalive } from "@/core/ui/keepalive";
import { Button } from "@/core/ui/primitives/button";
import { describeError } from "@/core/ui/toast";

import { clockTime } from "../domain/history";
import { routineDaysLabel, type PendingDay } from "../domain/review";
import { RoutineBatch } from "./routine-batch";

/** The same delayed send as one row's Approve (it outlives the page). */
const APPROVE_URL = "/api/approvals/approve";
/** The batch's toast: one Undo for every day at once. */
const TOAST = "routine-days";
/** Nothing to subscribe to: `ready` only tells the server's HTML from the hydrated row. */
const noChanges = () => () => {};

/**
 * The one Approve-all batch of this page (advisor review of #190, M1 and M2): the days the Owner
 * confirmed, copied when they confirm, sent after the 6-second Undo by their own transitions. It
 * lives here, at module scope, so the row unmounting (a refresh leaves fewer than two routine
 * days) neither cancels it nor sends it early. Leaving the page sends it at once.
 */
const batch = new RoutineBatch(async (ids) => {
  toast.dismiss(TOAST);
  const results = await Promise.all(
    ids.map((id) => postKeepalive<null>(APPROVE_URL, { kind: "day", id })),
  );
  const failed = results.find((result) => !result.ok);
  if (failed && !failed.ok) {
    const { title, description } = describeError(failed.error);
    return { ok: false, message: description ?? title };
  }
  return { ok: true };
});
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => batch.flush());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") batch.flush();
  });
}

/**
 * The Owner's Today, Needs you (v3.2, one truth spec §A): the routine attendance days (each person
 * chose Present, started on time against their set hours, left no note) folded into one row, "3
 * days, all on time · Approve all…". Its button opens a confirm sheet that lists each person and
 * their start time, with one named button, "Approve 3 days"; then a 6-second Undo, as one row's
 * Approve. The Owner still decides every day (invariant 7): exactly the days the sheet listed are
 * sent, each by its own transition. No tap approves anything without the sheet (spec rule 6).
 */
export function RoutineDaysRow({ days }: { days: readonly PendingDay[] }) {
  const [open, setOpen] = useState(false);
  // A batch still waiting when the row comes back (a refresh) shows as approved.
  const [held, setHeld] = useState(() => batch.waiting());
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  // False in the server's HTML, true once this chunk has hydrated: its buttons answer taps from
  // then (`data-ready`; a tap on the server's row before it reaches no handler, PROGRESS 6A (7)).
  const ready = useSyncExternalStore(
    noChanges,
    () => true,
    () => false,
  );
  // How the batch ended, while the row is on screen. Unmounting only stops listening (M2).
  useEffect(
    () =>
      batch.subscribe((outcome) => {
        if ("undone" in outcome) {
          setHeld(false);
          return;
        }
        if (!outcome.ok) {
          setError(outcome.message || `${NETWORK_ERROR_MESSAGE} Not every day was approved.`);
          setHeld(false);
        }
        router.refresh();
      }),
    [router],
  );

  if (days.length === 0) return null;
  const count = days.length;
  const label = routineDaysLabel(count);
  const confirmLabel = `Approve ${count} ${count === 1 ? "day" : "days"}`;

  function approveAll() {
    // The snapshot: exactly the days the sheet listed (M1).
    const listed = days.map((day) => day.id);
    if (!batch.start(listed)) return false;
    setError(null);
    setHeld(true);
    const approved = `Approved ${listed.length} ${listed.length === 1 ? "day" : "days"}`;
    toast(approved, {
      id: TOAST,
      duration: UNDO_MS,
      action: {
        label: "Undo",
        onClick: () => {
          if (!batch.undo())
            toast("Already sent", { description: "Undo came too late: they were approved." });
        },
      },
    });
    return true;
  }

  return (
    <li
      data-slot="routine-days-row"
      data-state={held ? "approved" : "waiting"}
      data-ready={ready ? "" : undefined}
      className={cn(
        "flex min-w-0 items-center gap-x-3 pr-4 transition-opacity duration-300",
        APPROVAL_ROW_MIN_H,
        APPROVAL_ROW_WRAP,
        held && "opacity-50",
      )}
    >
      {/* A row tap only opens the details (spec rule 6): here, the same sheet. */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={held}
        data-slot="routine-days-open"
        className={cn(
          "pressable-row focus-visible:ring-ring flex items-center gap-3 self-stretch py-2 pl-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset",
          APPROVAL_ROW_WORDS,
        )}
      >
        {/* The photos from `sm`: on a phone the words need the width beside "Approve all…". */}
        <span className="hidden shrink-0 -space-x-2 sm:flex" aria-hidden>
          {days.slice(0, 3).map((day) => (
            <PersonAvatar
              key={day.id}
              person={{
                id: day.memberId,
                name: day.memberName,
                avatarFileId: day.memberAvatarFileId ?? null,
              }}
              size={28}
              className="ring-card ring-2"
            />
          ))}
        </span>
        {/* v3.2.1: two lines, as every Needs you row; never cut (at large text the words wrap). */}
        <span className="flex min-w-0 flex-1 flex-col">
          <span data-slot="routine-days-label" className="text-sm font-medium break-words">
            {held ? `Approved ${count} ${count === 1 ? "day" : "days"}` : label}
          </span>
          {error ? (
            <span role="status" className="text-destructive text-sm break-words">
              {error}
            </span>
          ) : (
            <span data-slot="routine-days-detail" className="text-muted-foreground text-sm">
              Started on time · ready to approve
            </span>
          )}
        </span>
      </button>
      <Button
        variant="secondary"
        opens
        onClick={() => setOpen(true)}
        disabled={held}
        data-slot="routine-days-approve-all"
        className={APPROVAL_ROW_BUTTON}
      >
        Approve all…
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Approve ${count} attendance ${count === 1 ? "day" : "days"}?`}
        description="Each person chose Present and started on time. You can undo for 6 seconds."
        confirmLabel={confirmLabel}
        approve
        onConfirm={approveAll}
      >
        <ul data-slot="routine-days-list" className="divide-border flex flex-col divide-y text-sm">
          {days.map((day) => (
            <li key={day.id} className="flex min-h-11 items-center gap-2.5 py-1.5">
              <PersonAvatar
                person={{
                  id: day.memberId,
                  name: day.memberName,
                  avatarFileId: day.memberAvatarFileId ?? null,
                }}
                size={20}
              />
              <span className="min-w-0 flex-1 truncate font-medium">{day.memberName}</span>
              <span className="text-muted-foreground shrink-0 tabular-nums">
                {day.startedAt ? `Started ${clockTime(day.startedAt)}` : "Started"}
              </span>
            </li>
          ))}
        </ul>
      </ConfirmDialog>
    </li>
  );
}
