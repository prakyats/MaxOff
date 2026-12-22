import { describe, expect, it, vi } from "vitest";

import {
  type EntryContext,
  type EntryReporter,
  pathOf,
  reportEntryError,
  withEntryReport,
} from "./entry-report";

function recorder(overrides: Partial<EntryReporter> = {}) {
  const calls: { error: unknown; context: EntryContext }[] = [];
  const order: string[] = [];
  const reporter: EntryReporter = {
    capture: (error, context) => {
      order.push("capture");
      calls.push({ error, context });
    },
    flush: async () => {
      order.push("flush");
    },
    ...overrides,
  };
  return { reporter, calls, order };
}

const env = {};
const ctx = {};
const request = () =>
  new Request("https://x.workers.dev/auth/confirm?token_hash=secret#frag", { method: "POST" });

describe("the Worker entry's error report (the 1101, issue #52)", () => {
  it("reports a thrown fetch error once, with the path only, then rethrows the same error", async () => {
    const boom = new Error("boom");
    const { reporter, calls, order } = recorder();
    const worker = withEntryReport(
      {
        fetch: () => {
          throw boom;
        },
        scheduled: () => undefined,
      },
      reporter,
    );
    await expect(worker.fetch(request(), env, ctx)).rejects.toBe(boom);
    expect(calls).toEqual([
      { error: boom, context: { handler: "fetch", method: "POST", path: "/auth/confirm" } },
    ]);
    // Sent before the error goes on to Cloudflare.
    expect(order).toEqual(["capture", "flush"]);
    expect(JSON.stringify(calls)).not.toContain("secret");
  });

  it("reports a rejected fetch the same way", async () => {
    const boom = new Error("later");
    const { reporter, calls } = recorder();
    const worker = withEntryReport(
      { fetch: () => Promise.reject(boom), scheduled: () => undefined },
      reporter,
    );
    await expect(worker.fetch(request(), env, ctx)).rejects.toBe(boom);
    expect(calls).toHaveLength(1);
  });

  it("passes an answer through untouched and reports nothing", async () => {
    const answer = new Response("ok", { status: 201 });
    const { reporter, calls, order } = recorder();
    const worker = withEntryReport({ fetch: () => answer, scheduled: () => undefined }, reporter);
    await expect(worker.fetch(request(), env, ctx)).resolves.toBe(answer);
    expect(calls).toHaveLength(0);
    // A normal request never waits on the 2 s flush (fix-startup-crash step 1).
    expect(order).toEqual([]);
  });

  it("reports a scheduled failure with its cron, then rethrows", async () => {
    const boom = new Error("cron");
    const { reporter, calls } = recorder();
    const worker = withEntryReport(
      {
        fetch: () => new Response(),
        scheduled: async () => {
          throw boom;
        },
      },
      reporter,
    );
    await expect(worker.scheduled({ cron: "* * * * *" }, env, ctx)).rejects.toBe(boom);
    expect(calls).toEqual([{ error: boom, context: { handler: "scheduled", cron: "* * * * *" } }]);
  });

  it("a scheduled run that succeeds reports nothing", async () => {
    const { reporter, calls } = recorder();
    const scheduled = vi.fn(async () => undefined);
    const worker = withEntryReport({ fetch: () => new Response(), scheduled }, reporter);
    await expect(worker.scheduled({ cron: "30 21 * * *" }, env, ctx)).resolves.toBeUndefined();
    expect(scheduled).toHaveBeenCalledWith({ cron: "30 21 * * *" }, env, ctx);
    expect(calls).toHaveLength(0);
  });

  it("a failing report never hides the original error", async () => {
    const boom = new Error("original");
    const { reporter } = recorder({
      capture: () => {
        throw new Error("sentry down");
      },
    });
    const worker = withEntryReport(
      {
        fetch: () => {
          throw boom;
        },
        scheduled: () => undefined,
      },
      reporter,
    );
    await expect(worker.fetch(request(), env, ctx)).rejects.toBe(boom);
    await expect(
      reportEntryError(
        boom,
        { handler: "fetch" },
        {
          capture: () => undefined,
          flush: () => Promise.reject(new Error("flush")),
        },
      ),
    ).resolves.toBeUndefined();
  });

  it("keeps the Worker's other exports and reads only a URL's path", () => {
    const marker = Symbol("other");
    const worker = withEntryReport({
      fetch: () => new Response(),
      scheduled: () => undefined,
      other: marker,
    });
    expect(worker.other).toBe(marker);
    expect(pathOf("https://a.b/x/y?z=1#f")).toBe("/x/y");
    expect(pathOf("not a url")).toBeUndefined();
  });
});
