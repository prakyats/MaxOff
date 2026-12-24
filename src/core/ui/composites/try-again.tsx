"use client";

import { Button } from "@/core/ui/primitives/button";

import { useReadAgain } from "./use-read-again";

/**
 * "Try again" beside a part of a page whose read failed: re-reads the screen in place
 * (`router.refresh()`), so the rest of the page stays as it is and no history entry is added.
 * Neutral: nothing is committed.
 */
export function TryAgain({ slot = "try-again" }: { slot?: string }) {
  const { pending, again } = useReadAgain();
  return (
    <Button
      type="button"
      variant="secondary"
      className="shrink-0"
      data-slot={slot}
      pending={pending}
      pendingLabel="Loading…"
      onClick={again}
    >
      Try again
    </Button>
  );
}
