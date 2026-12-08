import { describe, expect, it } from "vitest";

import { ghostText } from "./ghost-text";

describe("ghostText", () => {
  it("keeps the length and the spaces, and nothing of the words", () => {
    expect(ghostText("₹3,200 · 2 claims")).toBe("xxxxxx x x xxxxxx");
    expect(ghostText("Working day 16")).toBe("xxxxxxx xxx xx");
  });
});
