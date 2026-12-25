import type { Result } from "@/core/errors";
import type { ResultError } from "@/core/errors/result";
import { DelayedSends, UNDO_MS } from "@/core/ui/delayed-sends";

/** How a batch ended: sent and every day approved, sent with the first error's words, or undone. */
export type BatchOutcome = { ok: true } | { ok: false; message: string } | { undone: true };

type Timers = ConstructorParameters<typeof DelayedSends>[2];

/**
 * Each day has a send of its own, and the batch is over when the last of them is: read again before that, the
 * list and the counts would miss the days still on their way (26 Dec 2026). A refusal is told first; otherwise
 * one that got no answer (an empty message).
 */
export async function sendEach(
  ids: readonly string[],
  send: (id: string) => Promise<Result<unknown>>,
  words: (error: ResultError) => string,
): Promise<Exclude<BatchOutcome, { undone: true }>> {
  const ends = await Promise.allSettled(ids.map(send));
  for (const end of ends) {
    if (end.status === "fulfilled" && !end.value.ok) {
      return { ok: false, message: words(end.value.error) };
    }
  }
  return ends.some((end) => end.status === "rejected") ? { ok: false, message: "" } : { ok: true };
}

/** The one key of the batch's delayed send: one Undo takes back every day at once. */
const KEY = "routine-days";

/**
 * The Owner's Today "Approve all…" batch (v3.2; advisor review of #190, M1 and M2). The Owner
 * confirms the days the sheet listed, and exactly those are sent after the 6-second Undo:
 *
 * - **A snapshot** (`start`): the ids are copied when the Owner confirms. A refresh during the
 *   Undo that brings another routine day in never adds it to the batch (invariant 7: the Owner
 *   decides each day, only one they were shown).
 * - **Outlives the row**: it lives at module scope, so a refresh that drops the routine days below
 *   two (the row unmounts) neither cancels it nor sends it early; the Undo still works, and the
 *   send goes at the end of the 6 seconds. Only leaving the page sends it at once (`flush`, by
 *   `onLeaving`, as every delayed send in the app).
 */
export class RoutineBatch {
  private ids: string[] = [];
  /** Sent, and not answered yet. */
  private sending: string[] = [];
  private readonly listeners = new Set<(outcome: BatchOutcome) => unknown>();
  /** Runs once a sent batch is over, on whatever page the person is by then. `said`: a row has told them. */
  ended?: (outcome: Exclude<BatchOutcome, { undone: true }>, said: boolean) => void;
  private readonly sends: DelayedSends;

  constructor(
    private readonly post: (
      ids: readonly string[],
    ) => Promise<Exclude<BatchOutcome, { undone: true }>>,
    delayMs: number = UNDO_MS,
    timers?: Timers,
  ) {
    this.sends = new DelayedSends(() => this.send(), delayMs, timers);
  }

  /** Starts the countdown for exactly these days. False when a batch is already waiting. */
  start(ids: readonly string[]): boolean {
    if (this.waiting() || ids.length === 0) return false;
    this.ids = [...ids];
    this.sends.schedule(KEY);
    return true;
  }

  /** Undo: true when the batch was still waiting and is now dropped (nothing sent). */
  undo(): boolean {
    const dropped = this.sends.undo(KEY);
    if (dropped) {
      this.ids = [];
      this.tell({ undone: true });
    }
    return dropped;
  }

  /** Leaving the page: sends a waiting batch at once. Returns what was sent (nothing, or the batch). */
  flush(): string[] {
    return this.sends.flush();
  }

  waiting(): boolean {
    return this.sends.isWaiting(KEY);
  }

  /** The days a batch holds, waiting or on their way: never one that joined the list since. */
  held(): readonly string[] {
    return [...this.ids, ...this.sending];
  }

  /**
   * Hears how each batch ends (sent or undone); returns the unsubscribe. A listener that shows the person a
   * failure itself returns true.
   */
  subscribe(listener: (outcome: BatchOutcome) => unknown): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private send(): void {
    const ids = this.ids;
    this.ids = [];
    this.sending = [...this.sending, ...ids];
    const over = (outcome: Exclude<BatchOutcome, { undone: true }>) => {
      this.sending = this.sending.filter((id) => !ids.includes(id));
      this.ended?.(outcome, this.tell(outcome));
    };
    void this.post(ids).then(over, () => over({ ok: false, message: "" }));
  }

  private tell(outcome: BatchOutcome): boolean {
    let said = false;
    for (const listener of this.listeners) if (listener(outcome) === true) said = true;
    return said;
  }
}
