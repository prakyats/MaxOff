"use client";

import { useOwnReread } from "@/core/ui/navigation/own-reread";

import { ConfirmDialog } from "./confirm-dialog";

/**
 * Reads the screen again after a send that got no answer, so its list tells what there is: at once when MaxOff
 * answers, and otherwise as soon as it does (`own-reread.ts`). The page stays as it is until then.
 */
export function useLook(): () => void {
  return useOwnReread({ overForms: true });
}

/** Closes a form for good; one whose last send got no answer reads the screen again. */
export function useCloseAndLook(close: () => void, unanswered: boolean): () => void {
  const look = useLook();
  return () => {
    close();
    if (unanswered) look();
  };
}

/**
 * The question over a form whose last send got no answer, whatever it makes or changes: "Discard … has not
 * been sent" would be untrue, and a second one made after it would be there twice (v7.0). `sendAgain`:
 * the same form sent again is never a second one (a request key, a change, a name that can be there once).
 */
export const mayBeSavedWords = (sendAgain: boolean) => ({
  destructive: false,
  title: "It may already be saved",
  description: sendAgain
    ? "MaxOff didn't answer. Send it again to be sure, or close and check."
    : "MaxOff didn't answer. Close and check before you send it again.",
  confirmLabel: "Close",
});

/**
 * **The question over a form that is being left** ("Discard this task?", §14.2 f), or "It may already be
 * saved" when its last send got no answer. The form and the question close in one step: left to close
 * itself, the question went a moment sooner, the form came back for that moment and took its history entry
 * again, and the next back did nothing (§14.2 a; v7.0). It saves nothing, so it works with no connection.
 */
export function LeaveQuestion({
  open,
  onKeep,
  onLeave,
  unanswered = false,
  sendAgain = true,
  title,
  description,
  confirmLabel,
  cancelLabel = "Keep editing",
}: {
  open: boolean;
  onKeep: () => void;
  /** Closes the form for good. */
  onLeave: () => void;
  /** The form's last send got no answer (`ActionState.unanswered`). */
  unanswered?: boolean;
  /** See `mayBeSavedWords`. */
  sendAgain?: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
}) {
  const closeAndLook = useCloseAndLook(onLeave, unanswered);
  const words = unanswered
    ? { ...mayBeSavedWords(sendAgain), cancelLabel: "Keep editing" }
    : { destructive: true, title, description, confirmLabel, cancelLabel };
  return (
    <ConfirmDialog
      {...words}
      leaves
      open={open}
      onOpenChange={(next) => {
        if (!next) onKeep();
      }}
      onConfirm={() => {
        closeAndLook();
        return false;
      }}
    />
  );
}
