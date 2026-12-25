import { describe, expect, it } from "vitest";

import {
  type Hold,
  HOLD_MAX_MS,
  HOLD_MIN_MS,
  HOLD_SETTLE_MS,
  holdStep,
  reachable,
} from "./hold-scroll";

describe("reachable", () => {
  it("never asks for more than the page can scroll", () => {
    expect(reachable(900, 1500, 800)).toBe(700);
    expect(reachable(400, 1500, 800)).toBe(400);
    expect(reachable(400, 600, 800)).toBe(0);
  });
});

describe("holdStep (a screen put back where it was left, §14.2 g)", () => {
  const start: Hold = { y: 1636, startedAt: 0, wholeAt: null };
  const outline = { now: 50, scrollY: 0, scrollHeight: 900, viewportHeight: 812, outlined: true };
  const list = {
    now: 3_000,
    scrollY: 88,
    scrollHeight: 4_000,
    viewportHeight: 812,
    outlined: false,
  };

  it("goes as far as a loading outline allows, and waits for the list however long it takes", () => {
    expect(holdStep(start, outline)).toEqual({ scrollTo: 88, wholeAt: null, done: false });
    const later = { ...outline, scrollY: 88, now: HOLD_MAX_MS - 1 };
    expect(holdStep(start, later)).toEqual({ scrollTo: null, wholeAt: null, done: false });
  });

  it("goes to the place as the list comes in, and holds it until it has settled", () => {
    expect(holdStep(start, list)).toEqual({ scrollTo: 1636, wholeAt: 3_000, done: false });
    const whole = { ...start, wholeAt: 3_000 };
    // Something scrolled it to the top again (the stream, a commit of Next's).
    expect(holdStep(whole, { ...list, scrollY: 0, now: 3_200 }).scrollTo).toBe(1636);
    const settled = { ...list, scrollY: 1636, now: 3_000 + HOLD_SETTLE_MS };
    expect(holdStep(whole, settled)).toEqual({ scrollTo: null, wholeAt: 3_000, done: true });
  });

  it("holds a screen that was whole at once for the shortest time all the same", () => {
    const whole = { ...start, wholeAt: 0 };
    expect(holdStep(whole, { ...list, now: HOLD_MIN_MS - 1 }).done).toBe(false);
    expect(holdStep(whole, { ...list, now: HOLD_MIN_MS }).done).toBe(true);
  });

  it("settles again after another part of the screen turns into an outline", () => {
    const whole = { ...start, wholeAt: 1_000 };
    expect(holdStep(whole, { ...list, outlined: true })).toMatchObject({
      wholeAt: null,
      done: false,
    });
  });

  it("stays at the end of a list that has become shorter, and lets go once it is whole", () => {
    const shorter = { ...list, scrollHeight: 1_600 };
    expect(holdStep(start, shorter)).toEqual({ scrollTo: 788, wholeAt: 3_000, done: false });
    const settled = { ...shorter, scrollY: 788, now: 3_000 + HOLD_SETTLE_MS };
    expect(holdStep({ ...start, wholeAt: 3_000 }, settled).done).toBe(true);
  });

  it("gives up on a screen that never comes", () => {
    expect(holdStep(start, { ...outline, now: HOLD_MAX_MS }).done).toBe(true);
  });
});
