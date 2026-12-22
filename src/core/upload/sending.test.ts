import { afterEach, describe, expect, it, vi } from "vitest";

import { anySending, rereadWouldStopFiles, setSending } from "./sending";

/** The browser's own events, and whether it has a connection. */
function browser(onLine = true) {
  const events = new EventTarget();
  vi.stubGlobal("addEventListener", events.addEventListener.bind(events));
  vi.stubGlobal("removeEventListener", events.removeEventListener.bind(events));
  vi.stubGlobal("navigator", { onLine });
  /** Whether closing MaxOff now would be asked about. */
  return () => !events.dispatchEvent(new Event("beforeunload", { cancelable: true }));
}

const list = {};
const other = {};
afterEach(() => {
  setSending(list, false);
  setSending(other, false);
  vi.unstubAllGlobals();
});

describe("what this device is sending", () => {
  it("closing MaxOff is asked about from the first file to the last, whatever screen is open", () => {
    const asks = browser();
    expect(asks()).toBe(false);
    setSending(list, true);
    setSending(list, true);
    setSending(other, true);
    expect(asks()).toBe(true);
    setSending(list, false);
    expect([anySending(), asks()]).toEqual([true, true]);
    setSending(other, false);
    expect([anySending(), asks()]).toEqual([false, false]);
  });

  it("a page's own re-read waits only without a connection, and only while files are sent", () => {
    browser(false);
    expect(rereadWouldStopFiles()).toBe(false);
    setSending(list, true);
    expect(rereadWouldStopFiles()).toBe(true);
    vi.stubGlobal("navigator", { onLine: true });
    expect(rereadWouldStopFiles()).toBe(false);
  });
});
