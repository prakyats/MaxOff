// Page inventory: what a page still has to do. The tool waits for that, never for a length of time that is
// long enough on a quiet machine and too short on a busy one.

/**
 * Runs in every page before its own scripts, after `stopWrites`: keeps count of what the page has
 * planned or asked for and not had yet: a short timer, idle work, a request until its last byte, a
 * script on its way, a step back in the history. `window.__inventoryWork()` says how much.
 */
export function watchWork() {
  /** A longer timer is a clock or a reminder, not a part of what a press does. */
  const SHORT = 500;
  /** Nothing is waited for longer than this: a stream that stays open, an event that never comes. */
  const LONGEST = 4_000;
  /** @type {Set<unknown>} */
  const planned = new Set();
  const set = window.setTimeout.bind(window);
  const clear = window.clearTimeout.bind(window);
  const until = (/** @type {(done: () => void) => void} */ start) => {
    const key = {};
    planned.add(key);
    const limit = set(() => planned.delete(key), LONGEST);
    start(() => {
      clear(limit);
      planned.delete(key);
    });
  };
  Object.assign(window, {
    __inventoryWork: () => planned.size,
    // The tool's own waits, which are no work of the page's.
    __inventoryTimeout: set,
  });

  /** @type {any} */ (window).setTimeout = (
    /** @type {TimerHandler} */ run,
    /** @type {number} */ delay = 0,
    /** @type {any[]} */ ...rest
  ) => {
    if (typeof run !== "function" || delay > SHORT) return set(run, delay, ...rest);
    const id = set(() => {
      planned.delete(id);
      run(...rest);
    }, delay);
    planned.add(id);
    return id;
  };
  /** @type {any} */ (window).clearTimeout = (/** @type {number} */ id) => {
    planned.delete(id);
    clear(id);
  };

  const idle = window.requestIdleCallback.bind(window);
  const cancelIdle = window.cancelIdleCallback.bind(window);
  window.requestIdleCallback = (run, options) => {
    const id = idle((deadline) => {
      planned.delete(`idle ${id}`);
      run(deadline);
    }, options);
    planned.add(`idle ${id}`);
    return id;
  };
  window.cancelIdleCallback = (id) => {
    planned.delete(`idle ${id}`);
    cancelIdle(id);
  };

  const send = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const answer = send(input, init);
    until((done) => {
      answer
        .then((response) => (response.body ? response.clone().arrayBuffer() : null))
        // Read to its end; what was asked for is drawn in the turns after.
        .then(() => set(done, 30), done);
    });
    return answer;
  };

  new MutationObserver((changes) => {
    for (const change of changes) {
      for (const node of change.addedNodes) {
        // One for old browsers only (`nomodule`) is never fetched.
        if (!(node instanceof HTMLScriptElement) || !node.src || node.noModule) continue;
        until((done) => {
          node.addEventListener("load", () => set(done, 30), { once: true });
          node.addEventListener("error", done, { once: true });
        });
      }
    }
  }).observe(document, { subtree: true, childList: true });

  for (const step of /** @type {const} */ (["back", "forward", "go"])) {
    const go = history[step].bind(history);
    history[step] = (/** @type {any[]} */ ...by) => {
      until((done) => window.addEventListener("popstate", () => set(done, 30), { once: true }));
      go(...by);
    };
  }
}
