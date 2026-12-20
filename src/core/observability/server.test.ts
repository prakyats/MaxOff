import { describe, expect, it, vi } from "vitest";

import {
  WORKER_IDLE_INTEGRATIONS,
  WORKER_UNSAFE_INTEGRATIONS,
  workerSafeIntegrations,
} from "./server";

vi.mock("@sentry/nextjs", () => ({ init: vi.fn(), createTransport: vi.fn() }));

describe("workerSafeIntegrations", () => {
  // @sentry/nextjs 10's server defaults, as `getDefaultIntegrations({})` lists them.
  const defaults = [
    "InboundFilters",
    "FunctionToString",
    "LinkedErrors",
    "RequestData",
    "NodeSystemError",
    "ConversationId",
    "Console",
    "OnUncaughtException",
    "OnUnhandledRejection",
    "ContextLines",
    "LocalVariablesAsync",
    "Context",
    "ChildProcess",
    "ProcessSession",
    "Modules",
    "Http",
    "NodeFetch",
  ].map((name) => ({ name }));

  it("keeps what captures and describes an error, nothing that stalls or idles on a Worker", () => {
    expect(workerSafeIntegrations(defaults).map((i) => i.name)).toEqual([
      "InboundFilters",
      "FunctionToString",
      "LinkedErrors",
      "RequestData",
      "NodeSystemError",
      "Console",
    ]);
  });

  it("drops the Node hooks that only cost the first request", () => {
    expect([...WORKER_IDLE_INTEGRATIONS].sort()).toEqual([
      "ChildProcess",
      "ConversationId",
      "Http",
      "NodeFetch",
      "OnUncaughtException",
      "OnUnhandledRejection",
      "ProcessSession",
    ]);
  });

  it("names exactly the four Node defaults that stall on Workers", () => {
    expect([...WORKER_UNSAFE_INTEGRATIONS].sort()).toEqual([
      "Context",
      "ContextLines",
      "LocalVariablesAsync",
      "Modules",
    ]);
  });
});
