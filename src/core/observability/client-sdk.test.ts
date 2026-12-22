import { afterEach, describe, expect, it, vi } from "vitest";

import { browserIntegrations, initClientSdk } from "./client-sdk";

const { init, startScreenSpeed } = vi.hoisted(() => ({ init: vi.fn(), startScreenSpeed: vi.fn() }));
vi.mock("@sentry/nextjs", () => ({ init }));
vi.mock("./screen-speed-sdk", () => ({ startScreenSpeed }));

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("the browser SDK (ARCHITECTURE §18.2: errors only)", () => {
  // @sentry/nextjs 10's browser defaults, as `getDefaultIntegrations({})` lists them.
  const defaults = [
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
    "BrowserSession",
    "BrowserTracing",
    "NextjsClientStackFrameNormalization",
  ].map((name) => ({ name }));

  it("sends no session on a tap, and keeps everything that captures and describes an error", () => {
    const kept = browserIntegrations(defaults).map(({ name }) => name);
    expect(kept).toEqual(defaults.map(({ name }) => name).filter((n) => n !== "BrowserSession"));
  });

  it("starts with them, then starts the phone speed with this build's version", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_VERSION", "v4.11.0");
    initClientSdk();
    expect(init).toHaveBeenCalledWith(
      expect.objectContaining({ integrations: browserIntegrations, enableMetrics: true }),
    );
    expect(startScreenSpeed).toHaveBeenCalledWith(expect.anything(), "v4.11.0");
  });

  it("still reports errors in a browser that cannot time anything", () => {
    startScreenSpeed.mockImplementationOnce(() => {
      throw new Error("PerformanceObserver is not defined");
    });
    expect(() => initClientSdk()).not.toThrow();
  });
});
