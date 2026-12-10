import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type * as GateModule from "./tab-prefetch-gate";

/**
 * The bar-first gate (`tab-prefetch-gate.ts`): Today's task rows prefetch only once the bar's
 * `/tasks` loading prefetch has left, and every way it can open. The module keeps its state for
 * the document, so each test loads it afresh on a fresh window.
 */

type Gate = typeof GateModule;

let win: EventTarget;
let online: boolean;

async function load(): Promise<Gate> {
  vi.resetModules();
  return import("./tab-prefetch-gate");
}

const prefetch = (headers: Record<string, string>) =>
  new Headers({ rsc: "1", "next-router-prefetch": "1", ...headers });
const LOADING = prefetch({ "next-router-state-tree": "%5B%22%22%5D" });
const TREE = prefetch({ "next-router-segment-prefetch": "/_tree" });

beforeEach(() => {
  win = new EventTarget();
  online = true;
  vi.stubGlobal("window", win);
  vi.stubGlobal("navigator", {
    get onLine() {
      return online;
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a gate", () => {
  it("is open for an href nobody expects (desktop, data saver, the page itself)", async () => {
    const gate = await load();
    expect(gate.tabPrefetchOpen("/tasks")).toBe(true);
  });

  it("shuts while the bar's prefetch is expected, and opens when its loading prefetch leaves", async () => {
    const gate = await load();
    gate.expectTabPrefetch("/tasks");
    expect(gate.tabPrefetchOpen("/tasks")).toBe(false);
    const send = vi.fn(() => Promise.resolve(new Response("")));
    gate.watchTabPrefetch("/tasks", LOADING, send);
    // Open as the request goes, before its answer: its form is fixed by then.
    expect(gate.tabPrefetchOpen("/tasks")).toBe(true);
    expect(send).toHaveBeenCalledOnce();
  });

  it("opens even when the loading prefetch left before the shell expected it", async () => {
    const gate = await load();
    gate.watchTabPrefetch("/tasks", LOADING, () => Promise.resolve(new Response("")));
    gate.expectTabPrefetch("/tasks");
    expect(gate.tabPrefetchOpen("/tasks")).toBe(true);
  });

  it("stays shut for another address's prefetch, and for the route tree's", async () => {
    const gate = await load();
    gate.expectTabPrefetch("/tasks");
    gate.watchTabPrefetch("/clients", LOADING, () => Promise.resolve(new Response("")));
    await gate.watchTabPrefetch("/tasks", TREE, () => Promise.resolve(new Response("")));
    await Promise.resolve();
    expect(gate.tabPrefetchOpen("/tasks")).toBe(false);
  });

  it("opens when the route tree's answer is not ok", async () => {
    const gate = await load();
    gate.expectTabPrefetch("/tasks");
    await gate.watchTabPrefetch("/tasks", TREE, () =>
      Promise.resolve(new Response("", { status: 503 })),
    );
    await Promise.resolve();
    expect(gate.tabPrefetchOpen("/tasks")).toBe(true);
  });

  it("opens when the route tree's fetch fails", async () => {
    const gate = await load();
    gate.expectTabPrefetch("/tasks");
    const answer = gate.watchTabPrefetch("/tasks", TREE, () =>
      Promise.reject(new TypeError("offline")),
    );
    await expect(answer).rejects.toThrow("offline");
    await Promise.resolve();
    expect(gate.tabPrefetchOpen("/tasks")).toBe(true);
  });

  it("tells its readers when it opens, once", async () => {
    const gate = await load();
    const heard = vi.fn();
    gate.onTabPrefetchGates(heard);
    gate.expectTabPrefetch("/tasks");
    heard.mockClear();
    gate.watchTabPrefetch("/tasks", LOADING, () => Promise.resolve(new Response("")));
    gate.watchTabPrefetch("/tasks", LOADING, () => Promise.resolve(new Response("")));
    expect(heard).toHaveBeenCalledOnce();
    gate.openAllTabPrefetchGates("pointerdown");
    gate.openAllTabPrefetchGates("navigation");
    expect(heard).toHaveBeenCalledTimes(2);
  });
});

describe("every gate opens, never to stay shut", () => {
  const events = [
    ["the first finger or pointer down", "pointerdown"],
    ["the first key", "keydown"],
    ["going offline", "offline"],
    ["leaving the page", "pagehide"],
  ] as const;
  for (const [what, type] of events) {
    it(`on ${what}`, async () => {
      const gate = await load();
      gate.expectTabPrefetch("/tasks");
      expect(gate.tabPrefetchOpen("/tasks")).toBe(false);
      win.dispatchEvent(new Event(type));
      expect(gate.tabPrefetchOpen("/tasks")).toBe(true);
      expect(gate.tabPrefetchGatesOpenedBy()).toBe(type === "pagehide" ? "navigation" : type);
      // And for the rest of the document: an href expected later is open too.
      gate.expectTabPrefetch("/clients");
      expect(gate.tabPrefetchOpen("/clients")).toBe(true);
    });
  }

  it("at once when the page is already offline", async () => {
    online = false;
    const gate = await load();
    gate.expectTabPrefetch("/tasks");
    expect(gate.tabPrefetchOpen("/tasks")).toBe(true);
    expect(gate.tabPrefetchGatesOpenedBy()).toBe("offline");
  });

  it("on a navigation (the router's or a tap's, `nav-progress`)", async () => {
    const gate = await load();
    gate.expectTabPrefetch("/tasks");
    gate.openAllTabPrefetchGates("navigation");
    expect(gate.tabPrefetchOpen("/tasks")).toBe(true);
  });

  it("with data saver on (the shell expects nothing then, `usePrefetchTabs`)", async () => {
    const gate = await load();
    gate.openAllTabPrefetchGates("less-data");
    gate.expectTabPrefetch("/tasks");
    expect(gate.tabPrefetchOpen("/tasks")).toBe(true);
  });
});
