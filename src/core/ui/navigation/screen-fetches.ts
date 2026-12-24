/**
 * The router's screen fetches, observed (`NavProgress` patches `fetch` once and reports each one
 * here). Pull-to-refresh uses it to know when its refresh has really answered: Next queues a
 * `router.refresh()` behind any router action already in flight and runs it outside the caller's
 * transition, so a transition's pending state can end before the refresh has even started (found
 * on CI: the spinner never showed, 2026-09-29).
 *
 * It also counts the router's fetches **in flight** (screens and actions' answers), for the view
 * controls' address (`view-address.ts`): a fetch is in flight from its request until its answer
 * has been read to the end or has failed, and the work the router does on that answer has run.
 * An action whose answer changes nothing (no redirect, no revalidation) ends on its headers; one
 * the router commits ends once committed too.
 */

/**
 * How a screen fetch ended: answered, without an answer, or dropped before one came (the person went on,
 * or chose another view of the screen).
 */
type FetchEnd = "answered" | "failed" | "dropped";

type Listener = (path: string, how: FetchEnd) => void;

const listeners = new Set<Listener>();

/** Called by `NavProgress` when a screen fetch (not a prefetch, not an action) has ended. */
export function noteScreenFetchSettled(path: string, how: FetchEnd = "answered"): void {
  for (const listener of listeners) listener(path, how);
}

/**
 * Resolves when the next screen fetch for `path` (pathname and search) has ended, with how; or with null
 * after `timeoutMs` (the line is slow).
 */
export function nextScreenFetch(path: string, timeoutMs: number): Promise<FetchEnd | null> {
  return new Promise((resolve) => {
    const done = (how: FetchEnd | null) => {
      listeners.delete(listener);
      window.clearTimeout(timer);
      resolve(how);
    };
    const listener: Listener = (settled, how) => {
      if (settled === path) done(how);
    };
    const timer = window.setTimeout(() => done(null), timeoutMs);
    listeners.add(listener);
  });
}

let inFlight = 0;
const idleListeners = new Set<() => void>();

/** Whether any router fetch is in flight now. */
export function routerFetchesInFlight(): boolean {
  return inFlight > 0;
}

/**
 * Called by `NavProgress` as the router sends a fetch. The returned function ends it, once: the
 * last one ended tells every `whenRouterFetchesIdle` waiter.
 */
export function noteRouterFetchStarted(): () => void {
  inFlight += 1;
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    inFlight -= 1;
    if (inFlight > 0) return;
    const waiting = [...idleListeners];
    idleListeners.clear();
    for (const listener of waiting) listener();
  };
}

/** Runs `listener` once, when no router fetch is in flight (now, if none is). */
export function whenRouterFetchesIdle(listener: () => void): void {
  if (inFlight === 0) listener();
  else idleListeners.add(listener);
}

const commitListeners = new Set<() => void>();

/**
 * Called as the router commits a state: Next writes its own history entry (`__NA`) on every
 * commit (`HistoryUpdater`), and `NavProgress` reports each one here.
 */
export function noteRouterCommitted(): void {
  const waiting = [...commitListeners];
  commitListeners.clear();
  for (const listener of waiting) listener();
}

/** What the router does with an answer, which decides when its fetch has ended. */
export type AnswerUse =
  /** A screen: the router acts on it as it streams in. Ends once read to the end. */
  | "screen"
  /**
   * A server action's answer: one that revalidates or redirects is committed by the router only
   * after it has arrived (a new history entry when the address moved meanwhile), so it ends
   * once read **and** committed. One that changes nothing ends on its headers.
   */
  | "action";

/**
 * Ends a router fetch on its own completion, never after a timer: a fetch that ends late ends
 * late. Completion is the answer read to the end (a copy of the body, so the router reads the
 * original untouched) or failed (offline, an error, an abort); for an action's answer that the
 * router commits, also that commit. Then after the current task, so the work the router queued
 * on the answer (its microtasks: writing the data, deciding whether the tree still matches) has
 * run first. Once: an answer that broke off is not ended again by the router's next commit.
 */
export function endOnCompletion(
  response: Promise<Response>,
  end: () => void,
  use: AnswerUse = "screen",
  /** An action's answer the router will not act on (no redirect, no revalidation). */
  changesNothing: (answer: Response) => boolean = () => false,
  /**
   * Told once, whatever `end` waits for: the router has the whole answer (true), or never will: it broke
   * off, or none came (false).
   */
  onRead: (whole: boolean) => void = () => {},
): void {
  const afterThisTask = (run: () => void) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      run();
    };
    channel.port2.postMessage(null);
  };
  response.then(
    (answer) => {
      let read = false;
      let ended = false;
      // An action's answer the router commits: wait for that commit as well (a failed answer is
      // never committed, so it ends once read).
      let committed = use !== "action" || !answer.ok;
      const maybeEnd = () => {
        if (ended || !read || !committed) return;
        ended = true;
        afterThisTask(end);
      };
      if (use === "action" && changesNothing(answer)) {
        ended = true;
        afterThisTask(end);
      } else if (!committed) {
        commitListeners.add(() => {
          committed = true;
          maybeEnd();
        });
      }
      const finishRead = (whole: boolean) => {
        read = true;
        if (!whole) committed = true;
        afterThisTask(() => onRead(whole));
        maybeEnd();
      };
      const copy = answer.clone().body;
      if (!copy) finishRead(true);
      else
        copy.pipeTo(new WritableStream()).then(
          () => finishRead(true),
          () => finishRead(false),
        );
    },
    () =>
      afterThisTask(() => {
        onRead(false);
        end();
      }),
  );
}

/** Tests only: nothing in flight. */
export function resetRouterFetches(): void {
  inFlight = 0;
  idleListeners.clear();
  commitListeners.clear();
}
