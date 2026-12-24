/**
 * The screen read again without standing in anybody's way (v7.1, ARCHITECTURE §14.2 i).
 *
 * `router.refresh()` puts a new state in the router at once, whose shared parts are promises for the
 * answer, and every move after it is worked out from that state. So until the answer was in, a tapped
 * link showed nothing and a back kept the old screen: on a weak signal the app stood still for as long as
 * a re-read took that nobody had asked for. And when that request failed, Next loaded the whole page
 * again, or the offline page: place and typed words gone, though MaxOff never reloads by itself.
 *
 * **The answer comes first.** The app asks for the screen itself, as the router would (the whole tree,
 * from its root), and reads it to its last byte. Only then does the router refresh, and its request is
 * given that answer (`take`, by `NavProgress`'s fetch): it waits for milliseconds whatever the signal, and
 * the server is asked once, as before. In between nothing is pending: every tap and back goes at once.
 *
 * - **A move to another screen goes first:** the request is dropped, and the screen reached is read again
 *   once it is there, its own answer in to the last byte (its shared parts, the counts, are what a move
 *   itself does not fetch), unless only the screen that was left showed what had changed.
 * - **No answer, half of one, or one that holds a fault of the server's:** nothing changes on screen. It is
 *   asked for again a little later, and as soon as the signal is back. One that keeps coming is waited for,
 *   however slow the line.
 * - **After a change made here** (every `router.refresh()`, unless `unasked`) an answer asked for before it
 *   is out of date and never drawn: a row just approved must not come back for a moment.
 * - **Never over something typed and not saved,** an approval that can still be undone, or "You're signed
 *   out" (`waits`): its callers look before they ask, and one asked for again by itself, or drawn seconds
 *   after it was asked for, looks once more.
 * - **An action's answer that draws the screen again** holds all that any re-read sent before the action was
 *   for. One sent while it was on its way may be older than it or newer: never drawn, and asked for again.
 *   One that changed something and is never drawn (it broke off, the person had gone back) is made up for.
 *
 * `NavProgress` puts it in the place of the router's `refresh`, so every caller has it.
 */

/** After this long without a sign of an answer it is given up, and asked for again later. */
export const REREAD_GIVE_UP_MS = 30_000;
/** Two that nobody asked for in the same moment (Back to a list read since) are one. */
export const REREAD_SAME_MOMENT_MS = 100;
/** After a failure it is asked for again after these, the last one from then on. */
export const REREAD_AGAIN_MS = [5_000, 15_000, 30_000, 60_000] as const;
/** While the screen must be left alone (`waits`), it looks again this much later, as a live change does. */
export const REREAD_WAIT_MS = 2_000;

/** What the router sends for a refresh: the root is to be fetched again, and so all beneath it. */
export const REREAD_HEADERS = {
  rsc: "1",
  "next-router-state-tree": encodeURIComponent(JSON.stringify(["", {}, null, "refetch"])),
} as const;

/**
 * The mark Next puts on the address of such a request, made from the headers above. The server makes it
 * too and sends a request without it on to the right one: a trip more, each time. `next-reread.test.ts`
 * makes it again with Next's own function.
 */
const REREAD_MARK = "7h4hBxM0R4J5OFVf";

/** Where the screen at `address` (path and query) is asked for again. Pure. */
export function rereadAddress(address: string): string {
  return `${address}${address.includes("?") ? "&" : "?"}_rsc=${REREAD_MARK}`;
}

/**
 * A screen's address (path and query) as a request of the router's has it: without Next's mark, the rest
 * letter for letter, as `location` has it too. `URLSearchParams` writes some of it anew (a comma as `%2C`),
 * and what is on screen then looks like another screen. Pure.
 */
export function addressOf(url: URL): string {
  const query = url.search
    .slice(1)
    .split("&")
    .filter((part) => part !== "" && part.split("=", 1)[0] !== "_rsc")
    .join("&");
  return url.pathname + (query === "" ? "" : `?${query}`);
}

export interface RereadEnv {
  /** The address on screen: path and query. */
  address: () => string;
  now: () => number;
  /**
   * A move to another screen that is not over, or null: since when, and whether it is there but for the
   * screen's own answer (`next` tells when it is over).
   */
  move: () => { since: number; there: boolean } | null;
  /** Sends the request (`rereadAddress`, `REREAD_HEADERS`), past the router. */
  ask: (address: string, signal: AbortSignal) => Promise<Response>;
  /** The router's own refresh; its request is given the answer in hand (`take`). */
  refresh: () => void;
  /** Runs once no action's answer is on its way: the router would hold a refresh back behind it. */
  afterActions: (run: () => void) => void;
  /** Makes the router fetch anew every screen it still has in store. */
  forgetScreens: () => void;
  /**
   * What was asked for `address` has ended without an answer: none came, or the person has gone on (pull
   * to refresh stops turning).
   */
  ended: (address: string, how: "failed" | "dropped") => void;
  /** The screen must be left alone for now (`refresh-on-return.ts` and `live-rules.ts` wait for the same). */
  waits: () => boolean;
  /** The app is on show, not in the background. */
  onShow: () => boolean;
  /** Runs once after `ms`; returns what calls it off. */
  later: (ms: number, run: () => void) => () => void;
}

/** What a re-read is for: the counts too, which every screen shows, or what one screen (its path) shows alone. */
type For = "app" | `/${string}`;

interface Sent {
  address: string;
  askedAt: number;
  /** The last sign of its answer. */
  heardAt: number;
  control: AbortController;
  /** For a change made here, or a pull: sent and drawn at once, as the router's own refresh was. */
  own: boolean;
  what: For;
}

interface InHand {
  address: string;
  askedAt: number;
  landedAt: number;
  /** The router has asked for it, and will draw it next. */
  taken: boolean;
  answer: Response;
  body: ArrayBuffer;
}

let quietly: "app" | "here" | null = null;

/**
 * A re-read after no change of this person's own (coming back to the app, somebody else's change, a
 * timer): `refresh` calls `router.refresh()` inside. One on its way is let finish and drawn before the next is
 * sent, so that on a weak signal a busy morning's changes never keep putting it off. **`"here"`:** only this
 * screen shows what changed, so it is dropped with the screen: the next one is not read again for it.
 */
export function unasked(refresh: () => void, reach: "app" | "here" = "app"): void {
  quietly = reach;
  try {
    refresh();
  } finally {
    quietly = null;
  }
}

/**
 * Whether an answer holds a fault of the server's (a database that did not answer in time): drawn, it put
 * the error screen in the page's place. What Next throws to steer (not found, not allowed) is no fault.
 */
export function holdsFault(answer: string): boolean {
  return /^[0-9a-f]+:E\{"digest":"(?!NEXT_)/m.test(answer);
}

/** Whether a request of the router's is a refresh: for the whole screen, from its root. Pure. */
export function asksForAll(headers: Headers): boolean {
  try {
    const tree: unknown = JSON.parse(
      decodeURIComponent(headers.get("next-router-state-tree") ?? ""),
    );
    return Array.isArray(tree) && tree[3] === "refetch";
  } catch {
    return false;
  }
}

/** Whether the answer is a whole screen the router can draw. Pure. */
export function isScreen(answer: Response, body: ArrayBuffer): boolean {
  if (!answer.ok) return false;
  if (!(answer.headers.get("content-type") ?? "").startsWith("text/x-component")) return false;
  return !holdsFault(new TextDecoder().decode(body));
}

/** The whole answer, to its last byte; `heard` is told of every part of it. */
async function readWhole(answer: Response, heard: () => void): Promise<ArrayBuffer> {
  const parts: BlobPart[] = [];
  const reader = answer.body?.getReader();
  for (let part = await reader?.read(); part && !part.done; part = await reader?.read()) {
    parts.push(part.value);
    heard();
  }
  return new Blob(parts).arrayBuffer();
}

export interface Reread {
  /** In the place of the router's `refresh`. */
  ask: () => void;
  /**
   * The answer in hand, for the router's own refresh (`asksForAll`) of the same screen; or null: the router
   * had an action to send first, whose answer is newer, and asks by itself.
   */
  take: (address: string) => { answer: Response; askedAt: number } | null;
  /** The router has drawn: the answer in hand is used, once the router had taken it. */
  drawn: () => void;
  /**
   * A move to another screen begins: it has the line to itself. An answer in hand is the router's already,
   * and what it draws next is worked out from it.
   */
  moving: () => void;
  /** What stood in its way is over (a move, there or called off): one that is wanted goes. */
  next: () => void;
  /** The signal is back, or the app is: one that failed, or waits, goes now. */
  signalBack: () => void;
  /** Something was changed here: a `router.refresh()` says so, or an action's answer that has just come in. */
  changed: () => void;
  /**
   * That answer (`changed`), to an action sent at `askedAt`, is over: the router draws the screen with the
   * whole of it, or it broke off and never will.
   */
  answered: (askedAt: number, whole: boolean) => void;
  /**
   * The router asks for the whole screen by itself. What is wanted stays so until that is over (`next`): it
   * may draw only the parts it lacked (a back to an address written by hand).
   */
  aside: () => void;
  /** The app has gone: nothing is wanted any more. */
  stop: () => void;
}

/** A function and no class: what it keeps to itself is then short in the page's script too (`pnpm budget`). */
export function createReread(env: RereadEnv): Reread {
  /** What the screen is to be read again for, until it has been. */
  let wanted: For | null = null;
  let sent: Sent | null = null;
  let hand: InHand | null = null;
  /** An answer asked for before this is out of date: something was changed here since. */
  let changedAt = 0;
  let failures = 0;
  let callOff = () => {};

  const screen = () => env.address().split("?", 1)[0] as For;

  /** Nothing is on its way, or in hand for the router to take. */
  const free = () =>
    sent === null && (hand === null || env.now() - hand.landedAt >= REREAD_GIVE_UP_MS);

  /** Asked for once more. One for the whole app stays so. */
  function want(what: For): void {
    if (wanted !== "app") wanted = what;
  }

  function letGo(): void {
    callOff();
    sent?.control.abort();
    sent = null;
  }

  /** Lets go of what is on its way for good, and tells whoever waits for it. */
  function drop(): void {
    const was = sent;
    letGo();
    if (was) env.ended(was.address, "dropped");
  }

  /** Lets go of it for now. */
  function putOff(): void {
    if (sent) want(sent.what);
    drop();
  }

  function next(): void {
    if (wanted && free()) send();
  }

  /** Asks again after `ms`; out of sight it waits for the app to be back (`signalBack`). */
  function again(ms: number): void {
    callOff = env.later(ms, () => {
      if (env.onShow()) send();
    });
  }

  function send(own = false): void {
    letGo();
    const what = wanted ?? "app";
    const move = env.move();
    // A person's own ask (Retry, a pull, a save) never waits for a screen that does not come.
    const left = move && !(own && move.there) ? move.since + REREAD_GIVE_UP_MS - env.now() : 0;
    if (left > 0) {
      again(left);
      return;
    }
    if (!own && env.waits()) {
      again(REREAD_WAIT_MS);
      return;
    }
    // What is asked for from here on is asked for again: this answer may not hold it.
    wanted = null;
    if (move && !move.there) {
      // As good as lost: the router's own refresh asks for the screen it is heading for.
      env.refresh();
      return;
    }
    if (what !== "app" && what !== screen()) return;
    const now = env.now();
    const mine: Sent = {
      address: env.address(),
      askedAt: now,
      heardAt: now,
      control: new AbortController(),
      own,
      what,
    };
    sent = mine;
    let giveUp = () => {};
    const heard = () => {
      mine.heardAt = env.now();
      giveUp();
      giveUp = env.later(REREAD_GIVE_UP_MS, () => mine.control.abort());
    };
    heard();
    const whole = async () => {
      const answer = await env.ask(mine.address, mine.control.signal);
      heard();
      return { answer, body: await readWhole(answer, heard) };
    };
    void whole()
      .catch(() => null)
      .then((come) => {
        giveUp();
        if (sent !== mine) return;
        if (come === null || !isScreen(come.answer, come.body)) failed(mine);
        else env.afterActions(() => landed(mine, come));
      });
  }

  /** The whole answer is here and the router is free: it refreshes, and is given it. */
  function landed(mine: Sent, come: { answer: Response; body: ArrayBuffer }): void {
    if (sent !== mine) return;
    sent = null;
    failures = 0;
    const { address, askedAt, own } = mine;
    if (!own && env.waits()) {
      want(mine.what);
      again(REREAD_WAIT_MS);
      return;
    }
    // A view of the screen has another address by now, and the router asks for that one.
    if (env.address() !== address) {
      env.ended(address, "dropped");
      want(mine.what);
      send(own);
      return;
    }
    hand = { address, askedAt, landedAt: env.now(), taken: false, ...come };
    env.refresh();
  }

  function failed(mine: Sent): void {
    sent = null;
    env.ended(mine.address, "failed");
    want(mine.what);
    again(REREAD_AGAIN_MS[Math.min(failures, REREAD_AGAIN_MS.length - 1)] ?? 0);
    failures += 1;
  }

  function changed(): void {
    changedAt = env.now();
  }

  return {
    ask() {
      const now = env.now();
      if (quietly && sent && now - sent.askedAt < REREAD_SAME_MOMENT_MS) {
        // The one just sent stands for both.
        if (quietly === "app") sent.what = "app";
        return;
      }
      want(quietly === "here" ? screen() : "app");
      failures = 0;
      if (!quietly) {
        changed();
        env.forgetScreens();
        send(true);
        return;
      }
      // One on its way is let finish first (`landed`, `drawn`), unless it was lost while the app slept.
      if (free() || (sent && now - sent.heardAt >= REREAD_GIVE_UP_MS)) send();
    },
    take(address) {
      if (hand?.address !== address || hand.askedAt < changedAt) return null;
      hand.taken = true;
      const { status, headers, url, redirected } = hand.answer;
      const answer = new Response(hand.body, { status, headers });
      // What the router reads off an answer, and one made by hand has not.
      Object.defineProperties(answer, { url: { value: url }, redirected: { value: redirected } });
      return { answer, askedAt: hand.askedAt };
    },
    drawn() {
      if (!hand?.taken) return;
      hand = null;
      next();
    },
    moving: putOff,
    next,
    signalBack() {
      if (env.onShow()) next();
    },
    changed,
    answered(askedAt, whole) {
      if (!whole) want("app");
      if (sent && sent.askedAt < changedAt) {
        if (sent.askedAt >= askedAt) want(sent.what);
        drop();
      }
      next();
    },
    aside() {
      putOff();
      hand = null;
    },
    stop() {
      drop();
      wanted = null;
    },
  };
}
