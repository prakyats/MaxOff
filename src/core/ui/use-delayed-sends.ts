"use client";

import { useEffect, useState } from "react";

import { DelayedSends, onLeaving, UNDO_MS } from "@/core/ui/delayed-sends";

/**
 * The 6-second Undo's sender for a list on screen (Approve, Mark done): `schedule` starts an id's
 * countdown, `undo` drops it, and `send` runs for every id kept.
 *
 * - **It exists from the first render, before any effect.** A row can be tapped as soon as React
 *   has hydrated it, and its effects run a moment later. The sender used to be made in one, so a
 *   Mark done tapped in between faded the row, said "Marked Reel 1 done" and sent nothing (CI's
 *   client-work:1966, 18 Dec 2026).
 * - **Never lose one:** the app going to the background, the page being left (`onLeaving`), or the
 *   list leaving the screen sends everything still waiting at once.
 */
export function useDelayedSends(send: (id: string) => void): DelayedSends {
  const [sends] = useState(() => new DelayedSends(send, UNDO_MS));
  useEffect(() => {
    sends.sendWith(send);
  });
  useEffect(() => {
    const stop = onLeaving(() => sends.flush());
    return () => {
      stop();
      sends.flush();
    };
  }, [sends]);
  return sends;
}
