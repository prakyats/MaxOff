import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("backByTap", () => {
  const go = vi.fn();
  let now = 1_000;
  beforeEach(() => {
    vi.resetModules();
    go.mockClear();
    now = 1_000;
    vi.stubGlobal("window", { history: { go } });
    vi.spyOn(performance, "now").mockImplementation(() => now);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("goes back, and that step back is the tap's for whoever asks, once", async () => {
    const { backByTap, wasBackByTap } = await import("./held-back");
    backByTap(2);
    expect(go).toHaveBeenCalledWith(-2);
    expect([wasBackByTap(1_030), wasBackByTap(1_030)]).toEqual([true, true]);
    expect(wasBackByTap(1_200), "the next one is the person's own").toBe(false);
  });

  it("knows nothing of a Back nobody tapped for, nor of one that never landed", async () => {
    const { backByTap, wasBackByTap } = await import("./held-back");
    expect(wasBackByTap(500)).toBe(false);
    backByTap(1);
    expect(wasBackByTap(7_000)).toBe(false);
  });
});
