import { afterEach, describe, expect, it, vi } from "vitest";

import { LANDS_WITHIN_MS, markStepsBack, stepBackLanded } from "../e2e/step-back";

/**
 * The browser tests' `goto` and `reload` wait while a step back of the app's is under way
 * (`e2e/step-back.ts`): from `history.back()` to its `popstate`, and never without one.
 */
describe("a step back of the app's, under way", () => {
  afterEach(() => vi.unstubAllGlobals());

  function page() {
    const heard = new Map<string, () => void>();
    const steps: (number | undefined)[] = [];
    const window = {
      addEventListener: (type: string, run: () => void, capture: boolean) => {
        expect(capture, "before the app's own listener").toBe(true);
        heard.set(type, run);
      },
    };
    const history = {
      back: () => void steps.push(-1),
      go: (delta?: number) => void steps.push(delta),
    };
    vi.stubGlobal("window", window);
    vi.stubGlobal("history", history);
    markStepsBack();
    const asked = { times: 0 };
    return {
      history,
      steps,
      asked,
      fire: (type: "popstate" | "pagehide") => heard.get(type)!(),
      // As Playwright's page: `evaluate` runs the function against the page's window.
      page: {
        evaluate: async (read: () => boolean) => {
          asked.times += 1;
          return read();
        },
      } as unknown as Parameters<typeof stepBackLanded>[0],
    };
  }

  it("asks once and goes on when no step is under way", async () => {
    const { page: fake, asked } = page();
    await stepBackLanded(fake);
    expect(asked.times).toBe(1);
  });

  it.each(["popstate", "pagehide"] as const)("waits from history.back() to %s", async (type) => {
    const { page: fake, history, steps, fire } = page();
    history.back();
    expect(steps, "the browser still gets the step").toEqual([-1]);
    let landed = false;
    const waiting = stepBackLanded(fake).then(() => (landed = true));
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(landed).toBe(false);
    fire(type);
    await waiting;
    expect(landed).toBe(true);
  });

  it("waits for the next step too, taken as the last one lands", async () => {
    const { page: fake, history, fire } = page();
    history.back();
    fire("popstate");
    history.back();
    let landed = false;
    const waiting = stepBackLanded(fake).then(() => (landed = true));
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(landed).toBe(false);
    fire("popstate");
    await waiting;
  });

  it("history.go() is a step, except go(0), a reload", async () => {
    const { page: fake, history, steps, asked, fire } = page();
    history.go(0);
    await stepBackLanded(fake);
    expect(asked.times).toBe(1);
    history.go(-2);
    expect(steps).toEqual([0, -2]);
    let landed = false;
    const waiting = stepBackLanded(fake).then(() => (landed = true));
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(landed, "a step of two counts too: the header's back").toBe(false);
    fire("popstate");
    await waiting;
  });

  it("gives a step that never lands up, and says so", async () => {
    vi.useFakeTimers();
    try {
      const { page: fake, history } = page();
      history.back();
      const waiting = stepBackLanded(fake);
      await vi.advanceTimersByTimeAsync(LANDS_WITHIN_MS - 100);
      let settled = false;
      void waiting.then(() => (settled = true));
      await vi.advanceTimersByTimeAsync(0);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(200);
      expect(await waiting).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("goes on when the page is already on its way to another document", async () => {
    const gone = { evaluate: () => Promise.reject(new Error("context destroyed")) };
    await stepBackLanded(gone as unknown as Parameters<typeof stepBackLanded>[0]);
  });
});
