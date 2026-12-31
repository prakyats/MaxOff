import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { followKeyboard, isTextField, KEYBOARD_LIFT_GAP, keyboardLift } from "./keyboard-lift";

describe("keyboardLift", () => {
  it("leaves the layer alone with no visual viewport or the keyboard closed", () => {
    expect(keyboardLift(800, null, 680)).toBeNull();
    expect(keyboardLift(800, { height: 800, offsetTop: 0 }, 680)).toBeNull();
    // A browser bar's few px are not a keyboard.
    expect(keyboardLift(800, { height: 740, offsetTop: 0 }, 680)).toBeNull();
  });

  it("ends the layer where the keyboard begins, no taller than what is visible", () => {
    expect(keyboardLift(800, { height: 480, offsetTop: 0 }, 680)).toEqual({
      bottom: 320,
      maxHeight: 480 - KEYBOARD_LIFT_GAP,
    });
  });

  it("keeps the layer's own cap when it is the smaller one", () => {
    expect(keyboardLift(800, { height: 480, offsetTop: 0 }, 300)).toEqual({
      bottom: 320,
      maxHeight: 300,
    });
    expect(keyboardLift(800, { height: 480, offsetTop: 0 }, null)?.maxHeight).toBe(
      480 - KEYBOARD_LIFT_GAP,
    );
  });

  it("allows for a visual viewport iOS scrolled up to keep the field in view", () => {
    expect(keyboardLift(800, { height: 480, offsetTop: 100 }, 680)).toEqual({
      bottom: 220,
      maxHeight: 480 - KEYBOARD_LIFT_GAP,
    });
  });

  it("never lifts a pinch-zoomed page: its visual viewport is small with no keyboard", () => {
    expect(keyboardLift(800, { height: 400, offsetTop: 0, scale: 2 }, 680)).toBeNull();
  });
});

describe("isTextField", () => {
  const element = (tagName: string, extra: Record<string, unknown> = {}) =>
    ({ tagName, ...extra }) as unknown as Element;

  it("is a typed input, a textarea or an editable element", () => {
    expect(isTextField(element("INPUT", { type: "text" }))).toBe(true);
    expect(isTextField(element("INPUT", { type: "date" }))).toBe(true);
    expect(isTextField(element("TEXTAREA"))).toBe(true);
    expect(isTextField(element("DIV", { isContentEditable: true }))).toBe(true);
  });

  it("is never a button, a checkbox or nothing", () => {
    expect(isTextField(element("INPUT", { type: "checkbox" }))).toBe(false);
    expect(isTextField(element("BUTTON"))).toBe(false);
    expect(isTextField(null)).toBe(false);
  });
});

/** Just enough of a `CSSStyleDeclaration` for the lift. */
class FakeStyle {
  bottom = "";
  maxHeight = "";
  scrollPaddingBottom = "";
}

function fakeLayer() {
  const listeners = new Map<string, (event: unknown) => void>();
  const attributes = new Map<string, string>();
  const field = {
    tagName: "INPUT",
    type: "text",
    scrollIntoView: vi.fn(),
    style: { scrollMarginBottom: "" },
    /** Where it stands on the screen before anything is scrolled. */
    top: 546,
    height: 44,
    getBoundingClientRect: () => ({
      top: field.top - layer.scrollTop,
      bottom: field.top - layer.scrollTop + field.height,
      height: field.height,
    }),
    inFoot: false,
    keyboardFocus: true,
    matches: () => field.keyboardFocus,
  };
  const layer = {
    foot: null as unknown,
    scrollTop: 0,
    getBoundingClientRect: () => ({ top: 100, bottom: 700, height: 600 }),
    querySelector: () => layer.foot,
    style: new FakeStyle(),
    addEventListener: (
      type: string,
      listener: (event: unknown) => void,
      { signal }: { signal: AbortSignal },
    ) => {
      listeners.set(type, listener);
      signal.addEventListener("abort", () => listeners.delete(type));
    },
    contains: (node: unknown) => node === field,
    setAttribute: (name: string, value: string) => attributes.set(name, value),
    removeAttribute: (name: string) => attributes.delete(name),
  };
  return { layer, field, listeners, attributes };
}

describe("followKeyboard", () => {
  let viewport: EventTarget & { height: number; offsetTop: number; scale: number };
  let desktop = false;
  let active: unknown = null;

  beforeEach(() => {
    viewport = Object.assign(new EventTarget(), { height: 800, offsetTop: 0, scale: 1 });
    desktop = false;
    active = null;
    const windowEvents = new EventTarget();
    vi.stubGlobal("window", { visualViewport: viewport });
    vi.stubGlobal("innerHeight", 800);
    vi.stubGlobal("matchMedia", () => ({ matches: desktop }));
    vi.stubGlobal("addEventListener", windowEvents.addEventListener.bind(windowEvents));
    vi.stubGlobal("document", {
      get activeElement() {
        return active;
      },
    });
    // The layer's own `max-h-[85dvh]`.
    vi.stubGlobal("getComputedStyle", () => ({ maxHeight: "680px" }));
    vi.stubGlobal("requestAnimationFrame", (callback: () => void) => {
      callback();
      return 1;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const typeAway = (height: number) => {
    viewport.height = height;
    viewport.dispatchEvent(new Event("resize"));
  };

  it("lifts the layer while the keyboard is open and puts it back when it closes", () => {
    const { layer, attributes } = fakeLayer();
    const stop = followKeyboard(layer as unknown as HTMLElement, { phoneOnly: false });
    expect(layer.style.bottom).toBe("");
    typeAway(480);
    expect(layer.style.bottom).toBe("320px");
    expect(layer.style.maxHeight).toBe(`${480 - KEYBOARD_LIFT_GAP}px`);
    expect(attributes.get("data-keyboard")).toBe("open");
    typeAway(800);
    expect(layer.style.bottom).toBe("");
    expect(layer.style.maxHeight).toBe("");
    expect(attributes.has("data-keyboard")).toBe(false);
    stop();
  });

  it("scrolls the focused field into the layer's visible part", () => {
    const { layer, field, listeners } = fakeLayer();
    const stop = followKeyboard(layer as unknown as HTMLElement, { phoneOnly: false });
    active = field;
    typeAway(480);
    expect(field.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
    // Moving to another field with the keyboard up reveals it too.
    field.scrollIntoView.mockClear();
    listeners.get("focusin")?.({ target: field });
    expect(field.scrollIntoView).toHaveBeenCalledTimes(1);
    stop();
  });

  it.each([
    ["sticky", "142px"],
    ["static", ""],
  ])(
    "keeps the room of the layer's own buttons only where they are pinned (%s)",
    (position, room) => {
      const { layer, field, listeners } = fakeLayer();
      layer.foot = { offsetHeight: 130, contains: () => field.inFoot };
      vi.stubGlobal("getComputedStyle", () => ({ maxHeight: "680px", position }));
      const stop = followKeyboard(layer as unknown as HTMLElement, { phoneOnly: true });
      expect(layer.style.scrollPaddingBottom, "nothing has the cursor").toBe("");
      // No keyboard on the screen: only while a field above the buttons has the cursor.
      listeners.get("focusin")?.({ target: field });
      expect(layer.style.scrollPaddingBottom).toBe(room);
      expect(layer.scrollTop, "from 20 px behind them to 12 above").toBe(room ? 32 : 0);
      active = field;
      listeners.get("focusout")?.({ target: field });
      expect(layer.style.scrollPaddingBottom, "another window in front").toBe(room);
      listeners.get("focusin")?.({ target: field });
      expect(layer.scrollTop, "and back").toBe(room ? 32 : 0);
      active = null;
      listeners.get("focusout")?.({ target: field });
      expect(layer.style.scrollPaddingBottom).toBe("");
      // One of the buttons themselves, and a tap on something that isn't typed in.
      field.inFoot = true;
      listeners.get("focusin")?.({ target: field });
      expect(layer.style.scrollPaddingBottom, "the buttons lie in it").toBe("");
      field.inFoot = false;
      field.keyboardFocus = false;
      listeners.get("focusin")?.({ target: field });
      expect(layer.style.scrollPaddingBottom).toBe("");
      // The keyboard: as long as it is up.
      active = field;
      typeAway(480);
      expect(layer.style.scrollPaddingBottom).toBe(room);
      typeAway(800);
      expect(layer.style.scrollPaddingBottom).toBe("");
      stop();
    },
  );

  it.each([
    ["with what stands under it", { under: "53px" }, 85],
    ["never past its own top", { top: 180, under: "600px" }, 80],
    ["not one in sight", { top: 300 }, 0],
    ["not one half above the window", { top: 80 }, 0],
    ["not one too tall to stand whole", { top: 200, height: 460 }, 0],
  ])(
    "brings a field out from behind the pinned buttons: %s",
    (_, { under = "", ...at }: { under?: string; top?: number; height?: number }, by) => {
      const { layer, field, listeners } = fakeLayer();
      Object.assign(field, at);
      field.style.scrollMarginBottom = under;
      layer.foot = { offsetHeight: 130, contains: () => field.inFoot };
      vi.stubGlobal("getComputedStyle", () => ({ maxHeight: "680px", position: "sticky" }));
      const stop = followKeyboard(layer as unknown as HTMLElement, { phoneOnly: false });
      listeners.get("focusin")?.({ target: field });
      expect(layer.scrollTop).toBe(by);
      stop();
    },
  );

  it("leaves a dialog alone from md up, where it is centred, not a bottom sheet", () => {
    desktop = true;
    const { layer } = fakeLayer();
    const stop = followKeyboard(layer as unknown as HTMLElement, { phoneOnly: true });
    typeAway(480);
    expect(layer.style.bottom).toBe("");
    stop();
  });

  it("stops listening and drops the lift on unmount", () => {
    const { layer, listeners } = fakeLayer();
    const stop = followKeyboard(layer as unknown as HTMLElement, { phoneOnly: false });
    typeAway(480);
    stop();
    expect(layer.style.bottom).toBe("");
    expect(listeners.has("focusin")).toBe(false);
    typeAway(400);
    expect(layer.style.bottom).toBe("");
  });
});
