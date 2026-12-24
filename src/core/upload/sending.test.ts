import { afterEach, describe, expect, it, vi } from "vitest";

import { anySending, rereadPage, setSending } from "./sending";

/** What a page has around it: its events, its address, and the version of MaxOff it was built with. */
function page() {
  const events = new EventTarget();
  const attributes = new Set<string>();
  const html = { hasAttribute: (name: string) => attributes.has(name) };
  const location = { pathname: "/tasks/1" };
  vi.stubGlobal("addEventListener", events.addEventListener.bind(events));
  vi.stubGlobal("removeEventListener", events.removeEventListener.bind(events));
  vi.stubGlobal("document", { documentElement: html });
  vi.stubGlobal("location", location);
  vi.stubEnv("NEXT_DEPLOYMENT_ID", "build-1");
  return {
    attributes,
    location,
    /** Whether closing MaxOff now would be asked about. */
    asks: () => !events.dispatchEvent(new Event("beforeunload", { cancelable: true })),
  };
}

const list = {};
const other = {};
afterEach(() => {
  setSending(list, null);
  setSending(other, null);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("closing MaxOff while this device sends files", () => {
  it("is asked about from the first file to the last, whatever screen is open", () => {
    const { asks } = page();
    expect(asks()).toBe(false);
    setSending(list, () => undefined);
    setSending(list, () => undefined);
    setSending(other, () => undefined);
    expect(asks()).toBe(true);
    setSending(list, null);
    expect([anySending(), asks()]).toEqual([true, true]);
    setSending(other, null);
    expect([anySending(), asks()]).toEqual([false, false]);
  });
});

describe("a re-read MaxOff starts by itself", () => {
  const answers = (id: string, status = 200) =>
    vi.fn(async () => Response.json({ id }, { status }));

  it("runs at once, with nothing asked, when no file is being sent", () => {
    page();
    const asked = answers("build-1");
    vi.stubGlobal("fetch", asked);
    const refresh = vi.fn();
    void rereadPage(refresh);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(asked).not.toHaveBeenCalled();
  });

  it("after a lost answer MaxOff is asked first, also with no files", async () => {
    page();
    const refresh = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
    );
    expect(await rereadPage(refresh, "always")).toBe(false);
    expect(refresh).not.toHaveBeenCalled();
    vi.stubGlobal("fetch", answers("build-1"));
    expect(await rereadPage(refresh, "always")).toBe(true);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("with files on their way: only once the same MaxOff has answered", async () => {
    page();
    setSending(list, () => undefined);
    vi.stubGlobal("fetch", answers("build-1"));
    const refresh = vi.fn();
    expect(await rereadPage(refresh)).toBe(true);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["no connection", () => vi.fn(() => Promise.reject(new TypeError("Failed to fetch")))],
    ["a server in trouble", () => answers("build-1", 503)],
    ["something that isn't MaxOff", () => vi.fn(async () => new Response("<html>"))],
    ["a MaxOff updated since", () => answers("build-2")],
  ])("%s: the page stays as it is, and the files go on", async (_, server) => {
    page();
    setSending(list, () => undefined);
    vi.stubGlobal("fetch", server());
    const refresh = vi.fn();
    expect(await rereadPage(refresh)).toBe(false);
    expect(refresh).not.toHaveBeenCalled();
  });

  it.each([
    [
      "on another page by now",
      (now: ReturnType<typeof page>) => (now.location.pathname = "/tasks"),
    ],
    ["on the way to one", (now: ReturnType<typeof page>) => now.attributes.add("data-nav-pending")],
  ])("%s: not read", async (_, move) => {
    const now = page();
    setSending(list, () => undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        move(now);
        return Response.json({ id: "build-1" });
      }),
    );
    const refresh = vi.fn();
    expect(await rereadPage(refresh)).toBe(false);
    expect(refresh).not.toHaveBeenCalled();
  });
});
