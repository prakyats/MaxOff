import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createHeldTap } from "./held-tap";

const ORIGIN = "https://app.example";

class FakeElement {
  constructor(readonly link: FakeLink | null = null) {}
  closest(selector: string) {
    return selector === "a[href]" ? this.link : null;
  }
}

class FakeLink extends FakeElement {
  origin = ORIGIN;
  target = "";
  isConnected = true;
  readonly click = vi.fn();
  constructor(readonly attributes: readonly string[] = []) {
    super();
  }
  override closest(selector: string) {
    return selector === "a[href]" ? this : null;
  }
  hasAttribute(name: string) {
    return this.attributes.includes(name);
  }
}

/** A closed layer's step back is under way until `land()`. */
function setup(underWay = true) {
  let landing = underWay;
  const waiting: (() => void)[] = [];
  const onTap = createHeldTap({ landing: () => landing, landed: (fn) => waiting.push(fn) });
  const tap = (target: FakeElement, event: Record<string, unknown> = {}) => {
    const preventDefault = vi.fn();
    const stopImmediatePropagation = vi.fn();
    onTap({
      isTrusted: true,
      defaultPrevented: false,
      button: 0,
      target,
      ...event,
      preventDefault,
      stopImmediatePropagation,
    } as unknown as MouseEvent);
    const held = preventDefault.mock.calls.length === 1;
    expect(stopImmediatePropagation).toHaveBeenCalledTimes(held ? 1 : 0);
    return held;
  };
  const land = () => {
    landing = false;
    for (const fn of waiting.splice(0)) fn();
  };
  return { tap, land };
}

describe("a link tapped while a closed layer's step back is still landing (v7.0)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("Element", FakeElement);
    vi.stubGlobal("HTMLAnchorElement", FakeLink);
    vi.stubGlobal("window", { location: { origin: ORIGIN }, setTimeout });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("waits, and is made once the step has landed, out of the popstate's dispatch", () => {
    const { tap, land } = setup();
    const link = new FakeLink();
    // On an icon inside the link, as a finger does.
    expect(tap(new FakeElement(link))).toBe(true);
    expect(link.click).not.toHaveBeenCalled();
    land();
    expect(link.click, "not inside the popstate").not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(link.click).toHaveBeenCalledTimes(1);
  });

  it("goes straight through with no step under way", () => {
    const { tap } = setup(false);
    expect(tap(new FakeLink())).toBe(false);
  });

  it("of several taps makes the last one, once", () => {
    const { tap, land } = setup();
    const row = new FakeLink();
    const tab = new FakeLink();
    expect(tap(row)).toBe(true);
    expect(tap(tab)).toBe(true);
    expect(tap(tab)).toBe(true);
    land();
    vi.runAllTimers();
    expect(row.click).not.toHaveBeenCalled();
    expect(tab.click).toHaveBeenCalledTimes(1);
  });

  it("a link that has left the page meanwhile is let go", () => {
    const { tap, land } = setup();
    const link = new FakeLink();
    tap(link);
    link.isConnected = false;
    land();
    vi.runAllTimers();
    expect(link.click).not.toHaveBeenCalled();
  });

  it("holds only a plain tap on a page of the app: never its own click, a button or another site", () => {
    const { tap } = setup();
    expect(tap(new FakeLink(), { isTrusted: false }), "a script's click").toBe(false);
    expect(tap(new FakeLink(), { defaultPrevented: true }), "already answered").toBe(false);
    expect(tap(new FakeLink(), { ctrlKey: true }), "a new tab").toBe(false);
    expect(tap(new FakeLink(), { button: 1 }), "the middle button").toBe(false);
    expect(tap(new FakeElement()), "a button").toBe(false);
    expect(tap(new FakeLink(["download"])), "a file").toBe(false);
    const other = new FakeLink();
    other.origin = "https://wa.me";
    expect(tap(other), "another site").toBe(false);
    const blank = new FakeLink();
    blank.target = "_blank";
    expect(tap(blank), "a new window").toBe(false);
  });
});
