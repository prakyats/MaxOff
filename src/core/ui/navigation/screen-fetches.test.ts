import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { endOnCompletion, noteRouterCommitted, resetRouterFetches } from "./screen-fetches";

/** The answer to an action, its body in the test's hands. */
function answer() {
  let body: ReadableStreamDefaultController<Uint8Array>;
  const response = new Response(
    new ReadableStream<Uint8Array>({ start: (own) => void (body = own) }),
    { headers: { "x-action-revalidated": "1" } },
  );
  return {
    response: Promise.resolve(response),
    close: () => body.close(),
    breaksOff: () => body.error(new TypeError("network error")),
  };
}

const tasks = async () => {
  for (let turn = 0; turn < 5; turn++) await new Promise((resolve) => setTimeout(resolve, 0));
};

beforeEach(resetRouterFetches);
afterEach(resetRouterFetches);

describe("when an action's fetch has ended", () => {
  it("once it is read and the router has drawn it; that it is read is told before", async () => {
    const [end, read] = [vi.fn(), vi.fn()];
    const save = answer();
    endOnCompletion(save.response, end, "action", undefined, read);
    await tasks();
    expect(read).not.toHaveBeenCalled();
    save.close();
    await tasks();
    expect(read).toHaveBeenCalledExactlyOnceWith(true);
    expect(end).not.toHaveBeenCalled();
    noteRouterCommitted();
    await tasks();
    expect(end).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("once, when it breaks off: what the router draws later does not end it again", async () => {
    // Counted twice, every re-read after it waited for good behind an action that was over (v7.1's review).
    const [end, read] = [vi.fn(), vi.fn()];
    const save = answer();
    endOnCompletion(save.response, end, "action", undefined, read);
    await tasks();
    save.breaksOff();
    await tasks();
    expect(read).toHaveBeenCalledExactlyOnceWith(false);
    expect(end).toHaveBeenCalledTimes(1);
    noteRouterCommitted();
    await tasks();
    expect(read).toHaveBeenCalledTimes(1);
    expect(end).toHaveBeenCalledTimes(1);
  });

  it("when none came at all", async () => {
    const [end, read] = [vi.fn(), vi.fn()];
    endOnCompletion(
      Promise.reject(new TypeError("Failed to fetch")),
      end,
      "action",
      undefined,
      read,
    );
    await tasks();
    expect(read).toHaveBeenCalledExactlyOnceWith(false);
    expect(end).toHaveBeenCalledTimes(1);
  });

  it("on its headers, when it changes nothing on the screen; the router is still reading it", async () => {
    // A refresh sent in between waited in the router behind it, and behind the next action too.
    const [end, read] = [vi.fn(), vi.fn()];
    const save = answer();
    endOnCompletion(save.response, end, "action", () => true, read);
    await tasks();
    expect(end).toHaveBeenCalledTimes(1);
    expect(read).not.toHaveBeenCalled();
    save.close();
    await tasks();
    expect(read).toHaveBeenCalledExactlyOnceWith(true);
    expect(end).toHaveBeenCalledTimes(1);
  });
});
