"use client";

import { use } from "react";

import { Skeleton } from "@/core/ui/primitives/skeleton";

/**
 * How long the screen tapped from stays, under the progress bar, before an empty one takes its place. Nearly
 * always the new screen's own outline is there long before.
 */
export const LATE_SCREEN_AFTER_MS = 800;

/**
 * And how often React may start over in that time. It does so again and again only when the screen has turned out
 * to be gone, or not theirs, while its outline is still on its way: then something must be drawn, or after a
 * hundred it gives up on the whole app (see `AfterFirst`). Counted, not timed: a quick laptop gets there
 * sooner than a phone.
 */
export const LATE_SCREEN_AFTER_TRIES = 25;

type Wait = { over: Promise<void>; end: () => void; tries: number };

/** One wait a screen: React asks again and again, and must be given the same one. */
const waits = new Map<string, Wait>();

export function waitFor(screen: string): Promise<void> {
  let wait = waits.get(screen);
  if (!wait) {
    let end = () => {};
    const over = new Promise<void>((resolve) => {
      end = resolve;
    });
    setTimeout(end, LATE_SCREEN_AFTER_MS);
    wait = { over, end, tries: 0 };
    waits.set(screen, wait);
  }
  wait.tries += 1;
  if (wait.tries > LATE_SCREEN_AFTER_TRIES) wait.end();
  return wait.over;
}

/** The screen is there: the others wait anew next time. Its own stays, or an empty one drawn again would wait again. */
export function forgetWaits(but?: string): void {
  for (const at of waits.keys()) if (at !== but) waits.delete(at);
}

/**
 * What stands for a screen of which nothing has come yet, not even its outline. Every page has its own
 * (`loading.tsx`), so this is for a moment on a very weak signal only. It draws no rows: guessing another
 * screen's shape is what made Tasks show a People list once. `loading-state`: the progress bar goes on, and
 * offers Retry, for as long as it stands (`nav-progress.tsx`).
 */
export function LateScreen({ at }: { at: string }) {
  use(waitFor(at));
  return (
    <div
      role="status"
      aria-busy="true"
      data-slot="loading-state"
      data-late=""
      className="flex flex-col gap-4"
    >
      <Skeleton className="h-11 w-40" />
      <span className="sr-only">Loading</span>
    </div>
  );
}
