import * as Sentry from "@sentry/nextjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { systemClock } from "@/core/time/clock";
import { NAV_ARRIVED_EVENT, type NavArrival } from "@/core/ui/navigation/attributes";

import { sentryOptions } from "./options";
import { HELD_OPENS, type SpeedSdk, startScreenSpeed } from "./screen-speed-sdk";

const TASK = "/tasks/3f1c2a9e-1b2c-4d3e-8f90-123456789abc";
const NOW = Date.parse("2026-12-22T10:00:00.000Z");
const APP = "https://app.example";
const isolate = (n: number) => [{ name: "isolate", description: `n=${n} age=9` }];
const epoch = () => systemClock().getTime();

/**
 * A window, a document and the browser's own records, as much of them as the measure reads.
 * `slept`: how far the browser's clock has fallen behind the wall clock's (a phone that slept).
 */
function browser(at = "/today", { slept = 0 } = {}) {
  const page = new EventTarget() as EventTarget & {
    visibilityState: string;
    readyState: string;
    querySelector: (selector: string) => object | null;
  };
  page.visibilityState = "visible";
  page.readyState = "complete";
  let shell = true;
  page.querySelector = (selector) => (shell && selector.includes("app-shell") ? {} : null);
  const win = new EventTarget() as EventTarget & { location: { pathname: string; href: string } };
  win.location = { pathname: at, href: `${APP}${at}` };
  const load = {
    name: `${APP}/today?from=push`,
    responseStart: 210,
    domInteractive: 640,
    activationStart: 0,
    serverTiming: isolate(4),
  };
  // Opened a minute ago and twice as long again as it slept: its own clock counts the time awake.
  const openedAt = NOW - 60_000 - 2 * slept;
  const clock = () => epoch() - openedAt - slept;
  let record: (entries: object[]) => void = () => undefined;
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", win);
  vi.stubGlobal("performance", { now: clock, getEntriesByType: () => [load] });
  vi.stubGlobal(
    "PerformanceObserver",
    class {
      constructor(seen: (list: { getEntries: () => object[] }) => void) {
        record = (entries) => seen({ getEntries: () => entries });
      }
      observe() {}
      disconnect() {}
    },
  );
  let hash = 0;
  const show = (state: "hidden" | "visible") => {
    page.visibilityState = state;
    page.dispatchEvent(new Event("visibilitychange"));
  };
  return {
    signOut: () => (shell = false),
    /**
     * A tap on another screen's link, answered 170 ms later and on screen 400 ms after the tap.
     * `n`: how many requests that server had answered; `answer: "late"` holds the record back.
     */
    open: (
      to: string,
      {
        n = 31,
        answer = "in",
        ...over
      }: Partial<NavArrival> & { n?: number; answer?: string } = {},
    ) => {
      const from = win.location.pathname;
      const tapped = clock() - 400;
      const asked = `${APP}${to}?_rsc=${hash++}`;
      const entry = {
        name: asked,
        startTime: tapped + 3,
        responseStart: tapped + 170,
        responseEnd: tapped + 390,
        serverTiming: isolate(n),
      };
      win.location = { pathname: to, href: `${APP}${to}` };
      if (answer === "in") record([entry]);
      const detail = { from, startedAt: epoch() - 400, asked, history: false, ...over };
      win.dispatchEvent(new CustomEvent(NAV_ARRIVED_EVENT, { detail }));
      return { entry, record: () => record([entry]) };
    },
    /** The bar's own prefetches: the same kind of request, for screens nobody opened. */
    prefetches: (count: number) =>
      record(
        Array.from({ length: count }, (_, i) => ({
          name: `${APP}/calendar?_rsc=p${hash}${i}`,
          startTime: clock(),
          responseStart: clock() + 5,
          responseEnd: clock() + 6,
        })),
      ),
    putAway: () => show("hidden"),
    bringBack: () => show("visible"),
  };
}

function recorder() {
  const sent: { name: string; value: number; attributes: Record<string, string>; scope: object }[] =
    [];
  const flush = vi.fn(() => Promise.resolve(true));
  const sdk: SpeedSdk<object> = {
    metrics: {
      distribution: (name, value, { unit, attributes, scope }) => {
        expect(unit).toBe("millisecond");
        sent.push({ name, value, attributes, scope });
      },
    },
    Scope: class {},
    flush,
  };
  /** What was sent for screens opened by a tap: `[screen, first answer, ready, server]`. */
  const taps = () => {
    const tapped = sent.filter(({ attributes }) => attributes.how === "tap");
    return tapped
      .filter(({ name }) => name === "screen.first_answer")
      .map(({ value, attributes }, i) => [
        attributes.screen,
        value,
        tapped.filter(({ name }) => name === "screen.ready")[i]?.value,
        attributes.server,
      ]);
  };
  return { sdk, sent, flush, taps };
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("startScreenSpeed", () => {
  it("holds the times and sends them together when the app is put away", () => {
    const { open, putAway } = browser();
    const { sdk, sent, flush, taps } = recorder();
    startScreenSpeed(sdk, "v4.10.0");
    open("/tasks");
    open(TASK, { n: 1 });
    expect(sent).toEqual([]);

    putAway();
    const labels = { screen: "/today", how: "launch", server: "warm", version: "v4.10.0" };
    expect(sent.slice(0, 2)).toMatchObject([
      { name: "screen.first_answer", value: 210, attributes: labels },
      { name: "screen.ready", value: 640, attributes: labels },
    ]);
    expect(taps()).toEqual([
      ["/tasks", 170, 400, "warm"],
      ["/tasks/:id", 170, 400, "cold"],
    ]);
    expect(sent).toHaveLength(6);
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it("times a tap the app called finished before the answer was in", () => {
    const { open, prefetches, putAway } = browser();
    const { sdk, taps } = recorder();
    startScreenSpeed(sdk, "v1");
    const late = open("/tasks", { answer: "late" });
    prefetches(30);
    late.entry.responseStart += 800;
    late.entry.responseEnd += 900;
    late.record();
    putAway();
    expect(taps()).toEqual([["/tasks", 970, 1290, "warm"]]);
  });

  it("is right on a phone whose own clock fell hours behind while it slept", () => {
    const { open, putAway } = browser("/today", { slept: 3 * 60 * 60 * 1000 });
    const { sdk, taps } = recorder();
    startScreenSpeed(sdk, "v1");
    open("/tasks");
    putAway();
    expect(taps()).toEqual([["/tasks", 170, 400, "warm"]]);
  });

  it("leaves out another view of the same screen, and one nothing was asked for", () => {
    const { open, putAway } = browser("/tasks");
    const { sdk, taps } = recorder();
    startScreenSpeed(sdk, "v1");
    open("/tasks", { from: "/tasks?view=mine" });
    open("/calendar", { asked: "" });
    open("/people", { asked: `${APP}/calendar?_rsc=1` });
    putAway();
    expect(taps()).toEqual([]);
  });

  it("leaves out a move the app was put away during, answered or not", () => {
    const { open, putAway, bringBack } = browser();
    const { sdk, taps } = recorder();
    startScreenSpeed(sdk, "v1");
    putAway();
    bringBack();
    open("/tasks");
    const never = open("/calendar", { answer: "late", startedAt: epoch() + 10 });
    putAway();
    bringBack();
    never.record();
    putAway();
    expect(taps()).toEqual([]);
  });

  it("sends each batch under a scope of its own, never the page's shared one", () => {
    const { open, putAway, bringBack } = browser();
    const { sdk, sent } = recorder();
    startScreenSpeed(sdk, "v1");
    putAway();
    bringBack();
    vi.advanceTimersByTime(5_000);
    open("/tasks");
    putAway();
    expect(sent).toHaveLength(4);
    expect(new Set(sent.map(({ scope }) => scope)).size).toBe(2);
  });

  it("sends nothing twice, and nothing when nothing was opened", () => {
    const { putAway, bringBack } = browser();
    const { sdk, sent, flush } = recorder();
    startScreenSpeed(sdk, "v1");
    putAway();
    window.dispatchEvent(new Event("pagehide"));
    bringBack();
    putAway();
    expect(sent).toHaveLength(2);
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it("never times a page outside the signed-in app", () => {
    const { signOut, open, putAway } = browser("/login");
    signOut();
    const { sdk, sent } = recorder();
    startScreenSpeed(sdk, "v1");
    open("/forgot-password");
    putAway();
    expect(sent).toEqual([]);
  });

  it("does not grow without end on a phone that is never put away", () => {
    const { open, prefetches } = browser();
    const { sdk, taps } = recorder();
    startScreenSpeed(sdk, "v1");
    for (let i = 1; i < HELD_OPENS; i++) {
      prefetches(30);
      open(i % 2 ? "/tasks" : "/calendar");
    }
    // The launch and 39 taps make forty: sent without waiting.
    expect(taps()).toHaveLength(HELD_OPENS - 1);
  });

  it("waits for the page to finish when an early error brought the SDK in first", () => {
    const { putAway } = browser();
    (document as unknown as { readyState: string }).readyState = "interactive";
    const { sdk, sent } = recorder();
    startScreenSpeed(sdk, "v1");
    putAway();
    expect(sent).toEqual([]);
  });

  it("stops listening when it is stopped", () => {
    const { open, putAway } = browser();
    const { sdk, sent } = recorder();
    const stop = startScreenSpeed(sdk, "v1");
    stop();
    open("/tasks");
    putAway();
    expect(sent).toEqual([]);
  });
});

/**
 * What really leaves, through the real SDK and the app's own options: an SDK upgrade that adds a
 * label after the scrubber, or shares a trace with the error reports, fails here.
 */
describe("what the SDK sends", () => {
  it("is the two times and their labels, with nothing that names a person", async () => {
    vi.useRealTimers();
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://key@o1.ingest.sentry.io/1");
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "production");
    const envelopes: string[] = [];
    Sentry.init({
      ...sentryOptions("client"),
      defaultIntegrations: false,
      transport: () => ({
        send: (envelope: unknown) => {
          envelopes.push(JSON.stringify(envelope));
          return Promise.resolve({});
        },
        flush: () => Promise.resolve(true),
      }),
    });
    const member = "0f1c2a9e-1b2c-4d3e-8f90-123456789abc";
    Sentry.setUser({ id: member, email: "asha.rao@example.com", username: "Asha Rao" });
    Sentry.captureException(new Error("an error on the same page"));

    const { open, putAway } = browser();
    startScreenSpeed(Sentry, "v4.10.0");
    open(TASK);
    putAway();
    await Sentry.flush(1_000);

    const metrics = envelopes.filter((envelope) => envelope.includes("trace_metric"));
    const errors = envelopes.filter((envelope) => envelope.includes("an error on the same page"));
    expect(metrics).toHaveLength(1);
    expect(errors).toHaveLength(1);
    const [, [[, { items }]]] = JSON.parse(metrics[0]!) as [
      object,
      [[object, { items: { trace_id: string; attributes: Record<string, { value: unknown }> }[] }]],
    ];
    expect(items).toHaveLength(4);
    for (const { attributes } of items) {
      const labels = Object.keys(attributes).filter((key) => !key.startsWith("sentry."));
      expect(labels.sort()).toEqual(["how", "screen", "server", "version"]);
    }
    expect(items.at(-1)!.attributes.screen!.value).toBe("/tasks/:id");
    for (const secret of [member, "Asha", "asha.rao", TASK, "from=push", APP]) {
      expect(metrics[0]).not.toContain(secret);
    }
    // The error names the member (by id): no trace id joins the two.
    expect(errors[0]).toContain(member);
    for (const { trace_id } of items) {
      expect(trace_id).toMatch(/^[0-9a-f]{32}$/);
      expect(errors[0]).not.toContain(trace_id);
    }
    await Sentry.close(1_000);
  });
});
