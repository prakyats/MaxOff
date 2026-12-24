import { describe, expect, it } from "vitest";

import { UNDO_MS } from "@/core/ui/delayed-sends";

import { type BatchOutcome, RoutineBatch } from "../components/routine-batch";

/** Timers advanced by hand: the six seconds pass without waiting. */
function fakeTimers() {
  let now = 0;
  let next = 1;
  const timers = new Map<number, { at: number; run: () => void }>();
  return {
    timers: {
      set: (run: () => void, ms: number) => {
        const id = next++;
        timers.set(id, { at: now + ms, run });
        return id;
      },
      clear: (id: unknown) => {
        timers.delete(id as number);
      },
    },
    advance(ms: number) {
      now += ms;
      for (const [id, timer] of [...timers]) {
        if (timer.at <= now) {
          timers.delete(id);
          timer.run();
        }
      }
    },
  };
}

function setup() {
  const clock = fakeTimers();
  const sent: string[][] = [];
  const heard: BatchOutcome[] = [];
  const batch = new RoutineBatch(
    async (ids) => {
      sent.push([...ids]);
      return { ok: true };
    },
    UNDO_MS,
    clock.timers,
  );
  batch.subscribe((outcome) => heard.push(outcome));
  return { clock, sent, heard, batch };
}

describe("the Approve-all batch (advisor review of #190, M1 and M2)", () => {
  it("says which days it holds until they are sent or taken back, never one that came later", () => {
    const { clock, batch } = setup();
    expect(batch.held()).toEqual([]);
    const onScreen = ["day-a", "day-b"];
    batch.start(onScreen);
    onScreen.push("day-c");
    expect(batch.held()).toEqual(["day-a", "day-b"]);
    batch.undo();
    expect(batch.held()).toEqual([]);
    batch.start(["day-a"]);
    clock.advance(UNDO_MS);
    expect(batch.held()).toEqual([]);
  });

  it("sends exactly the days the Owner confirmed, even when the list changes before the send", async () => {
    const { clock, sent, batch } = setup();
    const onScreen = ["day-a", "day-b"];
    expect(batch.start(onScreen)).toBe(true);
    // A refresh during the Undo brings in a day the Owner never saw.
    onScreen.push("day-c");
    clock.advance(UNDO_MS);
    await Promise.resolve();
    expect(sent).toEqual([["day-a", "day-b"]]);
  });

  it("nothing is sent before the six seconds, and Undo drops the whole batch", async () => {
    const { clock, sent, heard, batch } = setup();
    batch.start(["day-a", "day-b"]);
    clock.advance(UNDO_MS - 1);
    expect(sent).toEqual([]);
    expect(batch.undo()).toBe(true);
    clock.advance(UNDO_MS);
    await Promise.resolve();
    expect(sent).toEqual([]);
    expect(heard).toEqual([{ undone: true }]);
    expect(batch.undo()).toBe(false);
  });

  it("outlives the row: its listener leaving (unmount) neither cancels nor sends it early", async () => {
    const { clock, sent, batch } = setup();
    const heard: BatchOutcome[] = [];
    const unsubscribe = batch.subscribe((outcome) => heard.push(outcome));
    batch.start(["day-a", "day-b"]);
    // The routine days drop below two: the row unmounts.
    unsubscribe();
    clock.advance(1000);
    expect(sent).toEqual([]);
    expect(batch.waiting()).toBe(true);
    // The Undo (the toast) still works after the row has gone.
    expect(batch.undo()).toBe(true);
    clock.advance(UNDO_MS);
    await Promise.resolve();
    expect(sent).toEqual([]);
    expect(heard).toEqual([]);
  });

  it("without Undo, the batch is sent at the end of the six seconds after the row has gone", async () => {
    const { clock, sent, batch } = setup();
    batch.start(["day-a", "day-b"]);
    clock.advance(UNDO_MS);
    await Promise.resolve();
    expect(sent).toEqual([["day-a", "day-b"]]);
    expect(batch.waiting()).toBe(false);
  });

  it("leaving the page sends a waiting batch at once (flush); a second start waits its turn", async () => {
    const { sent, batch } = setup();
    expect(batch.start(["day-a", "day-b"])).toBe(true);
    expect(batch.start(["day-c", "day-d"])).toBe(false);
    batch.flush();
    await Promise.resolve();
    expect(sent).toEqual([["day-a", "day-b"]]);
    expect(batch.start([])).toBe(false);
  });
});
