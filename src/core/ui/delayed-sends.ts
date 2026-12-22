/**
 * **Undo is a delayed send; nothing is recorded unless kept** (WORKFLOWS §1 "Settled in 2.4").
 *
 * A single Approve does not call the server straight away: it waits `delayMs` (the Undo toast's
 * life) and then sends. Undo before that simply drops it, so no function ran and no history row
 * exists. Each id has its own timer; several can wait at once. `flush()` sends everything still
 * waiting at once: the page going to the background or being left (`onLeaving`), or the list
 * leaving the screen (a navigation), must never lose an approval.
 *
 * Plain TypeScript with injectable timers so the rules are unit-tested; `useDelayedSends`
 * (`use-delayed-sends.ts`) is the React wrapper.
 */
export const UNDO_MS = 6000;

type Timers = {
  set: (run: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
};

const browserTimers: Timers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** Every group with a send still inside its Undo window. */
const withWaiting = new Set<DelayedSends>();

/**
 * True while any approval anywhere is still inside its Undo window: refresh-on-return waits for
 * it (`shell/refresh-on-return`), so a refresh never races a send that has not left yet.
 */
export function anySendWaiting(): boolean {
  return withWaiting.size > 0;
}

export class DelayedSends {
  private readonly waiting = new Map<string, unknown>();

  constructor(
    private send: (id: string) => void,
    private readonly delayMs: number = UNDO_MS,
    private readonly timers: Timers = browserTimers,
  ) {}

  /** What a send runs from now on: a list's latest callback, for one that leaves after a re-render. */
  sendWith(send: (id: string) => void): void {
    this.send = send;
  }

  /** Starts the countdown for `id`. Scheduling an id that is already waiting restarts nothing. */
  schedule(id: string): void {
    if (this.waiting.has(id)) return;
    this.waiting.set(
      id,
      this.timers.set(() => this.fire(id), this.delayMs),
    );
    withWaiting.add(this);
  }

  /** Undo: true when the send was still waiting and is now dropped. */
  undo(id: string): boolean {
    const handle = this.waiting.get(id);
    if (handle === undefined) return false;
    this.timers.clear(handle);
    this.forget(id);
    return true;
  }

  /** Sends every waiting id now. Returns the ids sent. */
  flush(): string[] {
    const ids = [...this.waiting.keys()];
    for (const id of ids) this.fire(id);
    return ids;
  }

  isWaiting(id: string): boolean {
    return this.waiting.has(id);
  }

  private fire(id: string): void {
    const handle = this.waiting.get(id);
    if (handle === undefined) return;
    this.timers.clear(handle);
    this.forget(id);
    this.send(id);
  }

  private forget(id: string): void {
    this.waiting.delete(id);
    if (this.waiting.size === 0) withWaiting.delete(this);
  }
}

/** Set in this tab when a full load took what was still waiting along with it. */
const SENT_AT_LEAVING = "maxoff:sent-at-leaving";

/**
 * Whether the page this one replaces sent decisions as it was left. They went out together with
 * this page's own request, so it may have been read just before they were recorded, and would show
 * a row that is decided by now. Asked once a load (`RefreshOnReturn`, which then reads it again).
 */
export function sentAtLeaving(): boolean {
  try {
    const sent = sessionStorage.getItem(SENT_AT_LEAVING) !== null;
    if (sent) sessionStorage.removeItem(SENT_AT_LEAVING);
    return sent;
  } catch {
    // No session storage (a private window that refuses it): the page stays as it was read.
    return false;
  }
}

/**
 * Runs `flush` each time the page may be going: the app is hidden (put away, closed), or left by a
 * full load (a reload, a typed address). It returns what it sent. Returns the way to stop.
 *
 * A full load needs `beforeunload`, while the page still lives. A request made later, in
 * `pagehide`, is mostly lost in Chrome even with `keepalive`: the service worker hands back every
 * request it does not answer itself, to a page that is gone by then (22 Dec 2026, 20 reloads each:
 * 4 arrived from `pagehide`, 20 from `beforeunload`; Safari's engine kept all of both). `pagehide`
 * stays for a browser that never says `beforeunload`. Whichever comes second finds nothing waiting.
 */
export function onLeaving(flush: () => readonly string[]): () => void {
  const onHidden = () => {
    if (document.visibilityState === "hidden") flush();
  };
  const onUnload = () => {
    if (flush().length === 0) return;
    try {
      sessionStorage.setItem(SENT_AT_LEAVING, "1");
    } catch {
      // As above: sent all the same.
    }
  };
  document.addEventListener("visibilitychange", onHidden);
  window.addEventListener("beforeunload", onUnload);
  window.addEventListener("pagehide", onUnload);
  return () => {
    document.removeEventListener("visibilitychange", onHidden);
    window.removeEventListener("beforeunload", onUnload);
    window.removeEventListener("pagehide", onUnload);
  };
}
