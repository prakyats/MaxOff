import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createHold } from "../components/hold";

/** Files Google takes no more of for now wait together and start again by themselves (WORKFLOWS §5C). */
const MINUTE = 60_000;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function hold() {
  const released: string[][] = [];
  const reasons: (string | null)[] = [];
  const it = createHold<string>({
    release: (items) => released.push([...items]),
    onChange: () => reasons.push(it.reason()),
  });
  return { it, released, reasons };
}

describe("a hand-in Google refuses for now", () => {
  it("waits 15 minutes on the daily limit, all its files together, then starts them again", () => {
    const { it: held, released, reasons } = hold();
    held.add("a", "a.mov", "daily_limit");
    held.add("b", "b.mov", "daily_limit");
    expect(held.reason()).toBe("daily_limit");
    vi.advanceTimersByTime(15 * MINUTE - 1);
    expect(released).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(released).toEqual([["a.mov", "b.mov"]]);
    expect(held.reason()).toBeNull();
    expect(held.has("a")).toBe(false);
    expect(reasons).toEqual(["daily_limit", null]);
  });

  it("then an hour at a time while Google keeps refusing; files refused together are one refusal", () => {
    const { it: held, released } = hold();
    held.add("a", "a", "daily_limit");
    vi.advanceTimersByTime(15 * MINUTE);
    for (const round of [1, 2]) {
      // Six files start at once after the wait, and Google refuses them all.
      for (const key of ["a", "b", "c", "d", "e", "f"]) held.add(key, key, "daily_limit");
      vi.advanceTimersByTime(59 * MINUTE);
      expect(released).toHaveLength(round);
      vi.advanceTimersByTime(MINUTE);
      expect(released).toHaveLength(round + 1);
      expect(released.at(-1)).toHaveLength(6);
    }
  });

  it("starts the files the server already has first, each group in its own order", () => {
    const released: string[][] = [];
    const held = createHold<string>({
      release: (items) => released.push([...items]),
      onChange: () => undefined,
      known: (key) => ["1", "2", "3"].includes(key),
    });
    // The first answer began the hold; 4 and 5 joined it before 2 and 3 had theirs.
    for (const key of ["1", "4", "5", "2", "3"]) held.add(key, key, "daily_limit");
    vi.advanceTimersByTime(15 * MINUTE);
    expect(released).toEqual([["1", "2", "3", "4", "5"]]);
  });

  it("six on their way already: five seconds, then a little further apart (v5.5)", () => {
    const { it: held, released } = hold();
    for (const [round, wait] of [5, 10, 20, 30, 30].entries()) {
      held.add("g", "g.jpg", "six_at_once");
      vi.advanceTimersByTime(wait * 1000 - 1);
      expect(released).toHaveLength(round);
      vi.advanceTimersByTime(1);
      expect(released).toHaveLength(round + 1);
    }
  });

  it("starts from the short wait again once Google has taken a file", () => {
    const { it: held, released } = hold();
    held.add("a", "a", "daily_limit");
    vi.advanceTimersByTime(15 * MINUTE);
    held.accepted();
    held.add("b", "b", "daily_limit");
    vi.advanceTimersByTime(15 * MINUTE);
    expect(released).toEqual([["a"], ["b"]]);
  });

  it("asks a busy Google again soon, then less often, at most every 5 minutes", () => {
    const { it: held, released } = hold();
    const waits = [30, 60, 120, 300, 300];
    waits.forEach((seconds, index) => {
      held.add("a", "a", "busy");
      vi.advanceTimersByTime(seconds * 1000 - 1);
      expect(released).toHaveLength(index);
      vi.advanceTimersByTime(1);
      expect(released).toHaveLength(index + 1);
    });
  });

  it("never starts a file left out while it waited", () => {
    const { it: held, released, reasons } = hold();
    held.add("a", "a", "daily_limit");
    held.add("b", "b", "daily_limit");
    expect(held.remove("a")).toBe(true);
    expect(held.remove("a")).toBe(false);
    vi.advanceTimersByTime(15 * MINUTE);
    expect(released).toEqual([["b"]]);
    // With every file left out the hold still ends, quietly.
    held.accepted();
    held.add("c", "c", "daily_limit");
    held.remove("c");
    vi.advanceTimersByTime(15 * MINUTE);
    expect(released).toHaveLength(1);
    expect(reasons.at(-1)).toBeNull();
  });

  it("goes by the clock, not the timer: a laptop that slept early on still waits its time", () => {
    let clock = 0;
    const released: unknown[] = [];
    const held = createHold<string>({
      release: (items) => released.push(items),
      onChange: () => undefined,
      now: () => clock,
    });
    held.add("a", "a", "daily_limit");
    // The timer fires while the clock says only 5 minutes passed: it waits the rest.
    clock = 5 * MINUTE;
    vi.advanceTimersByTime(15 * MINUTE);
    expect(released).toEqual([]);
    clock = 15 * MINUTE;
    vi.advanceTimersByTime(10 * MINUTE);
    expect(released).toEqual([["a"]]);
  });
});
