import { beforeEach, describe, expect, it, vi } from "vitest";

import { BODY_MAX_BYTES } from "../src/core/http/body-limit";
import { createEntry } from "../worker/entry.js";

/** What the Worker's entry does around OpenNext's handler (`worker/entry.js`). */
const APP = "https://app.maxoff.in";

const ctx = () => {
  const running: Promise<unknown>[] = [];
  const context = { waitUntil: (work: Promise<unknown>) => void running.push(work) };
  return { context: context as never, done: () => Promise.all(running) };
};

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
