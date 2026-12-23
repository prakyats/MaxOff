import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { INTENT_REST_MS, RowIntent } from "./row-intent";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const intent = () => {
  const asked: string[] = [];
  return { asked, rows: new RowIntent((id) => asked.push(id)) };
};

describe("a row is about to be opened", () => {
  it("asks nothing while the mouse is drawn down twenty rows", () => {
    const { asked, rows } = intent();
    for (let n = 0; n < 20; n += 1) {
      rows.enter(`r${n}`);
      vi.advanceTimersByTime(30);
      rows.leave();
    }
    vi.advanceTimersByTime(1000);
    expect(asked).toEqual([]);
  });

  it("asks once the mouse has rested on the row, for that row alone", () => {
    const { asked, rows } = intent();
    rows.enter("r1");
    vi.advanceTimersByTime(INTENT_REST_MS - 1);
    expect(asked).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(asked).toEqual(["r1"]);
    rows.leave();
    vi.advanceTimersByTime(1000);
    expect(asked).toEqual(["r1"]);
  });

  it("counts from the row the mouse is on now, though the one before never said goodbye", () => {
    const { asked, rows } = intent();
    rows.enter("r1");
    vi.advanceTimersByTime(INTENT_REST_MS - 10);
    rows.enter("r2");
    vi.advanceTimersByTime(INTENT_REST_MS);
    expect(asked).toEqual(["r2"]);
  });

  it("asks at once on a press or on focus, and not again when the rest is over", () => {
    const { asked, rows } = intent();
    rows.enter("r1");
    rows.now("r1");
    expect(asked).toEqual(["r1"]);
    vi.advanceTimersByTime(1000);
    expect(asked).toEqual(["r1"]);
  });
});
