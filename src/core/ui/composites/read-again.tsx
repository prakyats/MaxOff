"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { nextScreenFetch } from "@/core/ui/navigation/screen-fetches";
import { Button } from "@/core/ui/primitives/button";

/** Longer than a re-read is let hang (`reread.ts`). */
const GIVE_UP_MS = 35_000;

/**
 * "Try again" where one part of a page could not be read: it re-reads the screen in place
 * (`router.refresh()`), so the rest of the page stays as it is and no history entry is added. Neutral:
 * nothing is committed.
 */
export function ReadAgain({ slot }: { slot: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const again = () => {
    setPending(true);
    const read = nextScreenFetch(window.location.pathname + window.location.search, GIVE_UP_MS);
    router.refresh();
    void read.then(() => setPending(false));
  };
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
