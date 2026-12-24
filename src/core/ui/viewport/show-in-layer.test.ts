import { describe, expect, it } from "vitest";

import { scrollToShow } from "./show-in-layer";

describe("scrollToShow", () => {
  const view = { top: 100, bottom: 600 };

  it("leaves a line that shows where it is", () => {
    expect(scrollToShow({ top: 100, bottom: 140 }, view)).toBe(0);
    expect(scrollToShow({ top: 560, bottom: 600 }, view)).toBe(0);
  });

  it("scrolls down to a line under the pinned buttons, and up to one above", () => {
    expect(scrollToShow({ top: 640, bottom: 700 }, view, 12)).toBe(112);
    expect(scrollToShow({ top: 20, bottom: 60 }, view, 12)).toBe(-92);
  });

  it("shows the start of a line taller than the view", () => {
    expect(scrollToShow({ top: 150, bottom: 900 }, view, 12)).toBe(38);
  });
});
