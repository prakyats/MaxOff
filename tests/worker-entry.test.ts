import { readFileSync } from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BODY_MAX_BYTES } from "../src/core/http/body-limit";
import { createEntry } from "../worker/entry.js";

/** What the Worker's entry does around OpenNext's handler (`worker/entry.js`). */
const APP = "https://app.maxoff.in";
const ORIGIN = "__NEXT_PRIVATE_ORIGIN";

type Entry = ReturnType<typeof createEntry>;
const ctx = () => {
  const running: Promise<unknown>[] = [];
  const context = { waitUntil: (work: Promise<unknown>) => void running.push(work) };
  return { context: context as never, done: () => Promise.all(running) };
};

let before: string | undefined;
beforeEach(() => {
  before = process.env[ORIGIN];
  delete process.env[ORIGIN];
});
afterEach(() => {
  if (before === undefined) delete process.env[ORIGIN];
  else process.env[ORIGIN] = before;
});

describe("the address Next passes a tap on at (v7.5)", () => {
  /**
   * OpenNext's handler as far as this goes: an isolate's first request sets the address, and Next
   * asks for another of its pages there (`failed to forward action response` in the logs when nobody
   * answers).
   */
  function isolate() {
    const passedOnTo: string[] = [];
    let first = true;
    const entry: Entry = createEntry({
      fetch: async (request: Request) => {
        const { origin, pathname } = new URL(request.url);
        if (first) process.env[ORIGIN] = origin;
        first = false;
        if (request.headers.has("next-action"))
          passedOnTo.push(`${process.env[ORIGIN]}${pathname}`);
        return new Response("{}");
      },
    });
    const env: Record<string, unknown> = { CANONICAL_HOST: "app.maxoff.in", CRON_SECRET: "s" };
    // The jobs ask the Worker itself, through its own binding.
    env.WORKER_SELF_REFERENCE = {
      fetch: (url: string, init: RequestInit) =>
        entry.fetch(new Request(url, init), env, ctx().context),
    };
    return {
      passedOnTo,
      job: async () => {
        const { context, done } = ctx();
        await entry.scheduled({ cron: "* * * * *" } as never, env, context);
        await done();
      },
      tap: () =>
        entry.fetch(
          new Request(`${APP}/today`, {
            method: "POST",
            headers: { "next-action": "abc", "content-length": "2" },
            body: "[]",
          }),
          env,
          ctx().context,
        ),
    };
  }

  it("is the person's own, also when the every-minute job was the isolate's first request", async () => {
    const { job, tap, passedOnTo } = isolate();
    await job();
    await tap();
    await job();
    await tap();
    expect(passedOnTo).toEqual([`${APP}/today`, `${APP}/today`]);
  });

  it("stays as it is when a person came first", async () => {
    const { job, tap, passedOnTo } = isolate();
    await tap();
    await job();
    await tap();
    expect(passedOnTo).toEqual([`${APP}/today`, `${APP}/today`]);
  });

  it("stands on what the two installed packages do: OpenNext sets it once, Next reads it", () => {
    const read = (file: string) => readFileSync(path.resolve("node_modules", file), "utf8");
    expect(read("@opennextjs/cloudflare/dist/cli/templates/init.js")).toContain(
      `process.env.${ORIGIN} = url.origin;`,
    );
    expect(read("next/dist/server/app-render/action-handler.js")).toContain(
      `process.env.${ORIGIN}`,
    );
  });
});

describe("what the entry answers itself", () => {
  const openNext = { fetch: vi.fn(async () => new Response("the app")) };
  const entry = createEntry(openNext);
  const ask = (url: string, init?: RequestInit, env: Record<string, unknown> = {}) =>
    entry.fetch(new Request(url, init), env, ctx().context);
  const post = (length: number) => ({
    method: "POST",
    headers: { "content-length": String(length) },
    body: "[]",
  });

  beforeEach(() => openNext.fetch.mockClear());

  it("a body longer than the app takes: 413, and the app never sees it (v7.5)", async () => {
    const long = await ask(`${APP}/today`, post(BODY_MAX_BYTES + 1));
    expect(long.status).toBe(413);
    expect(long.headers.get("x-frame-options")).toBe("DENY");
    expect(openNext.fetch).not.toHaveBeenCalled();
    expect(await (await ask(`${APP}/today`, post(BODY_MAX_BYTES))).text()).toBe("the app");
    expect(await (await ask(`${APP}/today`)).text()).toBe("the app");
  });

  it("the closed image route, and the workers.dev address of production", async () => {
    expect((await ask(`${APP}/_next/image?url=/x.png`)).status).toBe(404);
    const moved = await ask("https://maxoff.pixoraclips.workers.dev/today", undefined, {
      CANONICAL_HOST: "app.maxoff.in",
    });
    expect(moved.status).toBe(308);
    expect(moved.headers.get("location")).toBe(`${APP}/today`);
    expect(openNext.fetch).not.toHaveBeenCalled();
  });
});
