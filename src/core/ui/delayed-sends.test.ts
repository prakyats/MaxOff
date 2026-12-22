import { afterEach, describe, expect, it, vi } from "vitest";

import { anySendWaiting, DelayedSends, onLeaving, sentAtLeaving, UNDO_MS } from "./delayed-sends";

/** Timers you advance by hand, so every rule is checked without waiting six seconds. */
function fakeTimers() {
  let now = 0;
  let next = 1;
  const timers = new Map<number, { at: number; run: () => void }>();
  return {
    timers: {
      set: (run: () => void, ms: number) => {
        const id = next++;
        timers.set(id, { at: now + ms, run });
        return id;
      },
      clear: (id: unknown) => {
        timers.delete(id as number);
      },
    },
    advance(ms: number) {
      now += ms;
      for (const [id, timer] of [...timers]) {
        if (timer.at <= now) {
          timers.delete(id);
          timer.run();
        }
      }
    },
    pending: () => timers.size,
  };
}

function setup() {
  const clock = fakeTimers();
  const sent: string[] = [];
  const sends = new DelayedSends((id) => sent.push(id), UNDO_MS, clock.timers);
  return { clock, sent, sends };
}

describe("DelayedSends: undo is a delayed send, nothing is recorded unless kept", () => {
  it("waits six seconds, then sends", () => {
    const { clock, sent, sends } = setup();
    sends.schedule("a");
    clock.advance(UNDO_MS - 1);
    expect(sent).toEqual([]);
    expect(sends.isWaiting("a")).toBe(true);
    clock.advance(1);
    expect(sent).toEqual(["a"]);
    expect(sends.isWaiting("a")).toBe(false);
  });

  it("undo before the send means it never happens", () => {
    const { clock, sent, sends } = setup();
    sends.schedule("a");
    expect(sends.undo("a")).toBe(true);
    clock.advance(UNDO_MS * 2);
    expect(sent).toEqual([]);
    expect(clock.pending()).toBe(0);
  });

  it("undo after the send is too late and says so", () => {
    const { clock, sends } = setup();
    sends.schedule("a");
    clock.advance(UNDO_MS);
    expect(sends.undo("a")).toBe(false);
  });

  it("gives each approval its own timer; several wait at once", () => {
    const { clock, sent, sends } = setup();
    sends.schedule("a");
    clock.advance(2000);
    sends.schedule("b");
    clock.advance(UNDO_MS - 2000);
    expect(sent).toEqual(["a"]);
    sends.undo("b");
    clock.advance(UNDO_MS);
    expect(sent).toEqual(["a"]);
  });

  it("flush sends everything still waiting at once (the app hidden, closed or left)", () => {
    const { clock, sent, sends } = setup();
    sends.schedule("a");
    sends.schedule("b");
    expect(sends.flush()).toEqual(["a", "b"]);
    expect(sent).toEqual(["a", "b"]);
    clock.advance(UNDO_MS);
    expect(sent).toEqual(["a", "b"]);
    expect(sends.flush()).toEqual([]);
  });

  it("reports an open Undo window to refresh-on-return until each send leaves or is undone", () => {
    const first = setup();
    const second = setup();
    expect(anySendWaiting()).toBe(false);
    first.sends.schedule("a");
    second.sends.schedule("b");
    expect(anySendWaiting()).toBe(true);
    first.sends.undo("a");
    expect(anySendWaiting()).toBe(true);
    second.clock.advance(UNDO_MS);
    expect(anySendWaiting()).toBe(false);
    first.sends.schedule("c");
    first.sends.flush();
    expect(anySendWaiting()).toBe(false);
  });

  it("scheduling the same row twice sends it once", () => {
    const { clock, sent, sends } = setup();
    sends.schedule("a");
    sends.schedule("a");
    clock.advance(UNDO_MS);
    expect(sent).toEqual(["a"]);
  });

  it("sends with the latest callback, also what was already waiting", () => {
    const { clock, sent, sends } = setup();
    const later: string[] = [];
    sends.schedule("a");
    sends.sendWith((id) => later.push(id));
    clock.advance(UNDO_MS);
    expect(sent).toEqual([]);
    expect(later).toEqual(["a"]);
  });
});

describe("onLeaving: what still waits is sent before the page goes", () => {
  afterEach(() => vi.unstubAllGlobals());

  function page() {
    const win = new EventTarget();
    const doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
    vi.stubGlobal("window", win);
    vi.stubGlobal("document", doc);
    const kept = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    });
    const { sent, sends } = setup();
    return { win, doc, sent, sends, stop: onLeaving(() => sends.flush()) };
  }

  it("a full load sends at `beforeunload`, while the page can still make a request", () => {
    const { win, sent, sends } = page();
    sends.schedule("a");
    win.dispatchEvent(new Event("beforeunload"));
    expect(sent).toEqual(["a"]);
    // The later event finds nothing waiting: never sent twice.
    win.dispatchEvent(new Event("pagehide"));
    expect(sent).toEqual(["a"]);
  });

  it("tells the next page, once, that something was sent; nothing when nothing waited", () => {
    const { win, doc, sends } = page();
    win.dispatchEvent(new Event("beforeunload"));
    expect(sentAtLeaving(), "nothing was waiting").toBe(false);
    // Put away, the page is still there when the answer comes, and reads itself again.
    sends.schedule("a");
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(sentAtLeaving()).toBe(false);
    sends.schedule("b");
    win.dispatchEvent(new Event("beforeunload"));
    win.dispatchEvent(new Event("pagehide"));
    expect(sentAtLeaving()).toBe(true);
    expect(sentAtLeaving(), "asked again").toBe(false);
  });

  it("still sends where the browser refuses the tab's storage", () => {
    const { win, sent, sends } = page();
    vi.stubGlobal("sessionStorage", undefined);
    sends.schedule("a");
    win.dispatchEvent(new Event("beforeunload"));
    expect(sent).toEqual(["a"]);
    expect(sentAtLeaving()).toBe(false);
  });

  it("a browser that never says `beforeunload` sends at `pagehide`", () => {
    const { win, sent, sends } = page();
    sends.schedule("a");
    win.dispatchEvent(new Event("pagehide"));
    expect(sent).toEqual(["a"]);
  });

  it("the app put away sends; coming back does not", () => {
    const { doc, sent, sends } = page();
    sends.schedule("a");
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(sent).toEqual([]);
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(sent).toEqual(["a"]);
  });

  it("stops listening when asked", () => {
    const { win, doc, sent, sends, stop } = page();
    stop();
    sends.schedule("a");
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    win.dispatchEvent(new Event("beforeunload"));
    win.dispatchEvent(new Event("pagehide"));
    expect(sent).toEqual([]);
  });
});
