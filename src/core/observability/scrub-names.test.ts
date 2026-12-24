import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";

import type * as SentryNext from "@sentry/nextjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { systemClock } from "@/core/time";
import { replaceViewAddress } from "@/core/ui/navigation/view-address";

import { sentryOptions } from "./options";
import { workerSafeIntegrations } from "./server";

/**
 * **Nobody's name leaves in an error report** (ARCHITECTURE §18.2, v7.5), held against the installed
 * SDK itself: made-up names go in by every way a report collects something (what was tapped and its
 * labels, the console, moves, requests, database and storage errors, extras, contexts, tags), and
 * none may be in what would be sent. An SDK upgrade that collects something new, or writes it another
 * way, fails here. What helps to find a fault must still be there, so the check is not vacuous.
 */
const NAMES = [
  "Asha",
  "Rao",
  "Sharma",
  "Wedding",
  "Pune",
  "98765",
  "43210",
  "12,000",
  "example.org",
];
const TASK = "/tasks/3f1c2a9e-1b2c-4d3e-8f90-123456789abc";
const KEY = "3f1c2a9e-1b2c-4d3e-8f90-123456789abc/2026/12/7a1c2a9e-1b2c-4d3e-8f90-123456789abc";

type Sdk = typeof SentryNext;
const load = createRequire(import.meta.url);
const build = dirname(load.resolve("@sentry/nextjs"));

/** Everything the SDK would send, as text. */
let sent: string[];
const transport = () => ({
  send: (envelope: unknown) => {
    sent.push(JSON.stringify(envelope));
    return Promise.resolve({ statusCode: 200 });
  },
  flush: () => Promise.resolve(true),
});

/** Each side's build. The browser's reads the page as it loads, so it is loaded before one is faked. */
const browserSdk = load(join(build, "client/index.js")) as Sdk;
const serverSdk = load(join(build, "index.server.js")) as Sdk;

/** Starts one afresh with the app's own options and a transport that only keeps. */
function start(sdk: Sdk, runtime: "client" | "server", more: object = {}): Sdk {
  Reflect.deleteProperty(globalThis, "__SENTRY__");
  sdk.init({ ...sentryOptions(runtime), transport, ...more } as Parameters<Sdk["init"]>[0]);
  return sdk;
}

/** The errors the app meets, each with somebody's name in it. */
function namedErrors(): unknown[] {
  return [
    new Error('invalid input syntax for type uuid: "Asha Rao"'),
    new Error("Cannot read properties of undefined (reading 'map')"),
    new Error(`Unexpected token 'A', "Asha Rao i"... is not valid JSON`),
    new Error(`PutObject failed (403): <Key>maxoff/${KEY}/Asha Rao's reel.jpg</Key>`, {
      cause: new Error("A folder named 'Sharma Wedding' is already there"),
    }),
    // What the data client throws: a plain object, which the SDK attaches whole.
    {
      code: "23505",
      message: 'duplicate key value violates unique constraint "clients_name_key"',
      details: "Key (name)=(Sharma Wedding (Pune)) already exists.",
      hint: "Asha Rao made it",
    },
  ];
}

const DAY_MS = 86_400_000;
const isId = (value: unknown) => typeof value === "string" && /^(?:[0-9a-f]{16}){1,2}$/.test(value);
const isNow = (value: unknown) =>
  typeof value === "number" && Math.abs(value * 1000 - systemClock().getTime()) < DAY_MS;
/**
 * What the SDK itself draws or reads off the clock: other digits in every report, so now and then those of
 * `NAMES` (24 Dec 2026: an `event_id` with "98765" in it). Known by its key **and** its exact form; anything
 * else under such a key, and the same digits anywhere else, is looked at like the rest.
 */
const BY_CHANCE: Record<string, (value: unknown) => boolean> = {
  event_id: isId,
  trace_id: isId,
  span_id: isId,
  parent_span_id: isId,
  sid: isId,
  timestamp: isNow,
  start_timestamp: isNow,
  sample_rand: (value) => typeof value === "string" && /^0\.\d+$/.test(value),
};

/** The names that stand in `reports`. `origin`: the test's own server, whose port is any free one. */
function namesIn(reports: string[], origin?: string): string[] {
  const text = reports
    .map((report) =>
      JSON.stringify(
        JSON.parse(report, (key, value: unknown) =>
          Object.hasOwn(BY_CHANCE, key) && BY_CHANCE[key]!(value) ? "by chance" : value,
        ),
      ),
    )
    .join("\n");
  const looked = origin ? text.replaceAll(`${origin}/`, "http://test-server/") : text;
  return NAMES.filter((name) => looked.includes(name));
}

function expectNoNames(origin?: string): string {
  expect(namesIn(sent, origin)).toEqual([]);
  return sent.join("\n");
}

beforeEach(() => {
  sent = [];
  vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://key@o1.ingest.sentry.io/1");
  vi.stubEnv("NEXT_PUBLIC_APP_ENV", "staging");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("the look for names itself", () => {
  const report = (values: object) => [JSON.stringify([{ breadcrumbs: [values] }])];
  const now = () => systemClock().getTime() / 1000;

  it("passes over the ids, the times and the port that hold a number's digits by chance", () => {
    const chance = { event_id: "e7a59799c6f2444db1987655a5bc3c7c", sample_rand: "0.9876543210123" };
    expect(namesIn(report(chance))).toEqual([]);
    for (const key of ["trace_id", "sid"])
      expect(namesIn(report({ [key]: "43210799c6f2444db1987655a5bc3c7c" })), key).toEqual([]);
    for (const key of ["span_id", "parent_span_id"])
      expect(namesIn(report({ [key]: "83f9876543210abc" })), key).toEqual([]);
    // For seventeen minutes on 1 January 2027 every report's time holds "98765".
    vi.useFakeTimers({ now: 1_798_765_432_100 });
    try {
      for (const key of ["timestamp", "start_timestamp"])
        expect(namesIn(report({ [key]: now() })), key).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
    const url = "http://127.0.0.1:43210/rest/v1/members";
    expect(namesIn(report({ url }), "http://127.0.0.1:43210")).toEqual([]);
  });

  it("catches a number anywhere else, also in a longer text and under an id's own key", () => {
    const id = "e7a59799c6f2444db1987655a5bc3c7c";
    for (const caught of [
      { message: "Call 98765 on Monday" },
      { message: `report ${id}` },
      { event: id },
      { event_id: "98765 43210" },
      { event_id: "9876543210" },
      { event_id: `${id} 98765` },
      { trace_id: { note: "98765" } },
      { span_id: ["98765"] },
      { timestamp: 9_876_543_210 },
      { timestamp: "98765 43210" },
      { sample_rand: "98765 43210" },
      { sample_rand: 98765 },
      { data: { 98765: "a key" } },
      { url: "http://127.0.0.1:80/rest/v1/members?phone=9876543210" },
    ])
      expect(namesIn(report(caught), "http://127.0.0.1:80"), JSON.stringify(caught)).toContain(
        "98765",
      );
  });
});

/** An element as the SDK reads one: its tag, its attributes and what it sits in. */
function element(tag: string, attributes: Record<string, string>, parentNode?: object) {
  return {
    tagName: tag.toUpperCase(),
    id: attributes.id ?? "",
    className: attributes.class ?? "",
    parentNode,
    getAttribute: (name: string) => attributes[name] ?? null,
  };
}

describe("a report from the browser", () => {
  it("names nobody, whatever was on the screen, in the console or in an error", async () => {
    const page = Object.assign(new EventTarget(), {
      getElementById: () => null,
      querySelector: () => null,
      readyState: "complete",
      visibilityState: "visible",
      location: { href: `https://app.example${TASK}?q=Asha` },
    });
    const win = new EventTarget();
    const history: Pick<History, "pushState" | "replaceState"> = {
      pushState: () => undefined,
      replaceState: () => undefined,
    };
    vi.stubGlobal("document", page);
    vi.stubGlobal("location", new URL(`https://app.example${TASK}?q=Asha`));
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("addEventListener", win.addEventListener.bind(win));
    vi.stubGlobal("removeEventListener", win.removeEventListener.bind(win));
    vi.stubGlobal("history", history);
    vi.stubGlobal("fetch", () => Promise.resolve(new Response("{}", { status: 200 })));
    const sdk = start(browserSdk, "client");

    const row = element("li", { "data-slot": "task-row", "aria-label": "Sharma Wedding" });
    const menu = element(
      "button",
      { "aria-label": "Actions for Asha Rao", title: "Asha Rao", name: "asha-Rao", id: "Rao" },
      row,
    );
    const face = element("img", { alt: "Asha Rao", class: "Rao" }, menu);
    const box = element("textarea", { "aria-label": "Message to Asha Rao", name: "Asha" }, row);
    for (const [type, target] of [
      ["click", menu],
      ["click", face],
      ["keypress", box],
    ] as const) {
      const event = new Event(type);
      Object.defineProperty(event, "target", { value: target });
      page.dispatchEvent(event);
    }
    console.error("Asha Rao could not be saved", { client: "Sharma Wedding" });
    replaceViewAddress(`${TASK}?client=Sharma`);
    await fetch(`https://x.supabase.co/rest/v1/members?full_name=ilike.*Asha*`);
    await fetch(`https://r2.example/maxoff/${KEY}/Asha%20Rao.jpg?X-Amz-Signature=1`, {
      method: "PUT",
    });
    sdk.setTag("client", "Sharma Wedding");
    sdk.setContext("task", { title: "Sharma Wedding", people: ["“Asha Rao”"], state: "submitted" });
    sdk.setExtra("note", "Call Asha on 98765 43210 about 12,000");
    sdk.setUser({ id: "member-1", email: "asha@example.org", username: "Asha Rao" });
    for (const error of namedErrors()) sdk.captureException(error);
    sdk.captureMessage('Nobody called "Asha Rao"');
    await sdk.flush(500);

    const all = expectNoNames();
    // What finds the fault is still there.
    expect(sent.length).toBeGreaterThanOrEqual(6);
    for (const kept of [
      String.raw`li[data-slot=\"task-row\"] > button`,
      String.raw`li[data-slot=\"task-row\"] > textarea`,
      "ui.click",
      "ui.input",
      '"category":"navigation"',
      "reading 'map'",
      "clients_name_key",
      "23505",
      "https://x.supabase.co/rest/v1/members",
      TASK,
      "member-1",
      "submitted",
    ]) {
      expect(all, kept).toContain(kept);
    }
  });
});

describe("a report from the server", () => {
  it("names nobody, whatever was asked of the database or logged", async () => {
    const api = createServer((_request, response) => response.end("{}"));
    await new Promise<void>((ready) => api.listen(0, "127.0.0.1", ready));
    const origin = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
    try {
      const sdk = start(serverSdk, "server", { integrations: workerSafeIntegrations });
      console.error("[team] Asha Rao could not be invited");
      await (await fetch(`${origin}/rest/v1/members?full_name=ilike.*Asha*`)).text();
      sdk.setContext("diagnostic", { billing: { total: 12000 }, name: "Asha Rao" });
      for (const error of namedErrors()) {
        sdk.captureException(error, { extra: { path: TASK, handler: "fetch" } });
      }
      await sdk.flush(500);

      const all = expectNoNames(origin);
      expect(sent.length).toBeGreaterThanOrEqual(5);
      for (const kept of ["clients_name_key", "23505", `${origin}/rest/v1/members`, TASK]) {
        expect(all, kept).toContain(kept);
      }
    } finally {
      api.close();
    }
  });
});
