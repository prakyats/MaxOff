import { describe, expect, it } from "vitest";

import { canBeSaved } from "./savable-text";

describe("canBeSaved (v7.5)", () => {
  it("takes every whole character", () => {
    for (const text of [
      "",
      "Reel 3.mov",
      "प्रचार वीडियो.mp4",
      "🎬 clip 👩‍👩‍👧.mov",
      "a\tb\nc",
      "\ufffd",
    ]) {
      expect(canBeSaved(text), JSON.stringify(text)).toBe(true);
    }
  });

  it("refuses a zero character, and half of one wherever it sits", () => {
    const [high, low] = "🎬".split("");
    for (const text of ["a\u0000b", `clip${high}`, `${low}clip`, `a${high}b`, `${low}${high}`]) {
      expect(canBeSaved(text), JSON.stringify(text)).toBe(false);
    }
  });
});
