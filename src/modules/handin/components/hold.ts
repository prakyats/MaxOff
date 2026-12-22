import { systemClock } from "@/core/time/clock";

/**
 * Hand-in files Google takes no more of for now (WORKFLOWS §5C, as §5B.6 for the upload link): its
 * daily limit, or a moment too busy. They wait here and start again by themselves while MaxOff stays
 * open. **One hold for all of a person's files on a task**: while it lasts none of them asks the
 * server, so Google isn't asked by every file in turn.
 */
export type HoldReason = "daily_limit" | "busy";

/** Google's daily limit: 15 minutes, then an hour at a time (the upload link's own steps). */
const DAILY_WAITS_MS = [15 * 60_000, 60 * 60_000];
/** A passing refusal: soon, then less often. */
const BUSY_WAITS_MS = [30_000, 60_000, 120_000, 300_000];

export type Hold<T> = {
  /** Why nothing new starts right now; null when files may start. */
  reason(): HoldReason | null;
  /** This file waits too. The first refusal of a hold sets how long; later ones only join it. */
  add(key: string, item: T, why: HoldReason): void;
  has(key: string): boolean;
  /** Left out while it waited; true when it was here. */
  remove(key: string): boolean;
  /** Google took a file: the next hold starts from its shortest wait again. */
  accepted(): void;
};

export function createHold<T>(options: {
  /** The wait is over: these start again, in this order. */
  release: (items: readonly T[]) => void;
  /**
   * The server has this file already: it asked before the hold began. Those start again first. The
   * server counts them as on their way and takes six at a time from one person, so a file it has not
   * seen, asked for before them, is refused for good (22 Dec 2026: 20 photos, 14 "Not added").
   */
  known?: (key: string) => boolean;
  /** The reason came or went (the band above the files). */
  onChange: () => void;
  now?: () => number;
}): Hold<T> {
  const now = options.now ?? (() => systemClock().getTime());
  const items = new Map<string, T>();
  let held: { reason: HoldReason; until: number } | null = null;
  /** Holds in a row with nothing taken in between, per reason. */
  let rounds: Record<HoldReason, number> = { daily_limit: 0, busy: 0 };

  function end(): void {
    held = null;
    const known = options.known ?? (() => false);
    const all = [...items];
    const back = [...all.filter(([key]) => known(key)), ...all.filter(([key]) => !known(key))].map(
      ([, item]) => item,
    );
    items.clear();
    options.onChange();
    if (back.length > 0) options.release(back);
  }

  /** A device that slept wakes late or early: the clock decides, not the timer alone. */
  function arm(): void {
    if (!held) return;
    const left = held.until - now();
    if (left <= 0) end();
    else setTimeout(arm, left);
  }

  return {
    reason: () => held?.reason ?? null,
    has: (key) => items.has(key),
    add(key, item, why) {
      items.set(key, item);
      if (held) return;
      const waits = why === "daily_limit" ? DAILY_WAITS_MS : BUSY_WAITS_MS;
      const wait = waits[Math.min(rounds[why], waits.length - 1)]!;
      rounds[why] += 1;
      held = { reason: why, until: now() + wait };
      arm();
      options.onChange();
    },
    remove: (key) => items.delete(key),
    accepted() {
      rounds = { daily_limit: 0, busy: 0 };
    },
  };
}
