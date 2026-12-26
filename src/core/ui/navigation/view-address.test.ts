import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { actionLeavesScreen, isRouterActionFetch } from "./progress";
import {
  endOnCompletion,
  noteRouterCommitted,
  noteRouterFetchStarted,
  resetRouterFetches,
  routerFetchesInFlight,
} from "./screen-fetches";
import {
  dropViewAddress,
  replaceViewAddress,
  resetViewAddress,
  takeViewAddress,
  viewAddressWaiting,
} from "./view-address";

/** A page at `/tasks/t1` whose address writes are recorded. */
function stubPage() {
  const writes: string[] = [];
  const location = { pathname: "/tasks/t1", search: "" };
  const watchers = new Set<() => void>();
  const move = { now: false };
  /** The mark on the document comes or goes, and whoever watches it hears of it. */
  const mark = (now: boolean) => {
    move.now = now;
    for (const tell of [...watchers]) tell();
  };
  vi.stubGlobal("document", { documentElement: { hasAttribute: () => move.now } });
  vi.stubGlobal(
    "MutationObserver",
    class {
      constructor(private readonly tell: () => void) {}
      observe = () => void watchers.add(this.tell);
      disconnect = () => void watchers.delete(this.tell);
    },
  );
  vi.stubGlobal("window", {
    location,
    history: {
      replaceState: (_state: unknown, _unused: string, href: string) => {
        writes.push(href);
        const url = new URL(href, "http://app.test");
        location.pathname = url.pathname;
        location.search = url.search;
      },
    },
  });
  return { writes, location, mark };
}

/** Lets the answer's body copy finish and the task after it run. */
async function settle(): Promise<void> {
  await new Promise<void>((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      // One more task: `endOnCompletion` posts its own after the copy has been read.
      const after = new MessageChannel();
      after.port1.onmessage = () => {
        after.port1.close();
        resolve();
      };
      after.port2.postMessage(null);
    };
    channel.port2.postMessage(null);
  });
}

describe("the view's address (ARCHITECTURE §14.2 d)", () => {
  beforeEach(() => {
    resetRouterFetches();
    resetViewAddress();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is written at once when the router is not fetching", () => {
    const { writes } = stubPage();
    replaceViewAddress("/tasks/t1?tab=activity");
    expect(writes).toEqual(["/tasks/t1?tab=activity"]);
    expect(viewAddressWaiting()).toBe(false);
  });

  it("waits while a refresh is in flight, and only the last switch is written when it ends", () => {
    const { writes } = stubPage();
    const end = noteRouterFetchStarted();
    replaceViewAddress("/tasks/t1?tab=activity");
    replaceViewAddress("/tasks/t1?tab=details");
    expect(writes).toEqual([]);
    expect(viewAddressWaiting()).toBe(true);
    end();
    expect(writes).toEqual(["/tasks/t1?tab=details"]);
    expect(viewAddressWaiting()).toBe(false);
  });

  it("waits for every fetch in flight, and an end counted twice counts once", () => {
    const { writes } = stubPage();
    const first = noteRouterFetchStarted();
    const second = noteRouterFetchStarted();
    replaceViewAddress("/tasks/t1?tab=activity");
    first();
    first();
    expect(writes).toEqual([]);
    expect(routerFetchesInFlight()).toBe(true);
    second();
    expect(writes).toEqual(["/tasks/t1?tab=activity"]);
    expect(routerFetchesInFlight()).toBe(false);
  });

  it("is dropped when the screen has changed meanwhile", () => {
    const { writes, location } = stubPage();
    const end = noteRouterFetchStarted();
    replaceViewAddress("/tasks/t1?tab=activity");
    location.pathname = "/tasks";
    end();
    expect(writes).toEqual([]);
    expect(viewAddressWaiting()).toBe(false);
  });

  it("waits for a move under way when the reads are over, and is dropped as that move lands", () => {
    const { writes, location, mark } = stubPage();
    const end = noteRouterFetchStarted();
    replaceViewAddress("/tasks/t1?tab=activity");
    mark(true);
    end();
    expect(writes).toEqual([]);
    expect(viewAddressWaiting()).toBe(true);
    location.pathname = "/tasks/t2";
    mark(false);
    expect(writes).toEqual([]);
    expect(viewAddressWaiting()).toBe(false);
  });

  it("is dropped by a later move on the same screen: that one's address stands", () => {
    const { writes, location, mark } = stubPage();
    const end = noteRouterFetchStarted();
    replaceViewAddress("/tasks/t1?tab=activity");
    mark(true);
    end();
    location.search = "?tab=details";
    mark(false);
    expect(writes).toEqual([]);
    expect(viewAddressWaiting()).toBe(false);

    // Nor does a move after that one take it along.
    const again = noteRouterFetchStarted();
    replaceViewAddress("/tasks/t1?tab=activity");
    location.search = "";
    expect(takeViewAddress()).toBeNull();
    again();
    expect(writes).toEqual([]);
  });

  it("goes once with the move that adds an entry, and never to another screen's", () => {
    const { writes, location } = stubPage();
    const end = noteRouterFetchStarted();
    expect(takeViewAddress()).toBeNull();
    replaceViewAddress("/tasks/t1?tab=activity");
    expect(takeViewAddress()).toBe("/tasks/t1?tab=activity");
    expect(takeViewAddress()).toBeNull();
    replaceViewAddress("/tasks/t1?tab=details");
    location.pathname = "/tasks/t2";
    expect(takeViewAddress()).toBeNull();
    end();
    expect(writes).toEqual([]);
  });

  it("is forgotten when the same screen's view goes through the router, and the next one waits", () => {
    const { writes } = stubPage();
    const end = noteRouterFetchStarted();
    replaceViewAddress("/tasks/t1?tab=activity");
    dropViewAddress();
    expect(viewAddressWaiting()).toBe(false);
    replaceViewAddress("/tasks/t1?tab=details");
    end();
    expect(writes).toEqual(["/tasks/t1?tab=details"]);
  });

  it("is written when the move it waited for stood down on the same screen", () => {
    const { writes, mark } = stubPage();
    const end = noteRouterFetchStarted();
    replaceViewAddress("/tasks/t1?tab=activity");
    mark(true);
    end();
    // Another move takes its place at once: still waiting.
    mark(true);
    expect(writes).toEqual([]);
    // Another read is out as the move ends: that one is waited for too.
    const again = noteRouterFetchStarted();
    mark(false);
    expect(writes).toEqual([]);
    again();
    expect(writes).toEqual(["/tasks/t1?tab=activity"]);
  });

  it("follows a fetch's own completion: the answer read to the end, a failure, or no body", async () => {
    const { writes } = stubPage();
    let finish: (() => void) | undefined;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([1]));
        finish = () => controller.close();
      },
    });
    endOnCompletion(Promise.resolve(new Response(body)), noteRouterFetchStarted());
    replaceViewAddress("/tasks/t1?tab=activity");
    await settle();
    expect(writes).toEqual([]);
    finish?.();
    await settle();
    expect(writes).toEqual(["/tasks/t1?tab=activity"]);

    endOnCompletion(Promise.reject(new TypeError("offline")), noteRouterFetchStarted());
    replaceViewAddress("/tasks/t1?tab=details");
    expect(writes).toHaveLength(1);
    await settle();
    expect(writes).toEqual(["/tasks/t1?tab=activity", "/tasks/t1?tab=details"]);

    endOnCompletion(Promise.resolve(new Response(null, { status: 204 })), noteRouterFetchStarted());
    replaceViewAddress("/tasks/t1?tab=work");
    await settle();
    expect(writes.at(-1)).toBe("/tasks/t1?tab=work");
  });

  it("follows an answer whose body fails part way (an abort)", async () => {
    const { writes } = stubPage();
    let fail: (() => void) | undefined;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        fail = () => controller.error(new DOMException("aborted", "AbortError"));
      },
    });
    endOnCompletion(Promise.resolve(new Response(body)), noteRouterFetchStarted());
    replaceViewAddress("/tasks/t1?tab=activity");
    await settle();
    expect(writes).toEqual([]);
    fail?.();
    await settle();
    expect(writes).toEqual(["/tasks/t1?tab=activity"]);
  });

  it("leaves the router's own answer readable", async () => {
    stubPage();
    const answer = Promise.resolve(new Response("flight"));
    endOnCompletion(answer, noteRouterFetchStarted());
    expect(await (await answer).text()).toBe("flight");
  });

  it("an action's answer that changes nothing ends on its headers", async () => {
    const { writes } = stubPage();
    const body = new ReadableStream<Uint8Array>({ start: () => undefined });
    endOnCompletion(
      Promise.resolve(new Response(body, { headers: { "x-action-revalidated": "0" } })),
      noteRouterFetchStarted(),
      "action",
      (answer) => actionLeavesScreen(answer.headers),
    );
    replaceViewAddress("/tasks/t1?tab=activity");
    await settle();
    expect(writes).toEqual(["/tasks/t1?tab=activity"]);
  });

  it("an action's answer the router commits ends once read and committed, in either order", async () => {
    const { writes } = stubPage();
    const revalidated = () => new Response("flight", { headers: { "x-action-revalidated": "1" } });
    const leaves = (answer: Response) => actionLeavesScreen(answer.headers);

    endOnCompletion(Promise.resolve(revalidated()), noteRouterFetchStarted(), "action", leaves);
    replaceViewAddress("/tasks/t1?tab=activity");
    await settle();
    // Read to the end, not yet committed: the address waits (Next would push a duplicate entry).
    expect(writes).toEqual([]);
    noteRouterCommitted();
    await settle();
    expect(writes).toEqual(["/tasks/t1?tab=activity"]);

    // Committed while the answer still streams: it ends once read.
    let finish: (() => void) | undefined;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        finish = () => controller.close();
      },
    });
    endOnCompletion(
      Promise.resolve(new Response(body, { headers: { "x-action-revalidated": "2" } })),
      noteRouterFetchStarted(),
      "action",
      leaves,
    );
    replaceViewAddress("/tasks/t1?tab=details");
    await settle();
    noteRouterCommitted();
    await settle();
    expect(writes).toHaveLength(1);
    finish?.();
    await settle();
    expect(writes.at(-1)).toBe("/tasks/t1?tab=details");
  });

  it("a failed action's answer is never committed, so it ends once read", async () => {
    const { writes } = stubPage();
    endOnCompletion(
      Promise.resolve(new Response("error", { status: 500 })),
      noteRouterFetchStarted(),
      "action",
      (answer) => actionLeavesScreen(answer.headers),
    );
    replaceViewAddress("/tasks/t1?tab=activity");
    await settle();
    expect(writes).toEqual(["/tasks/t1?tab=activity"]);
  });

  it("tells an action's call and an answer that changes nothing", () => {
    const action = new Headers({ "next-action": "abc" });
    expect(isRouterActionFetch("POST", action)).toBe(true);
    expect(isRouterActionFetch("GET", action)).toBe(false);
    expect(isRouterActionFetch("POST", new Headers())).toBe(false);
    expect(actionLeavesScreen(new Headers())).toBe(true);
    expect(actionLeavesScreen(new Headers({ "x-action-revalidated": "0" }))).toBe(true);
    expect(actionLeavesScreen(new Headers({ "x-action-revalidated": "1" }))).toBe(false);
    expect(actionLeavesScreen(new Headers({ "x-action-revalidated": "2" }))).toBe(false);
    expect(actionLeavesScreen(new Headers({ "x-action-redirect": "/tasks;push" }))).toBe(false);
  });
});
