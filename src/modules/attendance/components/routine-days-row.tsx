"use client";

import { UsersRoundIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { cn } from "@/core/lib/utils";
import { NETWORK_ERROR_MESSAGE } from "@/core/ui/action/network-error";
import { CompactLine, RowMark } from "@/core/ui/composites/compact-line";
import { ConfirmDialog } from "@/core/ui/composites/confirm-dialog";
import { PersonAvatar } from "@/core/ui/composites/person-avatar";
import {
  APPROVAL_LIST_ACTION,
  APPROVAL_ROW_BUTTON,
  APPROVAL_ROW_MIN_H,
  APPROVAL_ROW_WORDS,
  APPROVAL_ROW_WRAP,
} from "@/core/ui/composites/row-metrics";
import { onLeaving, UNDO_MS } from "@/core/ui/delayed-sends";
import { postKeepalive } from "@/core/ui/keepalive";
import { rereadByItself } from "@/core/ui/navigation/own-reread";
import { Button } from "@/core/ui/primitives/button";
import { describeError } from "@/core/ui/toast";

import { clockTime } from "../domain/history";
import { routineDaysLabel, type PendingDay } from "../domain/review";
import { clearLateToast } from "./clear-late-toast";
import { type BatchOutcome, RoutineBatch, sendEach } from "./routine-batch";

/** The same delayed send as one row's Approve (it outlives the page). */
const APPROVE_URL = "/api/approvals/approve";
/** The batch's toast: one Undo for every day at once. */
const TOAST = "routine-days";
const NOT_EVERY_DAY = `${NETWORK_ERROR_MESSAGE} Not every day was approved.`;
/** Nothing to subscribe to: `ready` only tells the server's HTML from the hydrated row. */
const noChanges = () => () => {};

/**
 * The one Approve-all batch of this page (advisor review of #190, M1 and M2): the days the Owner
 * confirmed, copied when they confirm, sent after the 6-second Undo by their own transitions. It
 * lives here, at module scope, so the row unmounting (a refresh leaves fewer than two routine
 * days) neither cancels it nor sends it early. Leaving the page sends it at once.
 */
const batch = new RoutineBatch((ids) => {
  toast.dismiss(TOAST);
  return sendEach(
    ids,
    (id) => postKeepalive<null>(APPROVE_URL, { kind: "day", id }),
    (error) => {
      const { title, description } = describeError(error);
      return description ?? title;
    },
  );
});
/** Reads the open screen again, from whichever row started the last batch. */
let refresh = () => {};
// The answer comes 6 s and more after the tap, wherever the person is by then: a failure no row shows is told
// there, and that page and the counts are read again (it may have had no answer).
batch.ended = (outcome, said) => {
  if (!outcome.ok && !said) toast.error(outcome.message || NOT_EVERY_DAY);
  rereadByItself(refresh, { overForms: true, everywhere: true });
};
if (typeof window !== "undefined") onLeaving(() => batch.flush());

/** The days the batch holds now (waiting out its Undo, or on their way), and how each batch ends. */
export const daysInBatch = (): readonly string[] => batch.held();
export const onBatchEnd = (listener: (outcome: BatchOutcome) => void): (() => void) =>
  batch.subscribe(listener);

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
  // A batch still waiting when the row comes back (a refresh) shows as approved. The row says how many it
  // holds: a day that joins the list meanwhile (a Late just cleared, v7.2) is not approved with them, and
  // once theirs are gone from the list the row is about whoever is left.
  const [sent, setSent] = useState<readonly string[]>(() => batch.held());
  const held = days.some((day) => sent.includes(day.id));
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
          setSent([]);
          return false;
        }
        if (outcome.ok) return false;
        setError(outcome.message || NOT_EVERY_DAY);
        setSent([]);
        return true;
      }),
    [],
  );

  if (days.length === 0) return null;
  const count = days.length;
  const label = routineDaysLabel(count);
  const confirmLabel = `Approve ${count} ${count === 1 ? "day" : "days"}`;

  function approveAll() {
    if (!startBatch(days, () => router.refresh())) return false;
    setError(null);
    setSent(batch.held());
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
          "pressable-row focus-visible:ring-ring flex items-center self-stretch py-2 pl-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset",
          APPROVAL_ROW_WORDS,
        )}
      >
        {/* Several people: one quiet mark in the photo's place. Who they are, and when each
            started, is in the sheet, one tap in (owner 22 Dec 2026). */}
        <CompactLine
          lead={
            <RowMark>
              <UsersRoundIcon className="size-4" />
            </RowMark>
          }
          title={
            <span data-slot="routine-days-label">
              {held ? `Approved ${sent.length} ${sent.length === 1 ? "day" : "days"}` : label}
            </span>
          }
          error={error ?? undefined}
        />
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
        <RoutineDaysList days={days} />
      </ConfirmDialog>
    </li>
  );
}

/**
 * Starts the batch for exactly the days the sheet listed (the snapshot, M1), with its one toast
 * and Undo. False when a batch is already waiting.
 */
function startBatch(days: readonly PendingDay[], reread: () => void): boolean {
  const listed = days.map((day) => day.id);
  if (!batch.start(listed)) return false;
  refresh = reread;
  // Approved now: a Late cleared just before can't be put back under it.
  for (const id of listed) toast.dismiss(clearLateToast(id));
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

/** The confirm sheet's list: each person and their start time. */
function RoutineDaysList({ days }: { days: readonly PendingDay[] }) {
  return (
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
          <span className="soft:break-words soft:whitespace-normal min-w-0 flex-1 truncate font-medium">
            {day.memberName}
          </span>
          <span className="text-muted-foreground shrink-0 tabular-nums">
            {day.startedAt ? `Started ${clockTime(day.startedAt)}` : "Started"}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Approvals → Attendance (owner 19 Dec 2026): "Approve 5 on time…", as "Approve all…" on the Owner's
 * Today. It covers only the routine days (`routineSelection`: chose Present, started on time), opens
 * the same sheet listing each person and their start time, and sends after the same 6-second Undo, by
 * the same batch (each day its own approve call). Every other day stays its own row. The group shows
 * it with two or more routine days. `onHeld` fades the rows the batch holds.
 */
export function RoutineApproveAll({
  days,
  held,
  onHeld,
}: {
  days: readonly PendingDay[];
  /** A batch's days are still in the list, waiting out the Undo or sent: the button waits with them. */
  held: boolean;
  onHeld: (ids: ReadonlySet<string>) => void;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  if (days.length < 2) return null;
  const count = days.length;
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        opens
        onClick={() => setOpen(true)}
        disabled={held}
        data-slot="routine-approve-all"
        className={APPROVAL_LIST_ACTION}
      >
        Approve {count} on time…
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Approve ${count} attendance days?`}
        description="Each person chose Present and started on time. You can undo for 6 seconds."
        confirmLabel={`Approve ${count} days`}
        approve
        onConfirm={() => {
          if (!startBatch(days, () => router.refresh())) return false;
          onHeld(new Set(days.map((day) => day.id)));
          return true;
        }}
      >
        <RoutineDaysList days={days} />
      </ConfirmDialog>
    </>
  );
}
