// @vitest-environment node
import { describe, expect, it } from "vitest";

import { comingIn } from "./blend";

/** A part of a page, as `comingIn` looks at one: its tag, slot, class, words and parts. */
function part(slot: string, words: string, ...children: Element[]): Element {
  const bar = slot === "skeleton";
  const element = {
    tagName: "DIV",
    className: "",
    children,
    textContent: words + children.map((child) => child.textContent).join(""),
    getAttribute: (name: string) => (name === "data-slot" ? slot : null),
    matches: () => bar,
    querySelector: (): Element | null =>
      children.find((child) => child.matches("bar") || child.querySelector("bar") !== null) ?? null,
  };
  return element as unknown as Element;
}
const bar = () => part("skeleton", "");
const slots = (parts: Element[]) => parts.map((one) => one.getAttribute("data-slot"));

describe("what of a new page comes in, and what stands still", () => {
  it("what says the same in both stands still; what was a bar comes in", () => {
    const back = () => part("back", "Tasks");
    const outline = part("page", "", back(), part("title", "", bar()));
    const page = part("page", "", back(), part("title", "", part("words", "Launch film")));
    expect(slots(comingIn(page, outline))).toEqual(["title"]);
  });
  it("a frame that is in both stands still, only its words come in", () => {
    const outline = part("card", "", part("head", "", bar()), part("write", "", bar()));
    const page = part("card", "", part("head", "Details"), part("write", "Message"));
    expect(slots(comingIn(page, outline))).toEqual(["head", "write"]);
  });
  it("a part no outline stood for comes in as one", () => {
    const outline = part("page", "", part("title", "", bar()));
    const page = part("page", "", part("note", "Handed in", part("by", "a name")));
    expect(slots(comingIn(page, outline))).toEqual(["page"]);
    expect(slots(comingIn(page, null))).toEqual(["page"]);
  });
  it("an unchanged page moves nothing at all", () => {
    const page = () => part("page", "", part("list", "one"), part("list", "two"));
    expect(comingIn(page(), page())).toEqual([]);
  });
});
