"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { postInBackground } from "@/core/http/background";
import { ConfirmDialogLazy } from "@/core/ui/composites/confirm-dialog-lazy";
import { Button } from "@/core/ui/primitives/button";
import { toast } from "sonner";

import type { Result } from "@/core/errors/result";
import { toastResult } from "@/core/ui/toast";

import { leaveOutFile, putBackFile, retryFileCleanup } from "../actions/handin";
import type { CleanupOutcome } from "../data/handin";

import { markLeftOut, useLeftOut } from "./live-status";
import { stopUploadOf } from "./stop-upload";

/**
 * v5.0 hand-in, the card's small client parts. The card itself is server-rendered on the task
 * page (`app/(app)/tasks/[id]/handin-view.tsx`), so its markup costs no first-load JavaScript
 * (`/tasks/[id]`'s budget is never raised). Here: a file's Leave out with its confirm (a layer:
 * back closes it), and the "Removed in Drive" check a reviewer's card asks once it is on screen.
 * The add area is `HandinAdderLazy` (`handin-lazy.tsx`).
 */

/** What the toast says once Drive has done (or refused) the step (owner 18 Dec 2026). */
function cleanupMessage(name: string, outcome: CleanupOutcome): { ok: boolean; text: string } {
  if (outcome.step !== "none" && outcome.gone) {
    return outcome.step === "untrash"
      ? {
          ok: false,
          text: `${name} is no longer in Drive, so it stays left out. Add it again to hand it in; the task can be marked done without it.`,
        }
      : { ok: true, text: `${name} is left out. It was no longer in Drive.` };
  }
  if (outcome.step !== "none" && outcome.checkDrive) {
    return {
      ok: false,
      text:
        outcome.step === "untrash"
          ? `${name} is still left out. Check Drive: MaxOff couldn't find this file there, so it put nothing back.`
          : `${name} is left out. Check Drive: MaxOff couldn't tell which file it was, so it moved nothing to the trash.`,
    };
  }
  if (outcome.step === "trash") {
    return outcome.ok
      ? { ok: true, text: "Moved to Drive's trash. It can be restored there for 30 days." }
      : {
          ok: false,
          text: `${name} is left out, but Drive didn't move it to the trash. Try again on the file.`,
        };
  }
  if (outcome.step === "untrash") {
    return outcome.ok
      ? { ok: true, text: `${name} is back in this version.` }
      : { ok: false, text: `Drive didn't put ${name} back. Tap Put back to try again.` };
  }
  if (outcome.step === "cancel" && !outcome.ok) {
    return {
      ok: false,
      text: `${name} is left out, but Drive didn't stop its upload. Try again on the file.`,
    };
  }
  return { ok: true, text: `${name} left out` };
}

function useCleanupToast() {
  const router = useRouter();
  return (name: string, result: Result<CleanupOutcome>): boolean => {
    if (!result.ok) {
      toastResult(result);
      return false;
    }
    const message = cleanupMessage(name, result.data);
    if (message.ok) toast.success(message.text);
    else toast.error(message.text);
    router.refresh();
    return true;
  };
}

/**
 * Leave out (owner 18 Dec 2026: it frees the space). A file still on its way stops on this device
 * at once and Google keeps nothing; a file in Drive moves to Drive's trash, restorable there for
 * 30 days and here with Put back until Mark done.
 */
export function HandinLeaveOut({
  fileId,
  name,
  onBehalfOf,
  uploading = false,
  onBeforeKnown,
}: {
  /** Null while the server has not answered yet for a file just added: the tap stops it at once. */
  fileId: string | null;
  name: string;
  onBehalfOf: string | null;
  /** Still on its way (or failed): the upload is cancelled; one that reached Drive at the last second goes to the trash. */
  uploading?: boolean;
  /** A file not known to the server yet: stopped here, without a confirm (nothing was sent). */
  onBeforeKnown?: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const done = useCleanupToast();
  // Left out on this device: the row's state says so from the tap, and its button goes with it
  // (the Owner's check, 19 Dec 2026: "Left out" kept its Leave out for about 1.8 s).
  const left = useLeftOut(fileId ?? "");
  return (
    <>
      {/* One button whether or not the file is known yet: swapping it as the server's answer came
          in lost a tap made at that instant (the Owner's check, 19 Dec 2026). */}
      {uploading && left ? null : (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => (fileId === null ? onBeforeKnown?.() : setConfirm(true))}
          aria-label={`Leave out ${name}`}
          data-slot="handin-leave-out"
        >
          Leave out
        </Button>
      )}
      <ConfirmDialogLazy
        open={confirm && fileId !== null}
        onOpenChange={setConfirm}
        title={`Leave out ${name}?`}
        description={
          uploading
            ? "It stops uploading and isn't counted. If it already reached Drive, it goes to Drive's trash, where it can be restored for 30 days."
            : "It isn't counted and moves to Drive's trash, where it can be restored for 30 days. You can put it back here until the task is marked done."
        }
        destructive={!uploading}
        confirmLabel={uploading ? "Stop and leave out" : "Move to trash"}
        pendingLabel="Leaving it out…"
        cancelLabel="Keep it"
        onConfirm={async () => {
          if (fileId === null) return false;
          if (uploading) {
            // The row says "Left out" from this tap, not when the page re-reads it.
            markLeftOut(fileId, true);
            stopUploadOf(fileId);
          }
          const result = await leaveOutFile({ fileId, onBehalfOf });
          if (uploading && !result.ok) markLeftOut(fileId, false);
          return done(name, result);
        }}
      />
    </>
  );
}

/** Put back a file moved to Drive's trash, until Mark done (owner 18 Dec 2026). */
export function HandinPutBack({
  fileId,
  name,
  onBehalfOf,
}: {
  fileId: string;
  name: string;
  onBehalfOf: string | null;
}) {
  const [pending, setPending] = useState(false);
  const done = useCleanupToast();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      aria-label={`Put back ${name}`}
      data-slot="handin-put-back"
      onClick={async () => {
        setPending(true);
        done(name, await putBackFile({ fileId, onBehalfOf }));
        setPending(false);
      }}
    >
      {pending ? "Putting back…" : "Put back"}
    </Button>
  );
}

/** Try again on a Drive step that failed (a trash, a stop or a put back; owner 18 Dec 2026). */
export function HandinRetryCleanup({
  fileId,
  name,
  onBehalfOf,
}: {
  fileId: string;
  name: string;
  onBehalfOf: string | null;
}) {
  const [pending, setPending] = useState(false);
  const done = useCleanupToast();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      aria-label={`Try again for ${name}`}
      data-slot="handin-retry-cleanup"
      onClick={async () => {
        setPending(true);
        done(name, await retryFileCleanup({ fileId, onBehalfOf }));
        setPending(false);
      }}
    >
      {pending ? "Trying again…" : "Try again"}
    </Button>
  );
}

/**
 * "Removed in Drive": asked once the reviewer's card is on screen, never on the page's first
 * render (WORKFLOWS §5C); the page re-reads only when Google answered for some file.
 */
export function HandinDriveCheck({ taskId }: { taskId: string }) {
  const router = useRouter();
  useEffect(() => {
    let live = true;
    void postInBackground<{ checked: number }>("/api/handin/check", { taskId }).then((result) => {
      if (live && result.ok && result.data.checked > 0) router.refresh();
    });
    return () => {
      live = false;
    };
  }, [taskId, router]);
  return null;
}
