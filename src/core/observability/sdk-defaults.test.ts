import { createRequire } from "node:module";
import { dirname, join } from "node:path";

import { describe, expect, it } from "vitest";

import { browserIntegrations } from "./client-sdk";
import { workerSafeIntegrations } from "./server";

/**
 * **What Sentry's SDK starts by itself**, read from the installed package. One of them sent two
 * requests to Sentry on every tap, with the member's id and the time, and nobody knew until
 * 22 Dec 2026. An upgrade that adds one, or renames one we switch off, fails here: before it goes
 * on the list, find out what it sends when nothing is wrong (errors only, ARCHITECTURE §18.2).
 */
describe("the Sentry SDK's own integrations", () => {
  type Named = { name: string };
  type Sdk = { init: (options: object) => unknown };
  const load = createRequire(import.meta.url);
  const build = dirname(load.resolve("@sentry/nextjs"));

  /** The names left on, of those this build of the SDK would start. */
  function started(file: string, keep: (defaults: Named[]) => Named[]): string[] {
    let names: string[] = [];
    // Each side starts afresh: the server's `init` stands down where a client is already set.
    Reflect.deleteProperty(globalThis, "__SENTRY__");
    (load(join(build, file)) as Sdk).init({
      integrations: (defaults: Named[]) => {
        names = keep(defaults).map(({ name }) => name);
        return [];
      },
    });
    return names;
  }

  it("in the browser, all that is left captures or describes an error", () => {
    expect(started("client/index.js", browserIntegrations)).toEqual([
      "InboundFilters",
      "FunctionToString",
      "ConversationId",
      "BrowserApiErrors",
      "Breadcrumbs",
      "GlobalHandlers",
      "LinkedErrors",
      "Dedupe",
      "HttpContext",
      "CultureContext",
      // Makes a trace of every move and throws it away (`tracesSampleRate: 0`): nothing leaves.
      "BrowserTracing",
      "NextjsClientStackFrameNormalization",
    ]);
  });

  it("on the server too", () => {
    expect(started("index.server.js", workerSafeIntegrations)).toEqual([
      "InboundFilters",
      "FunctionToString",
      "LinkedErrors",
      "RequestData",
      "NodeSystemError",
      "ConversationId",
      "Console",
      "OnUncaughtException",
      "OnUnhandledRejection",
      "ChildProcess",
      "NodeFetch",
      // Counts visits for a Node web server; the Worker is handed its requests and runs none.
      "Http",
    ]);
  });

  it("and at the edge, which keeps the SDK's own list", () => {
    expect(started("edge/index.js", (defaults) => defaults)).toEqual([
      "Dedupe",
      "InboundFilters",
      "FunctionToString",
      "ConversationId",
      "LinkedErrors",
      "WinterCGFetch",
      "Console",
      "RequestData",
    ]);
  });
});
