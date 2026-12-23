/** How long the mouse rests on a row before it counts as about to open it. */
export const INTENT_REST_MS = 120;

/**
 * Which row of a list is about to be opened, so that its details can be read ahead. A press or focus
 * counts at once. The mouse counts only once it has **rested** on a row: one drawn down a long list on its
 * way elsewhere asks nothing (23 Dec 2026; each row it crossed used to send its own read). There is one
 * mouse, so there is one timer for the whole list.
 */
export class RowIntent {
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly ask: (id: string) => void) {}

  /** The pointer is on this row now. */
  enter(id: string): void {
    this.leave();
    this.timer = setTimeout(() => this.ask(id), INTENT_REST_MS);
  }

  /** Pressed or focused. */
  now(id: string): void {
    this.leave();
    this.ask(id);
  }

  /** The pointer has left, or the list has gone. */
  leave(): void {
    clearTimeout(this.timer);
  }
}
