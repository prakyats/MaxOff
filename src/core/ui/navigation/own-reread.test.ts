import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { systemClock } from "@/core/time/clock";
import { setEditDirty } from "@/core/ui/edit/edit-guard";
import * as words from "@/core/ui/edit/typed-words";

import { pageFreshness } from "./history-freshness";
import { ASK_AGAIN_MS, HELD_BACK_MS, NO_ANSWER_MS, rereadByItself } from "./own-reread";

/** A page: its address, what it is asked, and whether MaxOff answers. */
let answers = true;
let asked = 0;
const events = new EventTarget();
const attributes = new Set<string>();
const here = { pathname: "/tasks", search: "" };
const device = { onLine: true };
const doc = {
  visibilityState: "visible",
  documentElement: { hasAttribute: (name: string) => attributes.has(name) },
  addEventListener: events.addEventListener.bind(events),
  removeEventListener: events.removeEventListener.bind(events),
};
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  answers = true;
  asked = 0;
  here.pathname = "/tasks";
  device.onLine = true;
  doc.visibilityState = "visible";
  vi.stubGlobal("window", events);
  vi.stubGlobal("document", doc);
  vi.stubGlobal("location", here);
  vi.stubGlobal("navigator", device);
  vi.stubGlobal("fetch", async () => {
    asked += 1;
    if (!answers) throw new TypeError("Failed to fetch");
    return Response.json({ id: "local" });
  });
});
afterEach(async () => {
  // Whatever is still owed belongs to a page that is gone.
  here.pathname = "/elsewhere";
  events.dispatchEvent(new Event("focus"));
  await pass(120_000);
  setEditDirty("edit", false);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("a re-read MaxOff starts by itself", () => {
  it("isn't made for a page that something else has read since", async () => {
    const refresh = vi.fn();
    here.pathname = "/claims";
    answers = false;
    rereadByItself(refresh);
    await pass(1_000);
    pageFreshness(0).fetched("/claims", systemClock().getTime());
    answers = true;
    await pass(120_000);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("is made all the same for the frame around the page", async () => {
    const refresh = vi.fn();
    here.pathname = "/claims";
    answers = false;
    rereadByItself(refresh, { everywhere: true });
    await pass(1_000);
    pageFreshness(0).fetched("/claims", systemClock().getTime());
    answers = true;
    await pass(120_000);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("is made once MaxOff has answered", async () => {
    const refresh = vi.fn();
    rereadByItself(refresh);
    await pass(0);
    expect([asked, refresh.mock.calls.length]).toEqual([1, 1]);
    await pass(120_000);
    expect([asked, refresh.mock.calls.length]).toEqual([1, 1]);
  });

  it("is never made on a dead signal, and made up for when MaxOff answers again", async () => {
    answers = false;
    const refresh = vi.fn();
    rereadByItself(refresh);
    await pass(NO_ANSWER_MS + NO_ANSWER_MS * 2 + 10);
    expect([asked, refresh.mock.calls.length]).toEqual([3, 0]);
    answers = true;
    await pass(NO_ANSWER_MS * 4 + 10);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("offline asks nothing, and is made as soon as the phone is online", async () => {
    device.onLine = false;
    const refresh = vi.fn();
    rereadByItself(refresh);
    await pass(120_000);
    expect(asked).toBe(0);
    device.onLine = true;
    events.dispatchEvent(new Event("online"));
    await pass(0);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("waits for an edit, and for an open form with typed words: asked once for an update, never read", async () => {
    const holds = vi.spyOn(words, "openFormHoldsWords").mockReturnValue(true);
    setEditDirty("edit", true);
    const refresh = vi.fn();
    rereadByItself(refresh);
    await pass(60_000);
    setEditDirty("edit", false);
    await pass(60_000);
    expect([asked, refresh.mock.calls.length]).toEqual([1, 0]);
    holds.mockReturnValue(false);
    await pass(HELD_BACK_MS);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("looks once more when the answer took its time: words typed meanwhile hold it back too", async () => {
    const holds = vi.spyOn(words, "openFormHoldsWords").mockReturnValueOnce(false);
    holds.mockReturnValue(true);
    const refresh = vi.fn();
    rereadByItself(refresh);
    await pass(HELD_BACK_MS / 2);
    expect([asked, refresh.mock.calls.length]).toEqual([1, 0]);
    holds.mockReturnValue(false);
    await pass(HELD_BACK_MS);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("a live update comes in under an open form, as before", async () => {
    vi.spyOn(words, "openFormHoldsWords").mockReturnValue(true);
    const refresh = vi.fn();
    rereadByItself(refresh, { overForms: true });
    await pass(0);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("a move just ending holds it for a moment only", async () => {
    attributes.add("data-nav-pending");
    const refresh = vi.fn();
    rereadByItself(refresh);
    await pass(200);
    attributes.delete("data-nav-pending");
    expect(refresh).not.toHaveBeenCalled();
    await pass(60);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("is dropped when the person has gone to another page", async () => {
    answers = false;
    const refresh = vi.fn();
    rereadByItself(refresh);
    await pass(0);
    here.pathname = "/clients";
    answers = true;
    await pass(120_000);
    expect([asked, refresh.mock.calls.length]).toEqual([1, 0]);
  });

  it("and the next page's own is not lost with it", async () => {
    let answer = () => {};
    vi.stubGlobal(
      "fetch",
      () => new Promise((resolve) => (answer = () => resolve(Response.json({ id: "local" })))),
    );
    const [here1, next] = [vi.fn(), vi.fn()];
    rereadByItself(here1);
    here.pathname = "/clients";
    rereadByItself(next);
    answer();
    await pass(0);
    answer();
    await pass(0);
    expect([here1.mock.calls.length, next.mock.calls.length]).toEqual([0, 1]);
  });

  describe("one for the frame around the pages (the bell, the badges) outlives a move", () => {
    it("to another page while MaxOff is being asked", async () => {
      let answer = () => {};
      vi.stubGlobal(
        "fetch",
        () => new Promise((resolve) => (answer = () => resolve(Response.json({ id: "local" })))),
      );
      const refresh = vi.fn();
      rereadByItself(refresh, { overForms: true, everywhere: true });
      here.pathname = "/clients";
      answer();
      await pass(300);
      expect(refresh).not.toHaveBeenCalled();
      answer();
      await pass(0);
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it("with the move still under way as the answer comes", async () => {
      const refresh = vi.fn();
      rereadByItself(refresh, { overForms: true, everywhere: true });
      attributes.add("data-nav-pending");
      await pass(1_000);
      expect(refresh).not.toHaveBeenCalled();
      here.pathname = "/clients";
      attributes.delete("data-nav-pending");
      await pass(HELD_BACK_MS);
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it("and one while nothing answers", async () => {
      answers = false;
      const refresh = vi.fn();
      rereadByItself(refresh, { overForms: true, everywhere: true });
      await pass(0);
      here.pathname = "/clients";
      answers = true;
      await pass(NO_ANSWER_MS);
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it("after a failure, only once the frame can be read: MaxOff may answer with its database down", async () => {
      let database = false;
      vi.stubGlobal("fetch", async (input: string) =>
        input === "/api/notifications/unread"
          ? new Response(null, { status: database ? 200 : 503 })
          : Response.json({ id: "local" }),
      );
      const refresh = vi.fn();
      rereadByItself(refresh, { overForms: true, everywhere: true, afterFailure: true });
      await pass(NO_ANSWER_MS);
      expect(refresh).not.toHaveBeenCalled();
      database = true;
      await pass(NO_ANSWER_MS * 2);
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it("nor by a plain question already under way when the failure comes", async () => {
      let database = false;
      let answerPlain: () => void = () => undefined;
      const plain = new Promise<Response>((resolve) => {
        answerPlain = () => resolve(Response.json({ id: "local" }));
      });
      let plainAsked = 0;
      vi.stubGlobal("fetch", async (input: string) => {
        if (input === "/api/notifications/unread")
          return new Response(null, { status: database ? 200 : 503 });
        plainAsked += 1;
        return plainAsked === 1 ? plain : Response.json({ id: "local" });
      });
      const refresh = vi.fn();
      rereadByItself(refresh);
      await pass(100);
      rereadByItself(refresh, { overForms: true, everywhere: true, afterFailure: true });
      answerPlain();
      await pass(NO_ANSWER_MS - 1_000);
      expect([plainAsked, refresh.mock.calls.length]).toEqual([1, 0]);
      database = true;
      await pass(NO_ANSWER_MS * 2);
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it("nor by a question whose frame was asked for before the latest failure", async () => {
      let database = true;
      let answerFirst: () => void = () => undefined;
      const first = new Promise<Response>((resolve) => {
        answerFirst = () => resolve(Response.json({ id: "local" }));
      });
      let versions = 0;
      vi.stubGlobal("fetch", async (input: string) => {
        if (input === "/api/notifications/unread")
          return new Response(null, { status: database ? 200 : 503 });
        versions += 1;
        return versions === 1 ? first : Response.json({ id: "local" });
      });
      const refresh = vi.fn();
      const failed = { overForms: true, everywhere: true, afterFailure: true };
      rereadByItself(refresh, failed);
      await pass(100);
      expect(versions).toBe(1);
      database = false;
      rereadByItself(refresh, failed);
      answerFirst();
      await pass(NO_ANSWER_MS - 1_000);
      expect(refresh).not.toHaveBeenCalled();
      database = true;
      await pass(NO_ANSWER_MS * 2);
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it("also when a page's own joins it", async () => {
      answers = false;
      const [frame, screen] = [vi.fn(), vi.fn()];
      rereadByItself(frame, { overForms: true, everywhere: true });
      rereadByItself(screen);
      await pass(0);
      here.pathname = "/clients";
      answers = true;
      await pass(NO_ANSWER_MS);
      expect(frame.mock.calls.length + screen.mock.calls.length).toBe(1);
    });
  });

  it("a question that hangs (the phone fell asleep on it) is asked again, and the read made once", async () => {
    const hung: (() => void)[] = [];
    vi.stubGlobal("fetch", () => {
      asked += 1;
      if (asked > 1) return Promise.resolve(Response.json({ id: "local" }));
      return new Promise((resolve) => hung.push(() => resolve(Response.json({ id: "local" }))));
    });
    const refresh = vi.fn();
    rereadByItself(refresh);
    await pass(100);
    rereadByItself(refresh);
    await pass(ASK_AGAIN_MS);
    expect([asked, refresh.mock.calls.length]).toEqual([2, 1]);
    // The first one's answer comes after all: nothing is left to do.
    hung[0]!();
    await pass(60_000);
    expect([asked, refresh.mock.calls.length]).toEqual([2, 1]);
  });

  it("and its late answer reads nothing: not a second time, not another page", async () => {
    const hung: (() => void)[] = [];
    vi.stubGlobal(
      "fetch",
      () =>
        new Promise((resolve) => {
          asked += 1;
          hung.push(() => resolve(Response.json({ id: "local" })));
        }),
    );
    const [here1, next] = [vi.fn(), vi.fn()];
    rereadByItself(here1);
    await pass(ASK_AGAIN_MS);
    expect(asked).toBe(2);
    // The person moves on; the next page owes one of its own. Both old answers come now.
    here.pathname = "/clients";
    rereadByItself(next);
    hung[0]!();
    hung[1]!();
    await pass(0);
    expect([here1.mock.calls.length, next.mock.calls.length]).toEqual([0, 0]);
    // Its own question is answered: one read, however many answers follow.
    await pass(ASK_AGAIN_MS);
    for (const answer of hung) answer();
    await pass(60_000);
    expect([here1.mock.calls.length, next.mock.calls.length]).toEqual([0, 1]);
  });

  it("a signal that keeps hanging is asked a handful of times, and at once when it is back", async () => {
    let back = false;
    vi.stubGlobal("fetch", () => {
      asked += 1;
      if (back) return Promise.resolve(Response.json({ id: "local" }));
      // Every question hangs until it is given up on, as `rereadPage` does after 8 s.
      return new Promise((_, reject) => setTimeout(() => reject(new Error("given up")), 8_000));
    });
    const refresh = vi.fn();
    rereadByItself(refresh);
    await pass(120_000);
    expect(asked).toBeGreaterThan(3);
    expect(asked).toBeLessThanOrEqual(12);
    // Back while two of them still hang.
    rereadByItself(refresh);
    await pass(ASK_AGAIN_MS + 1_000);
    const before = asked;
    back = true;
    events.dispatchEvent(new Event("online"));
    events.dispatchEvent(new Event("focus"));
    await pass(0);
    expect([asked - before, refresh.mock.calls.length]).toEqual([1, 1]);
    // The old ones give up, and nothing more is asked.
    await pass(60_000);
    expect([asked - before, refresh.mock.calls.length]).toEqual([1, 1]);
  });

  it("two at once are one, and the newest is the one made", async () => {
    const [first, second] = [vi.fn(), vi.fn()];
    rereadByItself(first);
    rereadByItself(second);
    await pass(0);
    expect([asked, first.mock.calls.length, second.mock.calls.length]).toEqual([1, 0, 1]);
  });

  it("a hidden page asks nothing; shown again, it is read", async () => {
    doc.visibilityState = "hidden";
    const refresh = vi.fn();
    rereadByItself(refresh);
    await pass(120_000);
    expect(asked).toBe(0);
    doc.visibilityState = "visible";
    events.dispatchEvent(new Event("visibilitychange"));
    await pass(0);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("but a live update comes in there too, once MaxOff has answered", async () => {
    doc.visibilityState = "hidden";
    const refresh = vi.fn();
    rereadByItself(refresh, { overForms: true });
    await pass(0);
    expect([asked, refresh.mock.calls.length]).toEqual([1, 1]);
    answers = false;
    rereadByItself(refresh, { overForms: true });
    await pass(0);
    answers = true;
    await pass(NO_ANSWER_MS);
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});
