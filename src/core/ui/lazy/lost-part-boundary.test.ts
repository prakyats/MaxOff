import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LostPartBoundary } from "./lost-part-boundary";

/** What the boundary draws once `error` was thrown inside it. */
function drawnAfter(error: unknown, instead?: string) {
  const boundary = new LostPartBoundary({ children: "the part", instead });
  boundary.state = LostPartBoundary.getDerivedStateFromError(error);
  return boundary.render();
}

describe("LostPartBoundary", () => {
  it("draws the part while nothing went wrong", () => {
    expect(new LostPartBoundary({ children: "the part" }).render()).toBe("the part");
  });

  it("leaves the part out when its file did not load", () => {
    const lost = new Error("Failed to load chunk /_next/static/chunks/ab.js from module 12");
    lost.name = "ChunkLoadError";
    expect(renderToStaticMarkup(drawnAfter(lost))).toBe("");
    expect(renderToStaticMarkup(drawnAfter(lost, "it didn't load"))).toBe("it didn&#x27;t load");
  });

  it("passes any other error on, a falsy one too", () => {
    expect(() => drawnAfter(new TypeError("a bug in the part"))).toThrow("a bug in the part");
    let passedOn: unknown = "nothing";
    try {
      drawnAfter(undefined);
    } catch (error) {
      passedOn = error;
    }
    expect(passedOn).toBeUndefined();
  });
});
