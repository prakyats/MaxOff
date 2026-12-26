import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Result } from "@/core/errors/result";
import type * as Upload from "@/core/upload";
import type { SendChunk } from "@/core/upload";
import { anySending, stopAllSending } from "@/core/upload/sending";
import { signedOutShown } from "@/core/ui/connection/app-updated";

/**
 * The card's own store and engine on a MaxOff and a Google kept in memory (`handin_file_start` and its
 * neighbours, a resumable session): what a person's taps and a bad line really end in. The browser tests
 * walk the same on the real database.
 */
type Row = {
  id: string;
  name: string;
  size: number;
  state: "uploading" | "done" | "failed" | "left_out";
  reason: string | null;
  session: string | null;
};
type Body = {
  viewerId: string;
  name: string;
  size: number;
  fileId?: string;
  askedMsAgo?: number;
  sessionGone?: boolean;
  reason?: string;
};

const world = {
  rows: [] as Row[],
  /** The bytes Google has of each session; gone once it was cancelled. */
  sessions: new Map<string, number>(),
  /** Every chunk waits for this, so files stay on their way. */
  line: Promise.resolve(),
  /** MaxOff's answer to a start waits for this. */
  answers: Promise.resolve(),
  down: false,
  /** Google takes no new file for a moment. */
  busy: false,
  damaged: false,
  /** The person's session has ended. */
  signedOut: false,
  /** Who is signed in here. */
  who: "rohan",
  /** MaxOff can't be reached for the end of a file, good or bad. */
  noEnds: false,
  /** Calls to this address never get an answer: only whoever gives them up hears of it. */
  hangs: null as string | null,
  hashed: 0,
  cancelled: 499,
  /** MaxOff's next answer about this file is lost on the way. */
  lost: null as string | null,
  /** Starts asked for. */
  starts: 0,
  next: 0,
};

const row = (name: string) => world.rows.findLast((one) => one.name === name)!;
const ok = (data: unknown): Result<unknown> => ({ ok: true, data });

function leaveOut(name: string): void {
  const left = row(name);
  left.state = "left_out";
  if (left.session) world.sessions.delete(left.session);
  left.session = null;
}

function answerStart(body: Body): Result<unknown> {
  world.starts += 1;
  if (world.rows.find((one) => one.id === body.fileId)?.state === "left_out")
    return ok({ kind: "refused", refused: "left_out" });
  const like = world.rows.filter((one) => one.name === body.name && one.size === body.size);
  if (body.askedMsAgo !== undefined && like.at(-1)?.state === "left_out")
    return ok({ kind: "refused", refused: "left_out" });
  const done = like.find((one) => one.state === "done");
  if (done) return ok({ kind: "already_added", fileId: done.id, version: 1 });
  let file = like.findLast((one) => one.state === "uploading" || one.state === "failed");
  if (file) {
    file.state = "uploading";
    file.reason = null;
    if (file.session && !body.sessionGone)
      return ok({
        kind: "open",
        fileId: file.id,
        sessionUrl: file.session,
        resumed: true,
        version: 1,
      });
  } else {
    if (world.rows.filter((one) => one.state === "uploading").length >= 6)
      return ok({ kind: "refused", refused: "limit" });
    world.next += 1;
    file = {
      id: `file-${world.next}`,
      name: body.name,
      size: body.size,
      state: "uploading",
      reason: null,
      session: null,
    };
    world.rows.push(file);
  }
  if (world.busy) return ok({ kind: "wait", fileId: file.id, reason: "busy", version: 1 });
  world.next += 1;
  file.session = `https://google/${world.next}`;
  world.sessions.set(file.session, 0);
  return ok({
    kind: "open",
    fileId: file.id,
    sessionUrl: file.session,
    resumed: false,
    version: 1,
  });
}

vi.mock("@/core/http/background", () => ({
  postInBackground: async (
    path: string,
    body: Body,
    { giveUpMs }: { giveUpMs?: number } = {},
  ): Promise<Result<unknown>> => {
    await Promise.resolve();
    if (path === world.hangs)
      return new Promise((answer) => {
        if (giveUpMs !== undefined)
          setTimeout(
            () => answer({ ok: false, error: { code: "INTERNAL", message: "" } }),
            giveUpMs,
          );
      });
    if (world.signedOut) return { ok: false, error: { code: "UNAUTHENTICATED", message: "" } };
    if (body.viewerId !== world.who) return { ok: false, error: { code: "CONFLICT", message: "" } };
    if (world.noEnds && ["/api/handin/finish", "/api/handin/fail"].includes(path))
      return { ok: false, error: { code: "INTERNAL", message: "" } };
    if (path === "/api/handin/start") {
      const answer = answerStart(body);
      await world.answers;
      if (body.name === world.lost) {
        world.lost = null;
        return { ok: false, error: { code: "INTERNAL", message: "" } };
      }
      return answer;
    }
    const file = world.rows.find((one) => one.id === body.fileId);
    if (path === "/api/handin/finish" && file?.state === "uploading") {
      file.state = world.damaged ? "failed" : "done";
      file.reason = world.damaged ? "damaged" : null;
      file.session = null;
    }
    if (path === "/api/handin/finish")
      return ok({ state: file?.state === "done" ? "done" : "failed" });
    if (path === "/api/handin/fail" && file?.state === "uploading") {
      file.state = "failed";
      file.reason = body.reason ?? null;
    }
    if (path === "/api/handin/leave-out" && file) leaveOut(file.name);
    return ok(null);
  },
}));

const google: SendChunk = async (url, { contentRange, signal }) => {
  await Promise.race([
    world.line,
    new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("abort")))),
  ]);
  if (world.down) return new Response(null, { status: 503 });
  const has = world.sessions.get(url);
  if (has === undefined) return new Response(null, { status: world.cancelled });
  const last = /^bytes \d+-(\d+)\//.exec(contentRange)?.[1];
  const now = last === undefined ? has : Number(last) + 1;
  world.sessions.set(url, now);
  const size = Number(contentRange.split("/")[1]);
  return now >= size
    ? Response.json({ id: `drive-${url.split("/").at(-1)}` })
    : new Response(null, {
        status: 308,
        headers: now > 0 ? { range: `bytes=0-${now - 1}` } : {},
      });
};
vi.mock("@/core/upload", async (original) => ({
  ...(await original<typeof Upload>()),
  xhrSendChunk: (...args: Parameters<SendChunk>) => google(...args),
  createFileHasher: () => async () => {
    world.hashed += 1;
    return "0".repeat(32);
  },
}));

const { addFiles, addingFor, dropUnknown, sendAgain, settleLeaving, stopSending } =
  await import("../components/adding");
const { uploadRows } = await import("../domain/rows");
// It loads after the page there; here it is ready, so no test waits for the import.
await import("../components/adding-engine");
type Whose = Parameters<typeof addingFor>[0];

/** Turns the event loop until `cond`, moving the clock `stepMs` each turn. */
async function until(what: string, cond: () => boolean, stepMs = 0): Promise<void> {
  for (let turn = 0; turn < 600; turn += 1) {
    if (cond()) return;
    await new Promise((resolve) => setImmediate(resolve));
    if (stepMs > 0) await vi.advanceTimersByTimeAsync(stepMs);
  }
  throw new Error(`never: ${what}`);
}
/** Chunks (or MaxOff's answers to a start) wait from now until what it gives back is called. */
function hold(what: "line" | "answers" = "line"): () => void {
  let go: () => void = () => undefined;
  world[what] = new Promise((resolve) => (go = resolve));
  return go;
}

const photo = (name: string) => new File(["abc"], name);
const nothing = { inDrive: new Set<string>(), out: new Set<string>() };
let task = 0;
let whose: Whose;
const adding = () => addingFor(whose);
const shown = () =>
  uploadRows({
    listed: [],
    sending: adding().files.values(),
    leaving: adding().leaving,
    open: true,
  });
const status = (name: string) => shown().find((one) => one.name === name)?.status ?? null;
const keyOf = (name: string) => shown().find((one) => one.name === name)!.key;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  Object.assign(world, {
    rows: [],
    sessions: new Map(),
    line: Promise.resolve(),
    answers: Promise.resolve(),
    down: false,
    busy: false,
    damaged: false,
    signedOut: false,
    who: "rohan",
    noEnds: false,
    hangs: null,
    lost: null,
    hashed: 0,
    cancelled: 499,
  });
  task += 1;
  whose = { taskId: `sending-${task}`, version: 1, viewerId: "rohan", onBehalfOf: null };
});
afterEach(() => vi.useRealTimers());

describe("sending files to a task", () => {
  it("✕ on one of twelve: the next ones wait for their turn, and every other file gets in", async () => {
    const go = hold();
    const names = Array.from({ length: 12 }, (_, index) => `IMG_${index + 1}.jpg`);
    addFiles(adding(), names.map(photo), nothing);
    await until("six on their way", () => world.rows.length === 6);
    await until("the first ones are known", () =>
      shown().every((one, at) => at > 5 || one.id !== null || one.status === "waiting"),
    );

    // The next file asks at once, and MaxOff still counts the one just left out.
    stopSending(adding(), keyOf("IMG_2.jpg"));
    for (let turn = 0; turn < 30; turn += 1) await new Promise((resolve) => setImmediate(resolve));
    expect(shown().map((one) => one.status)).not.toContain("not_added");
    leaveOut("IMG_2.jpg");
    go();
    await until("all in", () => shown().every((one) => one.status === "in"), 500);
    expect(shown()).toHaveLength(11);
    expect(world.rows.filter((one) => one.state === "done")).toHaveLength(11);
  });

  it("✕ before MaxOff's answer came: the ones behind it get in all the same", async () => {
    const go = hold();
    const answer = hold("answers");
    const names = Array.from({ length: 9 }, (_, index) => `A_${index + 1}.jpg`);
    addFiles(adding(), names.map(photo), nothing);
    await until("six asked for", () => world.rows.length === 6);
    dropUnknown(adding(), keyOf("A_1.jpg"));
    answer();
    go();
    await until("all in", () => shown().every((one) => one.status === "in"), 500);
    expect(shown()).toHaveLength(8);
    expect(world.rows.filter((one) => one.state === "done")).toHaveLength(8);
    expect(row("A_1.jpg").state).toBe("left_out");
  });

  it("✕ while MaxOff is saying that six are on their way: it doesn't come back once there is room", async () => {
    // Another device of theirs sends six.
    const theirs = ["1", "2", "3", "4", "5", "6"].map((name) => ({
      id: `other-${name}`,
      name,
      size: 9,
      state: "uploading" as Row["state"],
      reason: null,
      session: null,
    }));
    world.rows.push(...theirs);
    const answer = hold("answers");
    addFiles(adding(), [photo("no.jpg")], nothing);
    for (let turn = 0; turn < 10; turn += 1) await new Promise((resolve) => setImmediate(resolve));
    dropUnknown(adding(), keyOf("no.jpg"));
    answer();
    for (const one of theirs) one.state = "done";
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(shown()).toEqual([]);
    expect(world.rows.map((one) => one.name)).not.toContain("no.jpg");
  });

  it("✕ on a waiting file just as Google says it is still busy: it stays left out", async () => {
    world.busy = true;
    addFiles(adding(), [photo("reel.mp4")], nothing);
    await until("Google's pause", () => adding().view.hold === "busy");
    // It asks again by itself; ✕ comes before the answer.
    const answer = hold("answers");
    const asked = world.starts;
    await until("asked again", () => world.starts > asked, 5000);
    stopSending(adding(), keyOf("reel.mp4"));
    leaveOut("reel.mp4");
    answer();
    world.busy = false;
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(world.rows.map((one) => one.state)).toEqual(["left_out"]);
    expect(shown()).toEqual([]);
  });

  it("twenty photos while Google is busy: all of them get in once it isn't, and none turns red", async () => {
    world.busy = true;
    const names = Array.from({ length: 20 }, (_, index) => `B_${index + 1}.jpg`);
    addFiles(adding(), names.map(photo), nothing);
    await until("Google's pause", () => adding().view.hold === "busy");
    expect(new Set(shown().map((one) => one.status))).toEqual(new Set(["waiting"]));
    world.busy = false;
    await until(
      "all in",
      () => {
        expect(shown().map((one) => one.status)).not.toContain("not_added");
        return shown().every((one) => one.status === "in");
      },
      1000,
    );
    expect(world.rows.filter((one) => one.state === "done")).toHaveLength(20);
  });

  it("a file sent again after it failed: MaxOff has it as on its way, so Mark done waits for it", async () => {
    world.down = true;
    addFiles(adding(), [photo("reel.mp4")], nothing);
    await until("given up", () => status("reel.mp4") === "failed", 1000);
    await until("MaxOff knows", () => row("reel.mp4").state === "failed", 100);

    world.down = false;
    const go = hold();
    sendAgain(adding(), [keyOf("reel.mp4")]);
    await until("on its way", () => row("reel.mp4").state === "uploading");
    go();
    await until("in", () => row("reel.mp4").state === "done");
    expect(status("reel.mp4")).toBe("in");
    expect(world.rows).toHaveLength(1);
    // Read once, however often it is sent: a big video takes a while.
    expect(world.hashed).toBe(1);
  });

  it.each(["Try again", "picked again"])(
    "%s while MaxOff still can't be told that it failed: the old failure doesn't arrive afterwards",
    async (how) => {
      world.down = true;
      world.noEnds = true;
      addFiles(adding(), [photo("reel.mp4")], nothing);
      await until("given up", () => status("reel.mp4") === "failed", 1000);
      expect(row("reel.mp4").state).toBe("uploading");

      // The line is back: the file goes on, and what is still owed gets through too.
      world.down = false;
      const go = hold();
      if (how === "Try again") sendAgain(adding(), [keyOf("reel.mp4")]);
      else addFiles(adding(), [photo("reel.mp4")], nothing);
      world.noEnds = false;
      const seen = new Set<string>();
      for (let turn = 0; turn < 60; turn += 1) {
        await vi.advanceTimersByTimeAsync(1000);
        seen.add(row("reel.mp4").state);
      }
      expect([...seen]).toEqual(["uploading"]);
      go();
      await until("in", () => status("reel.mp4") === "in", 100);
    },
  );

  it("Google has it but MaxOff hasn't answered: it says Finishing…, and closing MaxOff is still asked about", async () => {
    world.noEnds = true;
    const asked = world.starts;
    addFiles(adding(), [photo("reel.mp4")], nothing);
    await until("Google has it", () => status("reel.mp4") === "finishing");
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect([status("reel.mp4"), anySending()]).toEqual(["finishing", true]);
    // Picked again meanwhile: it is on its way already.
    expect(addFiles(adding(), [photo("reel.mp4")], nothing)).toEqual([]);
    expect(world.starts).toBe(asked + 1);

    world.noEnds = false;
    await until("in", () => status("reel.mp4") === "in", 1000);
    expect([row("reel.mp4").state, anySending()]).toEqual(["done", false]);
  });

  it.each(["progress", "start", "finish"])(
    "a call that never gets an answer (%s) is given up and doesn't keep the file waiting for good",
    async (which) => {
      world.hangs = `/api/handin/${which}`;
      // Two pieces, so there is something to report on the way.
      const big = new File([new Uint8Array(9 * 1024 * 1024)], "reel.mp4");
      addFiles(adding(), [big], nothing);
      if (which !== "progress") {
        await vi.advanceTimersByTimeAsync(10_000);
        world.hangs = null;
      }
      await vi.advanceTimersByTimeAsync(60_000);
      await until("in", () => status("reel.mp4") === "in", 1000);
      expect(row("reel.mp4").state).toBe("done");
    },
  );

  it("MaxOff finds it damaged: it never reads In Drive", async () => {
    world.damaged = true;
    const seen = new Set<string | null>();
    adding().listeners.add(() => seen.add(status("clip.mp4")));
    addFiles(adding(), [photo("clip.mp4")], nothing);
    await until("said", () => status("clip.mp4") === "failed");
    expect(seen).not.toContain("in");
    expect(anySending()).toBe(false);
  });

  it("somebody else signs in here meanwhile: nothing goes under their name, and it goes on for its own person", async () => {
    const go = hold();
    const names = Array.from({ length: 9 }, (_, index) => `C_${index + 1}.jpg`);
    addFiles(adding(), names.map(photo), nothing);
    await until("six on their way", () => world.rows.length === 6);
    world.who = "asha";
    go();
    await vi.advanceTimersByTimeAsync(20 * 60_000);
    expect(world.rows.map((one) => one.state)).toEqual(Array(6).fill("uploading"));
    // Nobody is signed out, so nobody is told so.
    expect(signedOutShown()).toBe(false);

    world.who = "rohan";
    const failed = () => shown().filter((one) => one.status === "failed");
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    sendAgain(
      adding(),
      failed().map((one) => one.key),
    );
    await until("all in", () => shown().every((one) => one.status === "in"), 1000);
    expect(world.rows.filter((one) => one.state === "done")).toHaveLength(9);
  });

  it("signing out stops them all; back again, the same files carry on", async () => {
    const go = hold();
    const names = Array.from({ length: 9 }, (_, index) => `D_${index + 1}.jpg`);
    addFiles(adding(), names.map(photo), nothing);
    await until("six on their way", () => world.rows.length === 6);
    stopAllSending();
    const asked = world.starts;
    go();
    await vi.advanceTimersByTimeAsync(20 * 60_000);
    expect(world.starts).toBe(asked);
    expect(anySending()).toBe(false);
    expect(world.rows.map((one) => one.state)).toEqual(Array(6).fill("uploading"));

    addFiles(adding(), names.map(photo), nothing);
    await until("all in", () => shown().every((one) => one.status === "in"), 500);
    expect(world.rows).toHaveLength(9);
  });

  it("one that goes on again by itself half a minute later is on its way in MaxOff too", async () => {
    world.down = true;
    addFiles(adding(), [photo("reel.mp4")], nothing);
    await until("MaxOff knows", () => world.rows[0]?.state === "failed", 1000);
    world.down = false;
    const go = hold();
    await until("on its way again", () => row("reel.mp4").state === "uploading", 1000);
    go();
    await until("in", () => row("reel.mp4").state === "done");
  });

  it("damaged on the way: picked again it is sent again, not called already in", async () => {
    world.damaged = true;
    addFiles(adding(), [photo("clip.mp4")], nothing);
    await until("damaged", () => world.rows[0]?.state === "failed");
    expect(row("clip.mp4").reason).toBe("damaged");
    world.damaged = false;

    const out = new Set([row("clip.mp4").id]);
    expect(addFiles(adding(), [photo("clip.mp4")], { inDrive: new Set(), out })).toEqual([]);
    await until("in", () => row("clip.mp4").state === "done");
    expect(world.rows).toHaveLength(1);
  });

  it.each([499, 404])(
    "left out by somebody else while it is sent: it stops, and isn't added again (Google says %i)",
    async (cancelled) => {
      world.cancelled = cancelled;
      const go = hold();
      addFiles(adding(), [photo("draft.mp4")], nothing);
      await until("on its way", () => adding().files.get(keyOf("draft.mp4"))?.id !== null);
      leaveOut("draft.mp4");
      go();
      await until("gone here", () => status("draft.mp4") === null, 100);
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(world.rows.map((one) => one.state)).toEqual(["left_out"]);
    },
  );

  it("left out by somebody else while it waits for Google: it isn't started again", async () => {
    world.busy = true;
    addFiles(adding(), [photo("draft.mp4"), photo("final.mp4")], nothing);
    await until("both wait", () =>
      shown().every((one) => one.id !== null && one.status === "waiting"),
    );
    leaveOut("draft.mp4");
    world.busy = false;
    await until("the other is in", () => status("final.mp4") === "in", 1000);
    await until("gone here", () => status("draft.mp4") === null, 1000);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(world.rows.map((one) => [one.name, one.state])).toEqual([
      ["draft.mp4", "left_out"],
      ["final.mp4", "done"],
    ]);
    // Picked again after all: a new file, on its way like any other.
    addFiles(adding(), [photo("draft.mp4")], nothing);
    await until("in", () => status("draft.mp4") === "in");
  });

  it("left out by somebody else, and MaxOff's answer about it was lost: it goes at once, never a new file", async () => {
    // Google takes nothing for now, so everything else waits without asking MaxOff.
    world.busy = true;
    world.lost = "draft.mp4";
    const go = hold("answers");
    addFiles(adding(), [photo("draft.mp4"), photo("final.mp4")], nothing);
    await until("MaxOff has both", () => world.rows.length === 2);
    leaveOut("draft.mp4");
    go();
    // Long before Google is asked again (30 seconds at the least).
    let waited = 0;
    await until(
      "gone here",
      () => {
        waited += 100;
        return status("draft.mp4") === null;
      },
      100,
    );
    expect(waited).toBeLessThan(20_000);
    world.busy = false;
    await until("the other is in", () => status("final.mp4") === "in", 1000);
    expect(world.rows.map((one) => [one.name, one.state])).toEqual([
      ["draft.mp4", "left_out"],
      ["final.mp4", "done"],
    ]);
  });

  it.each(["waits for Google", "is sent"])(
    "left out by somebody else while it %s: it stops as the page says so, and picked again it is a new file",
    async (how) => {
      const go = hold();
      world.busy = how === "waits for Google";
      addFiles(adding(), [photo("draft.mp4")], nothing);
      await until("MaxOff knows it", () => adding().files.get(keyOf("draft.mp4"))?.id !== null);
      const first = row("draft.mp4").id;
      leaveOut("draft.mp4");
      settleLeaving(adding(), [first]);
      expect(shown()).toEqual([]);
      expect(anySending()).toBe(false);

      addFiles(adding(), [photo("draft.mp4")], { inDrive: new Set(), out: new Set([first]) });
      world.busy = false;
      go();
      await until("in", () => status("draft.mp4") === "in", 1000);
      expect(world.rows.map((one) => one.state)).toEqual(["left_out", "done"]);
    },
  );

  it("picked again while MaxOff still answers for the one before: that answer changes nothing", async () => {
    world.busy = true;
    addFiles(adding(), [photo("draft.mp4")], nothing);
    await until("Google's pause", () => adding().view.hold === "busy");
    const first = row("draft.mp4").id;
    // It asks again by itself. Before the answer comes it is left out elsewhere, and picked again here.
    const answer = hold("answers");
    const asked = world.starts;
    await until("asked again", () => world.starts > asked, 5000);
    leaveOut("draft.mp4");
    settleLeaving(adding(), [first]);
    addFiles(adding(), [photo("draft.mp4")], nothing);
    world.busy = false;
    const ids: (string | null)[] = [];
    adding().listeners.add(() => ids.push(adding().files.get(keyOf("draft.mp4"))?.id ?? null));
    answer();
    await until("in", () => status("draft.mp4") === "in", 1000);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(ids).not.toContain(first);
    expect(world.rows.map((one) => one.state)).toEqual(["left_out", "done"]);
    expect(world.starts).toBe(asked + 2);
  });

  it("in Drive already, by a colleague a moment ago: the card is told which", async () => {
    world.rows.push({
      id: "theirs",
      name: "logo.png",
      size: 3,
      state: "done",
      reason: null,
      session: null,
    });
    const said: (string | undefined)[] = [];
    adding().settled.add((name) => said.push(name));
    addFiles(adding(), [photo("logo.png")], nothing);
    await until("told", () => said.length > 0);
    expect(said).toEqual(["logo.png"]);
    expect(status("logo.png")).toBeNull();
  });

  it("signed out meanwhile: the files wait, the notice says why, and they go on once the person is back", async () => {
    const go = hold();
    addFiles(adding(), [photo("a.jpg")], nothing);
    await until("on its way", () => adding().files.get(keyOf("a.jpg"))?.id !== null);
    world.signedOut = true;
    go();
    addFiles(adding(), [photo("b.jpg")], nothing);
    await until("said", () => signedOutShown());
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(shown().map((one) => one.status)).not.toContain("not_added");
    expect(world.rows.map((one) => one.state)).toEqual(["uploading"]);

    world.signedOut = false;
    const bothIn = () => world.rows.filter((one) => one.state === "done").length === 2;
    await until("both in", bothIn, 1000);
    expect(signedOutShown()).toBe(false);
  });

  it("the app around the card knows while files are on their way, and when they are all in", async () => {
    const go = hold();
    addFiles(adding(), [photo("a.jpg"), photo("b.jpg")], nothing);
    expect(anySending()).toBe(true);
    go();
    await until("in", () => shown().every((one) => one.status === "in"));
    expect(anySending()).toBe(false);
  });
});
