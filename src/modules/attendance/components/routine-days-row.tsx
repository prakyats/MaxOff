"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { cn } from "@/core/lib/utils";
import { NETWORK_ERROR_MESSAGE } from "@/core/ui/action/network-error";
import { ConfirmDialog } from "@/core/ui/composites/confirm-dialog";
import { PersonAvatar } from "@/core/ui/composites/person-avatar";
import { APPROVAL_ROW_MIN_H } from "@/core/ui/composites/row-metrics";
import { DelayedSends, UNDO_MS } from "@/core/ui/delayed-sends";
import { postKeepalive } from "@/core/ui/keepalive";
import { Button } from "@/core/ui/primitives/button";
import { describeError } from "@/core/ui/toast";

import { clockTime } from "../domain/history";
import { routineDaysLabel, type PendingDay } from "../domain/review";

/** The same delayed send as one row's Approve (it outlives the page). */
const APPROVE_URL = "/api/approvals/approve";
/** One send for the whole batch: its Undo takes back every day at once. */
const BATCH = "routine-days";
/** Nothing to subscribe to: `ready` only tells the server's HTML from the hydrated row. */
const noChanges = () => () => {};

/**
 * The Owner's Today, Needs you (v3.2, one truth spec §A): the routine attendance days (each person
 * chose Present, started on time, left no note) folded into one row, "3 days, all on time ·
 * Approve all…". Its button opens a confirm sheet that lists each person and their start time,
 * with one named button, "Approve 3 days"; then a 6-second Undo, as one row's Approve. The Owner
 * still decides every day (invariant 7): each is approved by its own transition, the same send as
 * the row's Approve. No tap approves anything without the sheet (no accidental taps, spec rule 6).
 */
export function RoutineDaysRow({ days }: { days: readonly PendingDay[] }) {
  const [open, setOpen] = useState(false);
  const [held, setHeld] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  // False in the server's HTML, true once this chunk has hydrated: its buttons answer taps from
  // then (`data-ready`; a tap on the server's row before it reaches no handler, PROGRESS 6A (7)).
  const ready = useSyncExternalStore(
    noChanges,
    () => true,
    () => false,
  );
  // The ids the batch approves: the rows on screen now (read when the delayed send fires).
  const ids = useRef<string[]>([]);
  useEffect(() => {
    ids.current = days.map((day) => day.id);
  }, [days]);

  // The batch waits 6 seconds for Undo; leaving the page, or hiding it, sends it at once.
  const sends = useRef<DelayedSends | null>(null);
  useEffect(() => {
    const current = new DelayedSends(() => {
      toast.dismiss(BATCH);
      void Promise.all(
        ids.current.map((id) => postKeepalive<null>(APPROVE_URL, { kind: "day", id })),
      ).then(
        (results) => {
          const failed = results.find((result) => !result.ok);
          if (failed && !failed.ok) {
            const { title, description } = describeError(failed.error);
            setError(description ?? title);
            setHeld(false);
          }
          router.refresh();
        },
        () => {
          setError(`${NETWORK_ERROR_MESSAGE} Not every day was approved.`);
          setHeld(false);
          router.refresh();
        },
      );
    }, UNDO_MS);
    sends.current = current;
    const onHidden = () => {
      if (document.visibilityState === "hidden") current.flush();
    };
    const onPageHide = () => current.flush();
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", onPageHide);
      current.flush();
      sends.current = null;
    };
  }, [router]);

  if (days.length === 0) return null;
  const count = days.length;
  const label = routineDaysLabel(count);
  const confirmLabel = `Approve ${count} ${count === 1 ? "day" : "days"}`;

  function approveAll() {
    setError(null);
    setHeld(true);
    sends.current?.schedule(BATCH);
    toast(`Approved ${count} ${count === 1 ? "day" : "days"}`, {
      id: BATCH,
      duration: UNDO_MS,
      action: {
        label: "Undo",
        onClick: () => {
          if (sends.current?.undo(BATCH)) setHeld(false);
          else toast("Already sent", { description: "Undo came too late: they were approved." });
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
        "flex min-w-0 items-center gap-3 pr-4 transition-opacity duration-300",
        APPROVAL_ROW_MIN_H,
        held && "opacity-50",
      )}
    >
      {/* A row tap only opens the details (spec rule 6): here, the same sheet. */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={held}
        data-slot="routine-days-open"
        className="pressable-row focus-visible:ring-ring flex min-w-0 flex-1 items-center gap-2 self-stretch py-2 pl-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset"
      >
        <span className="text-muted-foreground hidden shrink-0 text-xs sm:inline">Attendance</span>
        <span className="flex shrink-0 -space-x-1.5" aria-hidden>
          {days.slice(0, 3).map((day) => (
            <PersonAvatar
              key={day.id}
              person={{
                id: day.memberId,
                name: day.memberName,
                avatarFileId: day.memberAvatarFileId ?? null,
              }}
              size={20}
              className="ring-card ring-2"
            />
          ))}
        </span>
        {/* Never cut: at large system text it wraps (the row grows) rather than shrink to a sliver. */}
        <span data-slot="routine-days-label" className="min-w-0 text-sm font-medium break-words">
          {held ? `Approved ${count} ${count === 1 ? "day" : "days"}` : label}
        </span>
        {error ? (
          <span role="status" className="text-destructive min-w-0 truncate text-xs">
            {error}
          </span>
        ) : null}
      </button>
      <Button
        variant="secondary"
        opens
        onClick={() => setOpen(true)}
        disabled={held}
        data-slot="routine-days-approve-all"
        className="shrink-0"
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
