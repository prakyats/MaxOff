import { afterEach, describe, expect, it, vi } from "vitest";

import { appNotice } from "@/core/ui/connection/app-updated";
import { setEditDirty } from "@/core/ui/edit/edit-guard";
import { noteUnsent } from "@/core/ui/edit/typed-words";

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
  vi.stubGlobal("navigator", { onLine: true });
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

  it("runs only once the same MaxOff has answered", async () => {
    page();
    const asked = answers("build-1");
    vi.stubGlobal("fetch", asked);
    const refresh = vi.fn();
    expect(await rereadPage(refresh)).toBe("read");
    expect(asked).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("offline: nothing is even asked", async () => {
    page();
    const asked = answers("build-1");
    vi.stubGlobal("fetch", asked);
    vi.stubGlobal("navigator", { onLine: false });
    const refresh = vi.fn();
    expect(await rereadPage(refresh)).toBe("no-answer");
    expect([asked.mock.calls.length, refresh.mock.calls.length]).toEqual([0, 0]);
  });

  it("the person's own Retry of a screen on its way is read while it is", async () => {
    page().attributes.add("data-nav-pending");
    vi.stubGlobal("fetch", answers("build-1"));
    const refresh = vi.fn();
    expect(await rereadPage(refresh, "moving")).toBe("read");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      "no connection",
      "no-answer",
      () => vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
    ],
    ["a server in trouble", "no-answer", () => answers("build-1", 503)],
    ["something that isn't MaxOff", "no-answer", () => vi.fn(async () => new Response("<html>"))],
  ])("%s: the page stays as it is", async (_, how, server) => {
    page();
    vi.stubGlobal("fetch", server());
    const refresh = vi.fn();
    expect(await rereadPage(refresh)).toBe(how);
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
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        move(now);
        return Response.json({ id: "build-1" });
      }),
    );
    const refresh = vi.fn();
    expect(await rereadPage(refresh)).toBe("not-now");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("a MaxOff updated since, and nothing here to lose: read as ever, which loads the new one", async () => {
    page();
    vi.stubGlobal("fetch", answers("build-2"));
    const refresh = vi.fn();
    expect(await rereadPage(refresh)).toBe("read");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(appNotice()).toBeNull();
  });

  it.each([
    ["a file on its way", (on: boolean) => setSending(list, on ? () => undefined : null)],
    ["an edit not saved", (on: boolean) => setEditDirty("edit", on)],
    ["a message not sent yet", (on: boolean) => noteUnsent("chat", on)],
  ])("a MaxOff updated since, and %s: the page stays, and the notice says so", async (_, hold) => {
    page();
    hold(true);
    vi.stubGlobal("fetch", answers("build-2"));
    const refresh = vi.fn();
    expect(await rereadPage(refresh)).toBe("not-now");
    expect(refresh).not.toHaveBeenCalled();
    expect(appNotice()).toBe("updated");
    hold(false);
  });
});
