import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import * as Sentry from "@sentry/nextjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { systemClock } from "@/core/time/clock";
import { NAV_ARRIVED_EVENT, type NavArrival } from "@/core/ui/navigation/attributes";

import { APP_SPEED_PATH, startAppSpeed, timesByScreen } from "./app-speed";
import { sentryOptions } from "./options";
import { APP_SPEED_AT_ONCE } from "./screen-speed";
import { HELD_OPENS, type SpeedSdk, startScreenSpeed } from "./screen-speed-sdk";
import { REMEMBERED_ANSWERS } from "./screen-speed-watch";

const TASK = "/tasks/3f1c2a9e-1b2c-4d3e-8f90-123456789abc";
const NOW = Date.parse("2026-12-22T10:00:00.000Z");
const APP = "https://app.example";
/** The proxy's word on a server that has answered `n` requests, a second apart. */
const isolate = (n: number) => [{ name: "isolate", description: `n=${n} age=${n * 1000}` }];
const epoch = () => systemClock().getTime();

type Held = "phone" | "laptop" | "tablet";
/** What each kind of device answers a media query, condition by condition. */
function deviceSays(on: Held, query: string): boolean {
  const { pointer, hover, width } = {
    phone: { pointer: "coarse", hover: "none", width: 390 },
    tablet: { pointer: "coarse", hover: "none", width: 1024 },
    laptop: { pointer: "fine", hover: "hover", width: 1280 },
  }[on];
  return query.split(" and ").every((condition) => {
    const [, feature, value = ""] = /^\(([a-z-]+): ([^)]+)\)$/.exec(condition) ?? [];
    if (feature === "pointer") return value === pointer;
    if (feature === "hover") return value === hover;
    if (feature === "max-width") return width <= parseFloat(value);
    throw new Error(`the fake device does not know ${condition}`);
  });
}

/**
 * A window, a document and the browser's own records, as much of them as the measure reads.
 * `slept`: how far the browser's clock has fallen behind the wall clock's (a phone that slept).
 */
function browser(at = "/today", { slept = 0, on = "phone" }: { slept?: number; on?: Held } = {}) {
  const page = new EventTarget() as EventTarget & {
    visibilityState: string;
    readyState: string;
    querySelector: (selector: string) => object | null;
  };
  page.visibilityState = "visible";
  page.readyState = "complete";
  let shell = true;
  page.querySelector = (selector) => (shell && selector.includes("app-shell") ? {} : null);
  const win = new EventTarget() as EventTarget & {
    location: { pathname: string; href: string };
    matchMedia: (query: string) => { matches: boolean };
  };
  win.location = { pathname: at, href: `${APP}${at}` };
  let held = on;
  win.matchMedia = (query) => ({ matches: deviceSays(held, query) });
  const load = {
    name: `${APP}/today?from=push`,
    responseStart: 210,
    domInteractive: 640,
    activationStart: 0,
    serverTiming: isolate(40),
  };
  // Opened a minute ago and twice as long again as it slept: its own clock counts the time awake.
  const openedAt = NOW - 60_000 - 2 * slept;
  const clock = () => epoch() - openedAt - slept;
  let record: (entries: object[]) => void = () => undefined;
  /** The router's last request for a screen: a move that asked for nothing names it all the same. */
  let last = { asked: "", askedAt: 0 };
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
  const show = (state: "hidden" | "visible") => {
    page.visibilityState = state;
    page.dispatchEvent(new Event("visibilitychange"));
  };
  return {
    signOut: () => (shell = false),
    /** A laptop that folds into a tablet or a phone: another kind of device from here on. */
    becomes: (next: Held) => (held = next),
    /**
     * A tap on another screen's link, answered 170 ms later and on screen 400 ms after the tap,
     * asked for at the same address each time from the same screen, as Next often does. `n`: how
     * many requests that server had answered; `answer: "late"` holds the browser's record back,
     * `"none"` is a move the phone answered from memory; `between`: what else comes in after the
     * record and before the screen is there.
     */
    open: (
      to: string,
      {
        n = 31,
        answer = "in",
        between = () => undefined,
        ...over
      }: Partial<NavArrival> & {
        n?: number;
        answer?: "in" | "late" | "none";
        between?: () => void;
      } = {},
    ) => {
      const from = win.location.pathname;
      const tapped = clock() - 400;
      const entry = {
        name: `${APP}${to}?_rsc=${from.length}${to.length}`,
        startTime: tapped + 3,
        responseStart: tapped + 170,
        responseEnd: tapped + 390,
        serverTiming: isolate(n),
      };
      if (answer !== "none") last = { asked: entry.name, askedAt: epoch() - 397 };
      win.location = { pathname: to, href: `${APP}${to}` };
      if (answer === "in") record([entry]);
      between();
      const tappedAt = epoch() - 400;
      const detail: NavArrival = { from, tappedAt, ...last, history: false, ...over };
      win.dispatchEvent(new CustomEvent(NAV_ARRIVED_EVENT, { detail }));
      return {
        entry,
        record: () => record([entry]),
        /** Another request at that address, sent and answered this much earlier. */
        recordEarlier: (ms: number) =>
          record([
            {
              ...entry,
              startTime: entry.startTime - ms,
              responseStart: entry.responseStart - ms,
              responseEnd: entry.responseEnd - ms,
            },
          ]),
      };
    },
    /** A request the browser gave up on: a second tap's took its place, or there was no network. */
    gaveUp: (to: string) => {
      const from = win.location.pathname;
      const name = `${APP}${to}?_rsc=${from.length}${to.length}`;
      record([{ name, startTime: clock() - 200, responseStart: 0, responseEnd: clock() - 100 }]);
    },
    /** The bar's own prefetches: the same kind of request, for screens nobody opened. */
    prefetches: (count: number) =>
      record(
        Array.from({ length: count }, (_, i) => ({
          name: `${APP}/calendar?_rsc=p${clock()}${i}`,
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
  /** What was sent for screens opened by a tap: `[screen, first answer, finished, server]`. */
  const taps = () => {
    const tapped = sent.filter(({ attributes }) => attributes.how === "tap");
    return tapped
      .filter(({ name }) => name === "screen.first_answer")
      .map(({ value, attributes }, i) => [
        attributes.screen,
        value,
        tapped.filter(({ name }) => name === "screen.finished")[i]?.value,
        attributes.server,
      ]);
  };
  return { sdk, sent, flush, taps };
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  // The order things leave in is shuffled: here, the order they were opened in.
  let turn = 0;
  vi.spyOn(Math, "random").mockImplementation(() => (turn += 0.001));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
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
      { name: "screen.finished", value: 640, attributes: labels },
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

  it("times every visit to a screen, each by its own answer, though asked at one address", () => {
    const { open, putAway } = browser();
    const { sdk, taps } = recorder();
    startScreenSpeed(sdk, "v1");
    open("/tasks");
    vi.advanceTimersByTime(60_000);
    open("/today", { answer: "none", history: true });
    // The second visit's record comes after its bar has gone, with the first visit's still here.
    const second = open("/tasks", { answer: "late" });
    second.entry.responseStart += 500;
    second.entry.responseEnd += 500;
    second.record();
    putAway();
    expect(taps()).toEqual([
      ["/tasks", 170, 400, "warm"],
      ["/tasks", 670, 890, "warm"],
    ]);
  });

  it("times no back: the phone shows its own copy, and re-reads it after", () => {
    const { open, putAway } = browser("/tasks");
    const { sdk, taps, sent } = recorder();
    startScreenSpeed(sdk, "v1");
    open("/today", { history: true });
    putAway();
    expect(taps()).toEqual([]);
    expect(sent.every(({ attributes }) => attributes.how === "launch")).toBe(true);
  });

  it("times a screen tapped twice by the second answer, though the first came too", () => {
    const { open, putAway } = browser();
    const { sdk, taps } = recorder();
    startScreenSpeed(sdk, "v1");
    // Two requests at one address, 250 ms apart: the router drew the second one's answer.
    const twice = open("/tasks", { answer: "late", tappedAt: epoch() - 650 });
    twice.recordEarlier(250);
    expect(taps()).toEqual([]);
    twice.record();
    putAway();
    expect(taps()).toEqual([["/tasks", 420, 650, "warm"]]);
  });

  it("knows an iPhone's own answer, though its request began a little after it was sent", () => {
    const { open, putAway } = browser();
    const { sdk, taps } = recorder();
    startScreenSpeed(sdk, "v1");
    const late = open("/tasks", { answer: "late" });
    late.entry.startTime += 60;
    late.record();
    putAway();
    expect(taps()).toEqual([["/tasks", 170, 400, "warm"]]);
  });

  it("leaves out a screen the phone had in its memory, though it was asked for before", () => {
    const { open, putAway } = browser();
    const { sdk, taps } = recorder();
    startScreenSpeed(sdk, "v1");
    open("/tasks");
    vi.advanceTimersByTime(10_000);
    open("/tasks", { from: "/today", answer: "none" });
    putAway();
    expect(taps()).toEqual([["/tasks", 170, 400, "warm"]]);
  });

  it("times a second tap by the answer that came, not by the request given up for it", () => {
    const { open, gaveUp, putAway } = browser();
    const { sdk, taps } = recorder();
    startScreenSpeed(sdk, "v1");
    const second = open("/tasks", { answer: "late", tappedAt: epoch() - 9_000 });
    gaveUp("/tasks");
    second.record();
    putAway();
    // From the first tap, 8.6 s before the second.
    expect(taps()).toEqual([["/tasks", 8_770, 9_000, "warm"]]);
  });

  it("times the phones only: a laptop's screens open on other terms", () => {
    const { open, putAway } = browser("/today", { on: "laptop" });
    const { sdk, sent } = recorder();
    startScreenSpeed(sdk, "v1");
    open("/tasks");
    putAway();
    expect(sent).toEqual([]);
  });

  it("times no screen that is the Owner's alone", () => {
    const { open, putAway } = browser();
    const { sdk, taps } = recorder();
    startScreenSpeed(sdk, "v1");
    open("/reports/revenue");
    open("/reports");
    putAway();
    expect(taps()).toEqual([["/reports", 170, 400, "warm"]]);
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
    open("/calendar", { asked: "", askedAt: 0 });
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
    expect(taps()).toEqual([]);

    // Open again for a while: a screen whose answer comes only after the app was put away.
    vi.advanceTimersByTime(60_000);
    const never = open("/calendar", { answer: "late" });
    putAway();
    bringBack();
    never.record();
    putAway();
    expect(taps()).toEqual([]);
  });

  it("sends them when the page goes without being hidden first", () => {
    const { open } = browser();
    const { sdk, taps } = recorder();
    startScreenSpeed(sdk, "v1");
    open("/tasks");
    window.dispatchEvent(new Event("pagehide"));
    expect(taps()).toHaveLength(1);
  });

  it("sends each opening under a scope of its own, in no order", () => {
    const { open, putAway } = browser();
    const { sdk, sent } = recorder();
    // The last opened draws the lowest number, so it goes first.
    let turn = 1;
    vi.spyOn(Math, "random").mockImplementation(() => (turn -= 0.1));
    startScreenSpeed(sdk, "v1");
    open("/tasks");
    open("/calendar");
    putAway();
    expect(sent.map(({ attributes }) => attributes.screen)).toEqual(
      ["/calendar", "/tasks", "/today"].flatMap((screen) => [screen, screen]),
    );
    expect(new Set(sent.map(({ scope }) => scope)).size).toBe(3);
  });

  it("never troubles the app: a surprise, or Sentry blocked, loses the time and nothing else", async () => {
    const { open, putAway } = browser();
    const { sdk, taps } = recorder();
    const broken: SpeedSdk<object> = {
      ...sdk,
      metrics: {
        distribution: () => {
          throw new Error("no metrics here");
        },
      },
      flush: () => Promise.reject(new Error("blocked")),
    };
    startScreenSpeed(broken, "v1");
    startScreenSpeed(sdk, "v1");
    // Neither the event's sender nor the page hears of it (an error thrown here fails the run).
    open("/tasks", { from: "http://[" });
    open("/calendar");
    putAway();
    await vi.advanceTimersByTimeAsync(10);
    expect(taps()).toEqual([["/calendar", 170, 400, "warm"]]);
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
      vi.advanceTimersByTime(1_000);
      open(i % 2 ? "/tasks" : "/calendar");
    }
    // The launch and 39 taps make forty: sent without waiting.
    expect(taps()).toHaveLength(HELD_OPENS - 1);
  });

  it("remembers the last answers only, and enough of them", () => {
    const { open, prefetches, putAway } = browser();
    const { sdk, taps } = recorder();
    startScreenSpeed(sdk, "v1");
    open("/tasks", { between: () => prefetches(REMEMBERED_ANSWERS - 1) });
    open("/calendar", { between: () => prefetches(REMEMBERED_ANSWERS) });
    putAway();
    expect(taps()).toEqual([["/tasks", 170, 400, "warm"]]);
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

/** MaxOff's own count (`app-speed.ts`): the same listening, sent to MaxOff itself. */
describe("startAppSpeed", () => {
  const nav = { onLine: true };
  /** MaxOff's server: what it was sent, and how it answers. */
  const server = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(() =>
    Promise.resolve(Response.json({ ok: true, data: null })),
  );
  const bodies = () =>
    server.mock.calls.map(([, init]) => JSON.parse(String(init.body)) as unknown);
  beforeEach(() => {
    nav.onLine = true;
    server.mockClear();
    vi.stubGlobal("navigator", nav);
    vi.stubGlobal("fetch", server);
  });

  it("sends each screen's times once, as the app is put away, in a request that outlives it", () => {
    const { open, putAway } = browser();
    startAppSpeed("v4.13.0");
    open("/tasks", { tappedAt: epoch() - 650 });
    open(TASK);
    open("/calendar");
    open("/tasks");
    // In use: not one request.
    expect(server).not.toHaveBeenCalled();

    putAway();
    window.dispatchEvent(new Event("pagehide"));
    expect(server).toHaveBeenCalledTimes(1);
    const [url, init] = server.mock.calls[0]!;
    expect(url).toBe(APP_SPEED_PATH);
    expect(init).toMatchObject({ method: "POST", keepalive: true, credentials: "same-origin" });
    // By name and by size: which was opened first cannot be told, nor that the phone opened the app.
    expect(init.body).toBe(
      '{"version":"v4.13.0","times":{"/calendar":[170],"/tasks":[170,420],"/tasks/:id":[170]}}',
    );
  });

  it("says the same whatever order the screens were opened in", () => {
    const opened = [
      { screen: "/tasks", ms: 210 },
      { screen: "/approvals", ms: 95 },
      { screen: "/tasks", ms: 1_180 },
      { screen: "/tasks", ms: 90 },
    ];
    const said = JSON.stringify(timesByScreen(opened));
    expect(said).toBe('{"/approvals":[95],"/tasks":[90,210,1180]}');
    expect(JSON.stringify(timesByScreen([...opened].reverse()))).toBe(said);
  });

  it("counts what the 300 ms limit is about: a tap, a server that was up, a screen others open", () => {
    const { open, putAway, bringBack } = browser();
    startAppSpeed("v1");
    open("/tasks", { n: 1 });
    open("/reports/revenue");
    open("/today", { history: true });
    putAway();
    expect(server).not.toHaveBeenCalled();
    bringBack();
    vi.advanceTimersByTime(1_000);
    open("/reports");
    putAway();
    expect(bodies()).toEqual([{ version: "v1", times: { "/reports": [170] } }]);
  });

  it("sends a laptop's under the word that it is one, never where a phone's stand", () => {
    const { open, putAway } = browser("/today", { on: "laptop" });
    startAppSpeed("v4.28.0");
    open("/tasks");
    open("/calendar", { n: 1 });
    open("/reports/revenue");
    open(TASK);
    expect(server).not.toHaveBeenCalled();
    putAway();
    expect(server.mock.calls.map(([, init]) => init.body)).toEqual([
      '{"version":"v4.28.0","laptop":{"/tasks":[170],"/tasks/:id":[170]}}',
    ]);
  });

  it("keeps the times of one kind only when a device turns into another", () => {
    const { open, putAway, becomes } = browser("/today", { on: "laptop" });
    startAppSpeed("v1");
    open("/tasks");
    becomes("tablet");
    open("/people");
    becomes("phone");
    open("/calendar");
    putAway();
    expect(bodies()).toEqual([{ version: "v1", times: { "/calendar": [170] } }]);
  });

  it("sends nothing from a tablet, nor from a page outside the app", () => {
    const tablet = browser("/today", { on: "tablet" });
    startAppSpeed("v1");
    tablet.open("/tasks");
    tablet.putAway();
    const out = browser("/login");
    out.signOut();
    startAppSpeed("v1");
    out.open("/forgot-password");
    out.putAway();
    expect(server).not.toHaveBeenCalled();
  });

  it("holds the newest forty of a long sitting, a few hundred bytes, and asks for nothing on the way", () => {
    const { open, putAway } = browser();
    startAppSpeed("v14.13.10");
    const screens = [
      "/tasks",
      "/calendar",
      "/clients/:id/projects/:id",
      "/leave/attendance",
      "/people",
      "/approvals",
      "/notifications",
      "/today",
    ];
    for (let i = 0; i < 3 * APP_SPEED_AT_ONCE; i++) {
      vi.advanceTimersByTime(60_000);
      const id = "3f1c2a9e-1b2c-4d3e-8f90-123456789abc";
      const to = screens[i % screens.length]!.replaceAll(":id", id);
      open(to, { tappedAt: epoch() - 1_400 - i });
    }
    expect(server).not.toHaveBeenCalled();
    putAway();
    const [{ times }] = bodies() as [{ times: Record<string, number[]> }];
    const all = Object.values(times).flat();
    expect(all).toHaveLength(APP_SPEED_AT_ONCE);
    // Each waited a millisecond more than the one before it.
    expect(Math.min(...all)).toBe(1_170 + 2 * APP_SPEED_AT_ONCE);
    expect(Object.keys(times).sort()).toEqual([...screens].sort());
    expect(new Blob([String(server.mock.calls[0]![1].body)]).size).toBeLessThan(450);
  });

  it("offline, keeps them for the next time it is put away", () => {
    const { open, putAway, bringBack } = browser();
    startAppSpeed("v1");
    open("/tasks");
    nav.onLine = false;
    putAway();
    expect(server).not.toHaveBeenCalled();
    nav.onLine = true;
    bringBack();
    expect(server).not.toHaveBeenCalled();
    putAway();
    expect(bodies()).toEqual([{ version: "v1", times: { "/tasks": [170] } }]);
  });

  it("never tries again, and never says so: a sending that fails is lost", async () => {
    for (const answer of [
      () => Promise.reject(new TypeError("Failed to fetch")),
      () => Promise.resolve(new Response("Bad gateway", { status: 502 })),
      () => Promise.resolve(Response.json({ ok: false, error: { code: "UNAUTHENTICATED" } })),
    ]) {
      server.mockClear();
      server.mockImplementationOnce(answer);
      const { open, putAway, bringBack } = browser();
      const stop = startAppSpeed("v1");
      open("/tasks");
      putAway();
      // An error nobody caught would fail the run.
      await vi.advanceTimersByTimeAsync(120_000);
      bringBack();
      putAway();
      expect(server).toHaveBeenCalledTimes(1);
      stop();
    }
  });

  it("waits for no answer: on a line that has stalled the next times go by themselves", () => {
    server.mockImplementationOnce(() => new Promise(() => undefined));
    const { open, putAway, bringBack } = browser();
    startAppSpeed("v1");
    open("/tasks");
    putAway();
    bringBack();
    vi.advanceTimersByTime(60_000);
    open("/calendar");
    putAway();
    expect(bodies()).toEqual([
      { version: "v1", times: { "/tasks": [170] } },
      { version: "v1", times: { "/calendar": [170] } },
    ]);
  });

  it("never troubles the app in a browser that keeps no such records, and stops when stopped", () => {
    const { open, putAway } = browser();
    vi.stubGlobal("PerformanceObserver", undefined);
    expect(() => startAppSpeed("v1")()).not.toThrow();
    open("/tasks");
    putAway();
    const other = browser();
    startAppSpeed("v1")();
    other.open("/tasks");
    other.putAway();
    expect(server).not.toHaveBeenCalled();
  });
});

/**
 * What really leaves, through the real SDK and the app's own options: an SDK upgrade that adds a
 * label after the scrubber, or shares a trace with the error reports, fails here.
 */
describe("what the SDK sends", () => {
  // The SDK writes some of it only in a browser, which it takes this for (its Electron check).
  beforeEach(() => void Object.assign(process, { type: "renderer" }));
  afterEach(() => void Reflect.deleteProperty(process, "type"));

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
    open("/reports/revenue");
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
    expect(items.map(({ attributes }) => attributes.screen!.value)).toEqual([
      "/today",
      "/today",
      "/tasks/:id",
      "/tasks/:id",
    ]);
    for (const secret of [member, "Asha", "asha.rao", TASK, "revenue", "from=push", APP]) {
      expect(metrics[0]).not.toContain(secret);
    }
    // Sentry is told not to work out the phone's address or what it is, either.
    expect(metrics[0]).toContain('"infer_ip":"never","infer_user_agent":"never"');
    // The error names the member (by id): no trace id joins the two, nor one screen to another.
    expect(errors[0]).toContain(member);
    for (const { trace_id } of items) {
      expect(trace_id).toMatch(/^[0-9a-f]{32}$/);
      expect(errors[0]).not.toContain(trace_id);
    }
    expect(new Set(items.map(({ trace_id }) => trace_id)).size).toBe(2);
    await Sentry.close(1_000);
  });

  it("carries no label from a Sentry scope: added after the scrubber, it would pass", () => {
    const folder = join(process.cwd(), "src/core/observability");
    const code = readdirSync(folder)
      .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
      .map((name) => readFileSync(join(folder, name), "utf8"))
      .join("\n");
    expect(code).toContain("setUser(");
    expect(code).not.toMatch(/\.setAttributes?\(/);
  });
});
