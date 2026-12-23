import type { MouseEvent, PointerEvent } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { menuStandInPress } from "./menu-stand-in";

const click = {} as MouseEvent<HTMLElement>;
const off = { now: false };
const button = {
  contains: (node: unknown) => node === "the button",
  matches: (selector: string) => selector === ":disabled" && off.now,
};

/** A screen of that layout, with a finger over `under` when it lifts. */
function screen(desktop: boolean, under: "the button" | "elsewhere" = "the button") {
  vi.stubGlobal("window", {
    matchMedia: () => ({ matches: desktop }),
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms),
    clearTimeout: (timer: number) => clearTimeout(timer),
  });
  vi.stubGlobal("document", { elementFromPoint: () => under });
}
beforeEach(() => {
  off.now = false;
  vi.useFakeTimers();
  screen(true);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function press(over: { button?: number; ctrlKey?: boolean; pointerType?: string } = {}) {
  let prevented = false;
  const event = {
    button: over.button ?? 0,
    ctrlKey: over.ctrlKey ?? false,
    pointerType: over.pointerType ?? "mouse",
    currentTarget: button,
    preventDefault: () => {
      prevented = true;
    },
  } as unknown as PointerEvent<HTMLElement>;
  return { event, prevented: () => prevented };
}

describe("a lazily loaded menu's stand-in takes a press as Radix's trigger does", () => {
  it("opens on the primary button's pointerdown and prevents its default", () => {
    let opened = 0;
    const handlers = menuStandInPress(() => (opened += 1));
    const down = press();
    handlers.onPointerDown(down.event);
    expect(opened).toBe(1);
    expect(down.prevented()).toBe(true);
  });

  it("ignores another button and Ctrl-press (macOS right click), leaving their default", () => {
    let opened = 0;
    const handlers = menuStandInPress(() => (opened += 1));
    for (const over of [{ button: 2 }, { button: 1 }, { ctrlKey: true }]) {
      const down = press(over);
      handlers.onPointerDown(down.event);
      expect(down.prevented()).toBe(false);
    }
    expect(opened).toBe(0);
  });

  it("opens on a click, for the keyboard", () => {
    let opened = 0;
    menuStandInPress(() => (opened += 1)).onClick(click);
    expect(opened).toBe(1);
  });

  it("on a phone a finger opens it as it lifts: once, by the click", () => {
    screen(false);
    let opened = 0;
    const handlers = menuStandInPress(() => (opened += 1));
    const touch = press({ pointerType: "touch" });
    handlers.onPointerDown(touch.event);
    handlers.onPointerUp(touch.event);
    expect(opened).toBe(0);
    handlers.onClick(click);
    vi.runAllTimers();
    expect(opened).toBe(1);
  });

  it("opens after a long press that gives no click, never for a finger that slid off", () => {
    screen(false);
    let opened = 0;
    const handlers = menuStandInPress(() => (opened += 1));
    handlers.onPointerUp(press({ pointerType: "touch" }).event);
    vi.runAllTimers();
    expect(opened).toBe(1);
    screen(false, "elsewhere");
    handlers.onPointerUp(press({ pointerType: "touch" }).event);
    vi.runAllTimers();
    expect(opened).toBe(1);
  });

  it("greyed out it opens nothing, on a laptop or a phone, nor when it goes grey after the lift", () => {
    let opened = 0;
    const handlers = menuStandInPress(() => (opened += 1));
    off.now = true;
    for (const desktop of [true, false]) {
      screen(desktop);
      const touch = press({ pointerType: "touch" });
      handlers.onPointerDown(touch.event);
      handlers.onPointerUp(touch.event);
      vi.runAllTimers();
    }
    expect(opened).toBe(0);
    off.now = false;
    handlers.onPointerUp(press({ pointerType: "touch" }).event);
    off.now = true;
    vi.runAllTimers();
    expect(opened).toBe(0);
  });
});
