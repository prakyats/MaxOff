import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type inTurn as InTurn, TURN_WAIT_MS } from "./idle-queue";
import { LAZY_FAILED_EVENT } from "./lazy-failed";

/**
 * The parts a page loads after itself take turns (`idle-queue.ts`): the browser's idle moments are
 * handed out by the test, one at a time, and the clock is the test's own.
 */
let inTurn: typeof InTurn;
/** The idle callbacks asked for and not yet given. */
let idle: Array<() => void>;
let loaded: string[];
/** What the window was told did not load. */
let lost: unknown[];

const settle = () => vi.advanceTimersByTimeAsync(0);
/** Gives the page one idle moment and lets what it started settle. */
async function idleMoment(): Promise<void> {
  idle.shift()?.();
  await settle();
}
const part = (name: string) => () => {
  loaded.push(name);
};
/** A chunk on its way: `arrive()` ends its import. */
function slow(name: string) {
  let arrive = () => {};
  const load = () => {
    loaded.push(name);
    return new Promise<void>((resolve) => {
      arrive = resolve;
    });
  };
  return { load, arrive: () => arrive() };
}

async function fresh(withIdle: boolean): Promise<void> {
  vi.resetModules();
  vi.useFakeTimers();
  idle = [];
  loaded = [];
  lost = [];
  vi.stubGlobal("window", {
    dispatchEvent: (event: CustomEvent) =>
      event.type === LAZY_FAILED_EVENT && lost.push(event.detail),
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms),
    clearTimeout: (timer: ReturnType<typeof setTimeout>) => clearTimeout(timer),
    ...(withIdle ? { requestIdleCallback: (run: () => void) => idle.push(run) } : {}),
  });
  ({ inTurn } = await import("./idle-queue"));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("inTurn: the after-page parts, one idle moment each", () => {
  beforeEach(() => fresh(true));

  it("starts nothing until the page is idle, then one part a turn", async () => {
    const first = slow("first");
    inTurn(first.load, {});
    inTurn(part("second"), {});
    await settle();
    expect(loaded).toEqual([]);
    await idleMoment();
    expect(loaded).toEqual(["first"]);
    // The first chunk is still on its way: no idle moment is asked for on the second's behalf.
    expect(idle).toHaveLength(0);
    first.arrive();
    await settle();
    expect(idle).toHaveLength(1);
    await idleMoment();
    expect(loaded).toEqual(["first", "second"]);
  });

  it("takes what someone may tap first and the live bell last, whoever asked first", async () => {
    inTurn(part("live bell"), { rank: 2 });
    inTurn(part("draws nothing"), { rank: 1 });
    inTurn(part("More"), { rank: 0 });
    await idleMoment();
    await idleMoment();
    await idleMoment();
    expect(loaded).toEqual(["More", "draws nothing", "live bell"]);
  });

  it("gives every part of one loader the same turn: a long list's menus are one chunk", async () => {
    const menu = () => {};
    for (let row = 1; row <= 40; row++) inTurn(part(`row ${row}`), { key: menu, rank: 0 });
    inTurn(part("other"), { rank: 0 });
    await idleMoment();
    expect(loaded).toHaveLength(40);
    await idleMoment();
    expect(loaded.at(-1)).toBe("other");
  });

  it("holds no part past its wait, counted from when it asked: a slow chunk, a page never idle", async () => {
    inTurn(slow("never arrives").load, { wait: 2_000 });
    await idleMoment();
    await vi.advanceTimersByTimeAsync(500);
    inTurn(part("asked at 500"), { wait: 2_000 });
    await vi.advanceTimersByTimeAsync(1_999);
    expect(loaded).toEqual(["never arrives"]);
    await vi.advanceTimersByTimeAsync(1);
    expect(loaded).toEqual(["never arrives", "asked at 500"]);
  });

  it("ends a turn whose download hangs: a part that asks later still gets an idle moment", async () => {
    const hung = slow("hung");
    inTurn(hung.load, {});
    await idleMoment();
    expect(loaded).toEqual(["hung"]);
    await vi.advanceTimersByTimeAsync(TURN_WAIT_MS);
    inTurn(part("later"), {});
    await idleMoment();
    expect(loaded, "at the next idle moment, not at its own deadline").toEqual(["hung", "later"]);
    // Should the hung one still arrive, its old turn takes nothing from the one running now.
    const now = slow("now");
    inTurn(now.load, {});
    await idleMoment();
    hung.arrive();
    inTurn(part("last"), {});
    await settle();
    expect(idle, "one turn at a time, still").toHaveLength(0);
    now.arrive();
    await settle();
    await idleMoment();
    expect(loaded).toEqual(["hung", "later", "now", "last"]);
  });

  it("loads a part once, when its deadline and its turn meet", async () => {
    inTurn(part("once"), { wait: 2_000 });
    await vi.advanceTimersByTimeAsync(2_000);
    await idleMoment();
    expect(loaded).toEqual(["once"]);
    // The queue is free again for the next screen's parts.
    inTurn(part("next screen"), {});
    await idleMoment();
    expect(loaded).toEqual(["once", "next screen"]);
  });

  it("never loads a part whose screen was left", async () => {
    const leave = inTurn(part("gone"), {});
    inTurn(part("kept"), {});
    leave();
    await idleMoment();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(loaded).toEqual(["kept"]);
  });

  it("tells the window of a file that did not load, once, and the rest still get their turn", async () => {
    inTurn(() => {
      loaded.push("offline");
      return Promise.reject(new Error("offline"));
    }, {});
    inTurn(part("next"), {});
    await idleMoment();
    await idleMoment();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(loaded).toEqual(["offline", "next"]);
    expect(lost).toEqual([new Error("offline")]);
  });
});

describe("inTurn where the browser cannot say when it is idle (Safari)", () => {
  beforeEach(() => fresh(false));

  it("waits 200 ms after the page for the first part, then a short gap between turns", async () => {
    inTurn(part("first"), {});
    inTurn(part("second"), {});
    await vi.advanceTimersByTimeAsync(199);
    expect(loaded).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(loaded).toEqual(["first"]);
    await vi.advanceTimersByTimeAsync(50);
    expect(loaded).toEqual(["first", "second"]);
  });
});
