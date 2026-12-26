import { describe, expect, it, vi } from "vitest";

import { UNDO_MS } from "@/core/ui/delayed-sends";

import { type BatchOutcome, RoutineBatch, sendEach } from "../components/routine-batch";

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
  it("says which days it holds until they are answered or taken back, never one that came later", async () => {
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
    // On its way: offered anew now, it would be sent twice.
    expect(batch.held()).toEqual(["day-a"]);
    await vi.waitFor(() => expect(batch.held()).toEqual([]));
  });

  it("says once a sent batch is over, and whether a row has told of it; not after an Undo", async () => {
    const { clock, batch } = setup();
    const ended = vi.fn();
    batch.ended = ended;
    batch.start(["day-a"]);
    batch.undo();
    batch.start(["day-a"]);
    clock.advance(UNDO_MS);
    await vi.waitFor(() => expect(ended).toHaveBeenCalledTimes(1));
    expect(ended).toHaveBeenLastCalledWith({ ok: true }, false);
    const leave = batch.subscribe(() => true);
    batch.start(["day-a"]);
    clock.advance(UNDO_MS);
    await vi.waitFor(() => expect(ended).toHaveBeenLastCalledWith({ ok: true }, true));
    leave();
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

describe("each day of a batch, sent by itself", () => {
  const words = (error: { message: string }) => error.message;
  const refused = {
    ok: false,
    error: { code: "CONFLICT", message: "already decided" },
  } as const;

  it("is over with the last answer, not with the first one lost", async () => {
    let answer = () => {};
    const slow = new Promise<{ ok: true; data: null }>((resolve) => {
      answer = () => resolve({ ok: true, data: null });
    });
    const over = vi.fn();
    const end = sendEach(
      ["a", "b"],
      (id) => (id === "a" ? Promise.reject(new Error("lost")) : slow),
      words,
    ).then(over);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(over).not.toHaveBeenCalled();
    answer();
    await end;
    expect(over).toHaveBeenCalledWith({ ok: false, message: "" });
  });

  it("tells a refusal before one that was lost, and nothing when all were approved", async () => {
    const send = (id: string) =>
      id === "lost"
        ? Promise.reject(new Error("lost"))
        : Promise.resolve(id === "no" ? refused : ({ ok: true, data: null } as const));
    expect(await sendEach(["lost", "no", "yes"], send, words)).toEqual({
      ok: false,
      message: "already decided",
    });
    expect(await sendEach(["yes", "yes"], send, words)).toEqual({ ok: true });
  });
});
