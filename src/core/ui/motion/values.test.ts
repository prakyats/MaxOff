import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { MOTION, MOTION_EASE } from "./values";

/** One set of durations and one curve: the script's and the stylesheet's are the same (DESIGN §7). */
describe("the motion values", () => {
  const css = readFileSync("src/app/(main)/globals.css", "utf8");
  it.each(Object.entries(MOTION))("--motion-%s is %d ms in globals.css", (name, ms) => {
    expect(css).toContain(`--motion-${name}: ${ms}ms;`);
  });
  it("the curve is the token's", () => {
    expect(css).toContain(`--motion-soft: ${MOTION_EASE};`);
  });
  it("what leaves is faster than what comes in", () => {
    expect(MOTION.out).toBeLessThan(MOTION.base);
    expect(MOTION.base).toBeLessThan(MOTION.slow);
  });
  it("moves by transform and opacity only", () => {
    const motion = readFileSync("src/app/(main)/motion.css", "utf8");
    const frames = [...motion.matchAll(/@keyframes[^{]+\{([\s\S]*?)\n\}/g)].map(([, body]) => body);
    expect(frames.length).toBeGreaterThan(0);
    for (const body of frames) {
      const properties = [...(body ?? "").matchAll(/^\s+([a-z-]+):/gm)].map(([, name]) => name);
      for (const name of properties) expect(["opacity", "translate", "transform"]).toContain(name);
    }
  });
});
