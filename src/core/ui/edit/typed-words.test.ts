import { afterEach, describe, expect, it, vi } from "vitest";

import { anyWordsHere, noteUnsent, openFormHoldsWords, watchTyping } from "./typed-words";

/** As much of a field as is asked of it: what it says, where it stands, and whether it is still there. */
class Field {
  value: string;
  isConnected = true;
  constructor(
    value: string,
    private readonly inside: readonly string[],
    private readonly text = true,
  ) {
    this.value = value;
  }
  matches = () => this.text;
  closest = (selector: string) => (this.inside.includes(selector) ? {} : null);
}
const LAYER = '[role="dialog"]';
const CHAT = "[data-keeps-fresh]";

let stop = () => {};
function focus(...fields: Field[]) {
  const events = new EventTarget();
  vi.stubGlobal("HTMLElement", Field);
  vi.stubGlobal("document", events);
  stop = watchTyping();
  for (const target of fields) {
    const event = new Event("focusin");
    Object.defineProperty(event, "target", { value: target });
    events.dispatchEvent(event);
  }
}
afterEach(() => {
  stop();
  stop = () => {};
  vi.unstubAllGlobals();
});

describe("an open form's typed words", () => {
  it("are held from the first letter until they are gone, or the form is", () => {
    const title = new Field("", [LAYER]);
    focus(title);
    expect(openFormHoldsWords()).toBe(false);
    title.value = "Reel";
    expect(openFormHoldsWords()).toBe(true);
    title.value = "";
    expect(openFormHoldsWords()).toBe(false);
    title.value = "Reel";
    title.isConnected = false;
    expect(openFormHoldsWords()).toBe(false);
  });

  it("a field that came filled in holds only what was changed", () => {
    const name = new Field("Tara", [LAYER]);
    focus(name);
    expect(openFormHoldsWords()).toBe(false);
    name.value = "Tara S";
    expect(openFormHoldsWords()).toBe(true);
    name.isConnected = false;
  });

  it("a search on the page, a chat's field and a tick box are no form", () => {
    const fields = [
      new Field("", []),
      new Field("", [LAYER, CHAT]),
      new Field("on", [LAYER], false),
    ];
    focus(...fields);
    for (const field of fields) field.value = "something";
    expect(openFormHoldsWords()).toBe(false);
    // Words all the same: loading the page anew would lose them.
    expect(anyWordsHere()).toBe(true);
    for (const field of fields) field.isConnected = false;
    expect(anyWordsHere()).toBe(false);
  });

  it("a message that has not arrived is words too, until it has", () => {
    noteUnsent("chat", true);
    expect([anyWordsHere(), openFormHoldsWords()]).toEqual([true, false]);
    noteUnsent("chat", false);
    expect(anyWordsHere()).toBe(false);
  });
});
