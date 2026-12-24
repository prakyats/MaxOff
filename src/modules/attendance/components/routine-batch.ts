import { DelayedSends, UNDO_MS } from "@/core/ui/delayed-sends";

/** How a batch ended: sent and every day approved, sent with the first error's words, or undone. */
export type BatchOutcome = { ok: true } | { ok: false; message: string } | { undone: true };

type Timers = ConstructorParameters<typeof DelayedSends>[2];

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
  private readonly listeners = new Set<(outcome: BatchOutcome) => void>();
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

  /** The days the waiting batch holds, never one that joined the list since. */
  held(): readonly string[] {
    return this.waiting() ? this.ids : [];
  }

  /** Hears how each batch ends (sent or undone); returns the unsubscribe. */
  subscribe(listener: (outcome: BatchOutcome) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private send(): void {
    const ids = this.ids;
    this.ids = [];
    void this.post(ids).then(
      (outcome) => this.tell(outcome),
      () => this.tell({ ok: false, message: "" }),
    );
  }

  private tell(outcome: BatchOutcome): void {
    for (const listener of this.listeners) listener(outcome);
  }
}
