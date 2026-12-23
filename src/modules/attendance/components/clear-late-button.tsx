"use client";

import { useRouter } from "next/navigation";

import { ActionStatus } from "@/core/ui/action/action-status";
import { isNetworkError, NETWORK_ERROR_MESSAGE } from "@/core/ui/action/network-error";
import { useAction } from "@/core/ui/action/use-action";
import { Button } from "@/core/ui/primitives/button";
import { toastResult } from "@/core/ui/toast";

import { clearLate } from "../actions/hours";

/**
 * **Clear Late** (v7.2, owner 23 Dec 2026): the Owner's one tap on a Late whose Start day was first tried
 * in time with no network. Outlined in the row, in Approve's place; the one solid action in the panel.
 * Each has its own request, so two rows can be cleared one right after the other. Without an answer the
 * row says so on its own line, and the panel under its buttons.
 */
export function ClearLateButton({
  dayId,
  place,
  className,
  onCleared,
  onError,
}: {
  dayId: string;
  place: "row" | "panel";
  className?: string | undefined;
  /** `row`: the row it was tapped in, for the focus its button leaves; null from the panel. */
  onCleared: (row: Element | null) => void;
  /** What went wrong, for the row's error line; empty once it is tried again. */
  onError: (message: string) => void;
}) {
  const router = useRouter();
  const action = useAction(async (row: Element | null) => {
    onError("");
    let result;
    try {
      result = await clearLate({ dayId });
    } catch (error) {
      if (isNetworkError(error)) onError(`${NETWORK_ERROR_MESSAGE} The Late was not cleared.`);
      throw error;
    }
    if (toastResult(result)) onCleared(row);
    // Refused (decided or cleared elsewhere meanwhile): the line is behind, so the list is read again.
    else router.refresh();
  });
  return (
    <>
      <Button
        variant={place === "row" ? "secondary" : "approve"}
        commits
        pending={action.pending}
        pendingLabel="Clearing…"
        onClick={(event) => action.run(event.currentTarget.closest('[data-slot="approval-row"]'))}
        data-slot={place === "row" ? "approval-clear-late" : "review-clear-late"}
        className={className}
      >
        Clear Late
      </Button>
      {place === "panel" ? <ActionStatus action={action} className="md:basis-full" /> : null}
    </>
  );
}
