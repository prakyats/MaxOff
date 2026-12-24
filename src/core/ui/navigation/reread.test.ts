import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { systemClock } from "@/core/time/clock";

import {
  addressOf,
  asksForAll,
  createReread,
  holdsFault,
  isScreen,
  type Reread,
  REREAD_AGAIN_MS,
  REREAD_GIVE_UP_MS,
  REREAD_HEADERS,
  REREAD_SAME_MOMENT_MS,
  REREAD_WAIT_MS,
  rereadAddress,
  unasked,
} from "./reread";

/** One request of the app's own, answered by hand. */
interface Asked {
  address: string;
  signal: AbortSignal;
  /** Its answer begins: the parts come, and end, one by one. */
  begin: () => Promise<{ part: () => Promise<void>; end: () => Promise<void> }>;
  answer: (response?: Response) => Promise<void>;
  lose: () => Promise<void>;
}

const screen = (text = '0:{"f":[]}\n', init: ResponseInit = {}) =>
  new Response(text, { headers: { "content-type": "text/x-component" }, ...init });

/** Everything that waits on a promise has run. */
const settled = async () => {
  for (let turn = 0; turn < 10; turn++) await Promise.resolve();
  await vi.advanceTimersByTimeAsync(0);
};

function setUp() {
  const asked: Asked[] = [];
  /** What the router was given at each of its refreshes, or that it had to ask by itself. */
  const drawn: string[] = [];
  const world = {
    address: "/today",
    move: null as { since: number; there: boolean } | null,
    waits: false,
    onShow: true,
    acting: [] as (() => void)[],
    actions: 0,
    forgot: 0,
    ended: [] as string[],
    /** The router asks at once, as its refresh runs; or later, once it is free. */
    routerBusy: false,
  };
  const reread = createReread({
    address: () => world.address,
    now: () => systemClock().getTime(),
    move: () => world.move,
    waits: () => world.waits,
    ask: (address, signal) =>
      new Promise<Response>((resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("aborted")));
        asked.push({
          address,
          signal,
          begin: async () => {
            let parts: ReadableStreamDefaultController<Uint8Array>;
            const body = new ReadableStream<Uint8Array>({ start: (own) => void (parts = own) });
            signal.addEventListener("abort", () => parts.error(new Error("aborted")));
            resolve(new Response(body, { headers: { "content-type": "text/x-component" } }));
            await settled();
            const then = async (what: () => void) => {
              what();
              await settled();
            };
            return {
              part: () => then(() => parts.enqueue(new TextEncoder().encode("0:part\n"))),
              end: () => then(() => parts.close()),
            };
          },
          answer: async (response = screen()) => {
            resolve(response);
            await settled();
          },
          lose: async () => {
            reject(new TypeError("Failed to fetch"));
            await settled();
          },
        });
      }),
    refresh: () => {
      if (world.routerBusy) return;
      const given = reread.take(world.address);
      drawn.push(given ? "given" : "asked again");
    },
    afterActions: (run) => {
      if (world.actions === 0) run();
      else world.acting.push(run);
    },
    forgetScreens: () => {
      world.forgot += 1;
    },
    ended: (address, how) => world.ended.push(`${address} ${how}`),
    onShow: () => world.onShow,
    later: (ms, run) => {
      const timer = setTimeout(run, ms);
      return () => clearTimeout(timer);
    },
  });
  return { reread, asked, drawn, world };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("a re-read of the screen", () => {
  it("lets the router refresh only once the whole answer is here, and gives it that answer", async () => {
    const { reread, asked, drawn } = setUp();
    reread.ask();
    expect(asked.map((one) => one.address)).toEqual(["/today"]);
    await settled();
    expect(drawn, "nothing is pending in the router meanwhile").toEqual([]);
    await asked[0]!.answer();
    expect(drawn).toEqual(["given"]);
    expect(asked, "one request, as before").toHaveLength(1);
  });

  it("asks for the whole screen, from its root, as the router's own refresh does", () => {
    expect(REREAD_HEADERS.rsc).toBe("1");
    expect(JSON.parse(decodeURIComponent(REREAD_HEADERS["next-router-state-tree"]))).toEqual([
      "",
      {},
      null,
      "refetch",
    ]);
  });

  it("puts Next's mark on the address, whatever it holds already", () => {
    expect(rereadAddress("/today")).toMatch(/^\/today\?_rsc=[\w-]{16}$/);
    expect(rereadAddress("/clients?state=all")).toMatch(/^\/clients\?state=all&_rsc=[\w-]{16}$/);
  });

  it.each([
    ["the router's refresh", ["", { children: ["today", {}] }, null, "refetch", 4120], true],
    [
      "a move's own part of the screen",
      ["", { children: ["today", {}, null, "refetch"] }, null, null, 4120],
      false,
    ],
  ])("tells %s by where it is to be fetched from", (_, tree, all) => {
    const headers = new Headers({
      "next-router-state-tree": encodeURIComponent(JSON.stringify(tree)),
    });
    expect(asksForAll(headers)).toBe(all);
  });

  it("takes a request without that mark, or with a broken one, for no refresh", () => {
    expect(asksForAll(new Headers())).toBe(false);
    expect(asksForAll(new Headers({ "next-router-state-tree": "%5B%22" }))).toBe(false);
  });

  it("gives the answer again until the router has drawn, and never after", async () => {
    const { reread, asked } = setUp();
    reread.ask();
    await asked[0]!.answer(screen("0:one\n"));
    // A view's address written by hand makes Next ask a second time (ADR-0018).
    for (let turn = 0; turn < 2; turn++) {
      expect(await reread.take("/today")!.answer.text()).toBe("0:one\n");
    }
    expect(reread.take("/tasks")).toBeNull();
    reread.drawn();
    expect(reread.take("/today")).toBeNull();
  });

  it("keeps it through the router drawing something else first, but not for ever", async () => {
    const { reread, asked, world } = setUp();
    world.routerBusy = true;
    unasked(reread.ask);
    await asked[0]!.answer();
    // An action's answer is drawn; the refresh is queued behind it and asks only now.
    reread.drawn();
    expect(reread.take("/today")).not.toBeNull();

    // Never asked for: a later change is not kept waiting behind it.
    reread.drawn();
    unasked(reread.ask);
    await asked[1]!.answer();
    await vi.advanceTimersByTimeAsync(REREAD_GIVE_UP_MS);
    unasked(reread.ask);
    expect(asked).toHaveLength(3);
  });

  it("reads a screen's address off a request letter for letter, without Next's mark", () => {
    const at = (path: string) => addressOf(new URL(path, "https://app.example"));
    // URLSearchParams writes the comma as %2C: another address, asked for again without end.
    expect(at("/forbidden?for=clients.manage,clients.edit&_rsc=mark")).toBe(
      "/forbidden?for=clients.manage,clients.edit",
    );
    expect(at("/clients?q=a%20b&_rsc=mark&state=all")).toBe("/clients?q=a%20b&state=all");
    expect(at("/today?_rsc=mark")).toBe("/today");
    expect(at("/today?_rsc")).toBe("/today");
    expect(at("/today")).toBe("/today");
  });

  it("keeps what the router reads off an answer", async () => {
    const { reread, asked } = setUp();
    reread.ask();
    const answer = screen();
    Object.defineProperty(answer, "url", { value: "https://app.example/today?_rsc=mark" });
    await asked[0]!.answer(answer);
    const given = reread.take("/today")!.answer;
    expect(given.url).toBe("https://app.example/today?_rsc=mark");
    expect(given.redirected).toBe(false);
    expect(given.headers.get("content-type")).toBe("text/x-component");
  });
});

describe("a move to another screen", () => {
  it("goes first: the request is dropped, and the screen reached is read again", async () => {
    const { reread, asked, drawn, world } = setUp();
    reread.ask();
    reread.moving();
    expect(asked[0]!.signal.aborted).toBe(true);
    world.move = { since: systemClock().getTime(), there: false };
    await settled();
    expect(drawn).toEqual([]);
    world.move = null;
    world.address = "/tasks";
    reread.next();
    expect(asked.map((one) => one.address)).toEqual(["/today", "/tasks"]);
    await asked[1]!.answer();
    expect(drawn).toEqual(["given"]);
    reread.drawn();
    reread.next();
    expect(asked, "nothing more is wanted").toHaveLength(2);
  });

  it("holds back one asked for while it is under way", () => {
    const { reread, asked, world } = setUp();
    world.move = { since: systemClock().getTime(), there: false };
    reread.ask();
    expect(asked).toHaveLength(0);
    world.move = null;
    reread.next();
    expect(asked).toHaveLength(1);
  });

  it("keeps the line until the screen it reached has come whole: its outline alone is not there yet", async () => {
    const { reread, asked, drawn, world } = setUp();
    reread.ask();
    reread.moving();
    world.address = "/tasks";
    world.move = { since: systemClock().getTime(), there: true };
    reread.next();
    unasked(reread.ask);
    // Read again beside its own answer, it landed a moment later and emptied what a Back shows at once.
    expect(asked.map((one) => one.address)).toEqual(["/today"]);
    await vi.advanceTimersByTimeAsync(4_000);
    world.move = null;
    reread.next();
    expect(asked.map((one) => one.address)).toEqual(["/today", "/tasks"]);
    await asked[1]!.answer();
    expect(drawn).toEqual(["given"]);
  });

  it("that has reached a screen which does not come: Retry, a pull or a save asks for it at once", async () => {
    const { reread, asked, drawn, world } = setUp();
    world.address = "/tasks";
    world.move = { since: systemClock().getTime(), there: true };
    reread.ask();
    expect(asked.map((one) => one.address)).toEqual(["/tasks"]);
    await asked[0]!.answer();
    expect(drawn).toEqual(["given"]);
  });

  it("that has reached a screen which never comes: the re-read brings it, after as long", async () => {
    const { reread, asked, drawn, world } = setUp();
    world.address = "/tasks";
    world.move = { since: systemClock().getTime(), there: true };
    unasked(reread.ask);
    await vi.advanceTimersByTimeAsync(REREAD_GIVE_UP_MS - 1);
    expect(asked).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    // Its address is known by now: no tap has to wait for the router's own.
    expect(asked.map((one) => one.address)).toEqual(["/tasks"]);
    await asked[0]!.answer();
    expect(drawn).toEqual(["given"]);
  });

  it("tells whoever waits for the old screen that it is over, not that no answer came", async () => {
    const { reread, asked, world } = setUp();
    reread.ask();
    reread.moving();
    expect(world.ended).toEqual(["/today dropped"]);
    // A view of the same screen, too: the pull was for the address it had.
    reread.next();
    world.address = "/today?view=week";
    await asked[1]!.answer();
    expect(world.ended).toEqual(["/today dropped", "/today dropped"]);
  });

  it("that got no answer for as long as a re-read may take is let go by the router's own refresh", async () => {
    const { reread, asked, drawn, world } = setUp();
    world.move = { since: systemClock().getTime() - 12_000, there: false };
    reread.ask();
    await vi.advanceTimersByTimeAsync(REREAD_GIVE_UP_MS - 12_000 - 1);
    expect(drawn).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    // It asks for the screen it is heading for, which only the router knows.
    expect(drawn).toEqual(["asked again"]);
    expect(asked, "nothing of the app's own beside it").toHaveLength(0);
  });

  it("as the router is taking the answer leaves it to the router: nothing more is wanted", async () => {
    const { reread, asked, world } = setUp();
    world.routerBusy = true;
    reread.ask();
    await asked[0]!.answer();
    reread.moving();
    expect(reread.take("/today"), "or the tap waits for the line").not.toBeNull();
    reread.drawn();
    world.address = "/tasks";
    reread.next();
    expect(asked).toHaveLength(1);
  });

  it("whose screen the router asks for a second time by itself: what was wanted is read once that is over", async () => {
    const { reread, asked, world } = setUp();
    reread.ask();
    // It may draw only the parts that were missing (a back to an address written by hand).
    reread.aside();
    expect(asked[0]!.signal.aborted, "one at a time").toBe(true);
    reread.next();
    expect(asked).toHaveLength(2);
    await asked[1]!.answer();
    reread.drawn();

    // Nor does an answer that waits for the router stand in the way: it was for an earlier refresh.
    world.routerBusy = true;
    unasked(reread.ask);
    await asked[2]!.answer();
    reread.aside();
    unasked(reread.ask);
    expect(asked).toHaveLength(4);
  });

  it("asks nothing when nothing was wanted", () => {
    const { reread, asked } = setUp();
    reread.moving();
    reread.next();
    expect(asked).toHaveLength(0);
  });

  it("asks for the view on show when its address changed meanwhile", async () => {
    const { reread, asked, drawn, world } = setUp();
    reread.ask();
    world.address = "/today?view=week";
    await asked[0]!.answer();
    expect(drawn).toEqual([]);
    expect(asked[1]!.address).toBe("/today?view=week");
    await asked[1]!.answer();
    expect(drawn).toEqual(["given"]);
  });
});

describe("an answer that never comes, or is no screen", () => {
  it.each([
    ["no answer", (one: Asked) => one.lose()],
    ["a server's error page", (one: Asked) => one.answer(new Response("<h1>", { status: 502 }))],
    ["a page that is not the app's", (one: Asked) => one.answer(new Response("<h1>Sign in</h1>"))],
    ["a fault in it", (one: Asked) => one.answer(screen('5:E{"digest":"3207834598"}\n'))],
  ])("%s: nothing changes, and it is asked for again later", async (_, meet) => {
    const { reread, asked, drawn, world } = setUp();
    reread.ask();
    await meet(asked[0]!);
    expect(drawn).toEqual([]);
    expect(world.ended, "pull to refresh stops turning").toEqual(["/today failed"]);
    await vi.advanceTimersByTimeAsync(REREAD_AGAIN_MS[0] - 1);
    expect(asked).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(asked).toHaveLength(2);
    await asked[1]!.answer();
    expect(drawn).toEqual(["given"]);
  });

  it("waits longer each time, then a minute, and goes at once when the signal is back", async () => {
    const { reread, asked } = setUp();
    reread.ask();
    for (const wait of [...REREAD_AGAIN_MS, REREAD_AGAIN_MS.at(-1)!]) {
      const before = asked.length;
      await asked.at(-1)!.lose();
      await vi.advanceTimersByTimeAsync(wait - 1);
      expect(asked).toHaveLength(before);
      await vi.advanceTimersByTimeAsync(1);
      expect(asked).toHaveLength(before + 1);
    }
    const before = asked.length;
    await asked.at(-1)!.lose();
    reread.signalBack();
    expect(asked).toHaveLength(before + 1);
    await vi.advanceTimersByTimeAsync(REREAD_GIVE_UP_MS - 1);
    expect(asked, "the wait it was in is called off").toHaveLength(before + 1);
  });

  it("does not try again out of sight, only once the app is back", async () => {
    const { reread, asked, world } = setUp();
    reread.ask();
    await asked[0]!.lose();
    world.onShow = false;
    reread.signalBack();
    await vi.advanceTimersByTimeAsync(10 * REREAD_AGAIN_MS[3]);
    expect(asked).toHaveLength(1);
    world.onShow = true;
    reread.signalBack();
    expect(asked).toHaveLength(2);
  });

  it("is waited for as long as it keeps coming, and given up when it stands still", async () => {
    const { reread, asked, drawn } = setUp();
    reread.ask();
    const slow = await asked[0]!.begin();
    for (let turn = 0; turn < 4; turn++) {
      await vi.advanceTimersByTimeAsync(REREAD_GIVE_UP_MS - 1);
      await slow.part();
      // Somebody's change meanwhile does not begin it again either.
      unasked(reread.ask);
    }
    expect(asked).toHaveLength(1);
    await slow.end();
    expect(drawn, "after two minutes").toEqual(["given"]);
    reread.drawn();
    await asked[1]!.begin();
    await vi.advanceTimersByTimeAsync(REREAD_GIVE_UP_MS);
    expect(asked[1]!.signal.aborted).toBe(true);
  });

  it("gives one up that hangs", async () => {
    const { reread, asked } = setUp();
    reread.ask();
    await vi.advanceTimersByTimeAsync(REREAD_GIVE_UP_MS);
    expect(asked[0]!.signal.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(REREAD_AGAIN_MS[0]);
    expect(asked).toHaveLength(2);
  });

  it("asks for the next screen instead, when the person has gone on", async () => {
    const { reread, asked, world } = setUp();
    reread.ask();
    await asked[0]!.lose();
    reread.moving();
    world.address = "/tasks";
    reread.next();
    expect(asked[1]!.address).toBe("/tasks");
    await vi.advanceTimersByTimeAsync(REREAD_AGAIN_MS[0]);
    expect(asked, "not twice").toHaveLength(2);
  });

  it("signalBack asks nothing when nothing had failed", async () => {
    const { reread, asked } = setUp();
    reread.signalBack();
    reread.ask();
    reread.signalBack();
    expect(asked).toHaveLength(1);
  });
});

describe('a change only this screen shows (`unasked(…, "here")`)', () => {
  const leave = (reread: Reread, world: { address: string }, to: string) => {
    reread.moving();
    world.address = to;
    reread.next();
  };

  it("is not asked for on another screen: the person has gone on", () => {
    const { reread, asked, world } = setUp();
    unasked(reread.ask, "here");
    leave(reread, world, "/leave");
    expect(asked).toHaveLength(1);
  });

  it("nor when it had failed before they went on", async () => {
    const { reread, asked, world } = setUp();
    unasked(reread.ask, "here");
    await asked[0]!.lose();
    leave(reread, world, "/leave");
    await vi.advanceTimersByTimeAsync(REREAD_AGAIN_MS[3]);
    reread.signalBack();
    expect(asked).toHaveLength(1);
  });

  it("is asked for again when the move was called off, or changed the view alone", () => {
    const { reread, asked, world } = setUp();
    unasked(reread.ask, "here");
    leave(reread, world, "/today");
    leave(reread, world, "/today?view=week");
    expect(asked.map((one) => one.address)).toEqual(["/today", "/today", "/today?view=week"]);
  });

  it("in the same moment as one for the counts, the one request stands for both", () => {
    const { reread, asked, world } = setUp();
    unasked(reread.ask, "here");
    unasked(reread.ask);
    expect(asked).toHaveLength(1);
    leave(reread, world, "/leave");
    expect(asked.map((one) => one.address)).toEqual(["/today", "/leave"]);
  });

  it("goes along with one for the counts, which every screen shows", async () => {
    const { reread, asked, world } = setUp();
    unasked(reread.ask);
    await vi.advanceTimersByTimeAsync(REREAD_SAME_MOMENT_MS);
    unasked(reread.ask, "here");
    leave(reread, world, "/leave");
    expect(asked.map((one) => one.address)).toEqual(["/today", "/leave"]);
  });
});

/** Typed and not saved, an approval that can still be undone, or "You're signed out" on show. */
describe("while the screen must be left alone (`waits`)", () => {
  it("one that failed is not asked for again until that is over", async () => {
    const { reread, asked, world } = setUp();
    unasked(reread.ask);
    await asked[0]!.lose();
    world.waits = true;
    await vi.advanceTimersByTimeAsync(10 * REREAD_AGAIN_MS[3]);
    reread.signalBack();
    expect(asked).toHaveLength(1);
    world.waits = false;
    await vi.advanceTimersByTimeAsync(REREAD_WAIT_MS);
    expect(asked).toHaveLength(2);
  });

  it("an answer that lands in it is not drawn, but asked for again afterwards", async () => {
    const { reread, asked, drawn, world } = setUp();
    unasked(reread.ask);
    world.waits = true;
    await asked[0]!.answer();
    expect(drawn).toEqual([]);
    await vi.advanceTimersByTimeAsync(5 * REREAD_WAIT_MS);
    expect(asked).toHaveLength(1);
    world.waits = false;
    await vi.advanceTimersByTimeAsync(REREAD_WAIT_MS);
    await asked[1]!.answer();
    expect(drawn).toEqual(["given"]);
  });

  it("the screen a move has reached is left alone too", async () => {
    const { reread, asked, world } = setUp();
    unasked(reread.ask);
    reread.moving();
    world.address = "/tasks";
    world.waits = true;
    reread.next();
    expect(asked).toHaveLength(1);
    world.waits = false;
    await vi.advanceTimersByTimeAsync(REREAD_WAIT_MS);
    expect(asked[1]!.address).toBe("/tasks");
  });

  it("a change made here, or a pull, is asked for and drawn all the same, as the router's was", async () => {
    const { reread, asked, drawn, world } = setUp();
    world.waits = true;
    reread.ask();
    await asked[0]!.answer();
    expect(drawn).toEqual(["given"]);
  });

  it("out of sight it is asked for once the app is back", async () => {
    const { reread, asked, world } = setUp();
    unasked(reread.ask);
    world.waits = true;
    await asked[0]!.answer();
    world.waits = false;
    world.onShow = false;
    await vi.advanceTimersByTimeAsync(5 * REREAD_WAIT_MS);
    expect(asked).toHaveLength(1);
    world.onShow = true;
    reread.signalBack();
    expect(asked).toHaveLength(2);
  });
});

describe("a change made here", () => {
  it("is never drawn over by an answer asked for before it", async () => {
    const { reread, asked, drawn, world } = setUp();
    reread.ask();
    reread.ask();
    expect(world.forgot, "a screen seen a moment ago is fetched anew").toBe(2);
    expect(asked[0]!.signal.aborted).toBe(true);
    await asked[0]!.answer();
    expect(drawn).toEqual([]);
    await asked[1]!.answer();
    expect(drawn).toEqual(["given"]);
  });

  it("while an answer waits for the router: that one is never given to it", async () => {
    const { reread, asked, world } = setUp();
    world.routerBusy = true;
    unasked(reread.ask);
    await asked[0]!.answer();
    await vi.advanceTimersByTimeAsync(1);
    reread.ask();
    expect(asked).toHaveLength(2);
    // The row just approved would come back: the router asks by itself instead.
    expect(reread.take("/today")).toBeNull();
  });

  it("an action that changes nothing lets it through afterwards", async () => {
    const { reread, asked, drawn, world } = setUp();
    reread.ask();
    world.actions = 1;
    await asked[0]!.answer();
    world.actions = 0;
    for (const run of world.acting) run();
    expect(drawn).toEqual(["given"]);
  });
});

describe("an action that changes what is on screen (`changed`, `answered`)", () => {
  /** One as `NavProgress` sees it: sent now, its answer here and drawn when the test says so. */
  const send = (reread: Reread, world: { actions: number; acting: (() => void)[] }) => {
    const askedAt = systemClock().getTime();
    world.actions += 1;
    return {
      begins: async () => {
        await vi.advanceTimersByTimeAsync(300);
        reread.changed();
      },
      /** Its answer is read to the end, for the router to draw; or it breaks off. */
      over: (whole = true) => {
        world.actions -= 1;
        reread.answered(askedAt, whole);
        for (const run of world.acting.splice(0)) run();
      },
    };
  };

  it("holds all a re-read sent before it was for: that one is not drawn, nor asked for again", async () => {
    const { reread, asked, drawn, world } = setUp();
    unasked(reread.ask);
    await vi.advanceTimersByTimeAsync(300);
    const action = send(reread, world);
    await asked[0]!.answer();
    expect(drawn, "the router would hold it back behind the action").toEqual([]);
    await action.begins();
    action.over();
    expect(drawn).toEqual([]);
    reread.next();
    expect(asked).toHaveLength(1);
  });

  it("may be older than what was asked for while it was on its way: that is asked for again", async () => {
    const { reread, asked, drawn, world } = setUp();
    const action = send(reread, world);
    await vi.advanceTimersByTimeAsync(300);
    // Somebody else's change, after this person's own had been read.
    unasked(reread.ask);
    await action.begins();
    action.over();
    expect(asked[0]!.signal.aborted, "it may be older than what is on show now").toBe(true);
    expect(asked).toHaveLength(2);
    await asked[1]!.answer();
    expect(drawn).toEqual(["given"]);
  });

  it("nor is it lost when its answer was here first, or it still waited its turn", async () => {
    const { reread, asked, drawn, world } = setUp();
    const action = send(reread, world);
    await vi.advanceTimersByTimeAsync(300);
    unasked(reread.ask);
    await asked[0]!.answer();
    await action.begins();
    action.over();
    expect(asked).toHaveLength(2);

    const next = send(reread, world);
    await vi.advanceTimersByTimeAsync(300);
    unasked(reread.ask);
    expect(asked, "one on its way is let finish first").toHaveLength(2);
    await next.begins();
    next.over();
    expect(asked).toHaveLength(3);
    await asked[2]!.answer();
    expect(drawn).toEqual(["given"]);
  });

  it("leaves one asked for after its answer came in alone: a form that refreshes too", async () => {
    const { reread, asked, drawn, world } = setUp();
    const action = send(reread, world);
    await action.begins();
    reread.ask();
    action.over();
    expect(asked[0]!.signal.aborted).toBe(false);
    await asked[0]!.answer();
    expect(drawn).toEqual(["given"]);
    expect(asked, "one request, as before").toHaveLength(1);
  });

  it("one whose answer breaks off is made up for, but not over what is still typed", async () => {
    const { reread, asked, drawn, world } = setUp();
    unasked(reread.ask);
    const action = send(reread, world);
    await action.begins();
    // The form stays open, with what was typed: the change may have been made or not.
    world.waits = true;
    action.over(false);
    expect(asked[0]!.signal.aborted, "asked for before it").toBe(true);
    await vi.advanceTimersByTimeAsync(REREAD_WAIT_MS * 3);
    expect(asked).toHaveLength(1);
    world.waits = false;
    await vi.advanceTimersByTimeAsync(REREAD_WAIT_MS);
    expect(asked).toHaveLength(2);
    await asked[1]!.answer();
    expect(drawn).toEqual(["given"]);
  });

  it("an answer that waits for the router behind it is out of date, and never given", async () => {
    const { reread, asked, world } = setUp();
    world.routerBusy = true;
    unasked(reread.ask);
    await asked[0]!.answer();
    // The router had one more action to send first, and turns to the refresh after its answer.
    const action = send(reread, world);
    await action.begins();
    expect(reread.take("/today")).toBeNull();
  });
});

describe("somebody else's changes (`unasked`)", () => {
  it("let the one on its way finish, then ask once more", async () => {
    const { reread, asked, drawn, world } = setUp();
    unasked(reread.ask);
    await vi.advanceTimersByTimeAsync(REREAD_SAME_MOMENT_MS);
    unasked(reread.ask);
    unasked(reread.ask);
    expect(asked).toHaveLength(1);
    expect(world.forgot).toBe(0);
    await asked[0]!.answer();
    expect(drawn).toEqual(["given"]);
    unasked(reread.ask);
    expect(asked).toHaveLength(1);
    reread.drawn();
    expect(asked, "for what came meanwhile").toHaveLength(2);
    await asked[1]!.answer();
    reread.drawn();
    expect(asked).toHaveLength(2);
  });

  it("two in the same moment are one", async () => {
    const { reread, asked } = setUp();
    unasked(reread.ask);
    unasked(reread.ask);
    await asked[0]!.answer();
    reread.drawn();
    expect(asked).toHaveLength(1);
  });

  it("one lost while the phone slept does not stand in the way", () => {
    const { reread, asked } = setUp();
    unasked(reread.ask);
    // The phone's timers stood still too: only the clock went on.
    vi.setSystemTime(systemClock().getTime() + REREAD_GIVE_UP_MS);
    unasked(reread.ask);
    expect(asked).toHaveLength(2);
    expect(asked[0]!.signal.aborted).toBe(true);
  });

  it("a change made here after one still asks at once", () => {
    const { reread, asked } = setUp();
    unasked(reread.ask);
    reread.ask();
    expect(asked).toHaveLength(2);
  });
});

describe("what counts as a screen", () => {
  it("knows a fault of the server's from what Next throws to steer", () => {
    expect(holdsFault('0:{"f":[]}\n1a:E{"digest":"3207834598"}\n')).toBe(true);
    expect(holdsFault('1a:E{"digest":"NEXT_HTTP_ERROR_FALLBACK;404"}\n')).toBe(false);
    expect(holdsFault('1a:E{"digest":"NEXT_REDIRECT;replace;/forbidden;307;"}\n')).toBe(false);
    // Words on the screen are never at the start of a row.
    expect(holdsFault('3:["$","p",null,{"children":"5:E{\\"digest\\":\\"1\\"}"}]\n')).toBe(false);
  });

  it("takes only a whole answer of the app's", async () => {
    const body = async (response: Response) =>
      isScreen(response, await response.clone().arrayBuffer());
    expect(await body(screen())).toBe(true);
    expect(await body(screen("", { status: 500 }))).toBe(false);
    expect(await body(new Response("<html>", { headers: { "content-type": "text/html" } }))).toBe(
      false,
    );
  });
});
