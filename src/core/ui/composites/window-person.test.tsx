import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { WindowPerson } from "./window-person";

vi.mock("next/navigation", () => ({ useRouter: () => ({ prefetch: () => {}, push: () => {} }) }));

const drawn = (name: string, held = false) =>
  renderToStaticMarkup(<WindowPerson memberId="m1" name={name} held={held} />);
/** What a screen reader hears: the words, without anything hidden from it. */
const heard = (html: string) => html.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, "");

describe("WindowPerson: a name at a window's head opens the person", () => {
  it("links to their page and says the name alone; the arrow is hidden from a screen reader", () => {
    const html = drawn("Asha Rao");
    expect(html).toContain('href="/people/m1"');
    expect(heard(html)).toBe("Asha Rao");
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
  });

  it("keeps the arrow on the last word's line, whatever the name", () => {
    expect(drawn("Asha Rao")).toMatch(/>Asha <span class="whitespace-nowrap">Rao<svg/);
    expect(drawn("Asha")).toMatch(/><span class="whitespace-nowrap">Asha<svg/);
  });

  it("says it can't be used while the window is held", () => {
    expect(drawn("Asha Rao")).not.toContain("aria-disabled");
    expect(drawn("Asha Rao", true)).toContain('aria-disabled="true"');
  });
});
