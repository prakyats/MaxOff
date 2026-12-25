import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  forgetWaits,
  isAt,
  LATE_SCREEN_AFTER_MS,
  LATE_SCREEN_AFTER_TRIES,
  waitFor,
} from "./late-screen";

/** Whether it is over yet, once everything that is due has run. */
async function over(wait: Promise<void>): Promise<boolean> {
  let done = false;
  void wait.then(() => {
    done = true;
  });
  await vi.advanceTimersByTimeAsync(0);
  return done;
}

describe("the wait before an empty screen", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    forgetWaits();
    vi.useRealTimers();
  });

  it("is the same one each time it is asked for, and another for another screen", () => {
    expect(waitFor("/tasks/1")).toBe(waitFor("/tasks/1"));
    expect(waitFor("/tasks/2")).not.toBe(waitFor("/tasks/1"));
  });

  it("ends when its time is up", async () => {
    const wait = waitFor("/tasks/1");
    await vi.advanceTimersByTimeAsync(LATE_SCREEN_AFTER_MS - 1);
    expect(await over(wait)).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await over(wait)).toBe(true);
  });

  it("ends at once when React starts over and over: long before the hundred it gives up at", async () => {
    let wait = waitFor("/people/1");
    for (let n = 1; n < LATE_SCREEN_AFTER_TRIES; n += 1) wait = waitFor("/people/1");
    expect(await over(wait)).toBe(false);
    expect(await over(waitFor("/people/1"))).toBe(true);
    expect(LATE_SCREEN_AFTER_TRIES).toBeLessThan(50);
  });

  it("starts anew once another screen has come, never while its own stands", async () => {
    const first = waitFor("/tasks/1");
    await vi.advanceTimersByTimeAsync(LATE_SCREEN_AFTER_MS);
    expect(await over(first)).toBe(true);
    forgetWaits("/tasks/1");
    expect(await over(waitFor("/tasks/1"))).toBe(true);
    forgetWaits("/tasks/2");
    expect(await over(waitFor("/tasks/1"))).toBe(false);
  });

  it("is none on a Back: the address says the screen already, by its path or its tabs' one key", () => {
    expect(isAt("/today", "/today")).toBe(true);
    expect(isAt("/people/1", "/people/1/leave")).toBe(true);
    expect(isAt("/people/1/leave", "/people/1/leave")).toBe(true);
    expect(isAt("/tasks", "/today")).toBe(false);
    expect(isAt("/people/1/leave", "/people/1")).toBe(false);
  });
});
