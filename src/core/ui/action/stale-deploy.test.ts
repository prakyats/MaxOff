import { describe, expect, it } from "vitest";

import {
  deploymentChanged,
  isLostChunkError,
  isStaleDeployError,
  serverRunsAnotherBuild,
} from "./stale-deploy";

class UnrecognizedActionError extends Error {
  override name = "UnrecognizedActionError";
}

describe("isStaleDeployError", () => {
  it("knows an action the new server does not have", () => {
    expect(
      isStaleDeployError(
        new UnrecognizedActionError(
          'Server Action "7f3a" was not found on the server. \nRead more: https://nextjs.org/docs/messages/failed-to-find-server-action',
        ),
      ),
    ).toBe(true);
    // The message alone, as it reaches a boundary after a minifier renamed the class.
    expect(isStaleDeployError(new Error('Server Action "ab" was not found on the server.'))).toBe(
      true,
    );
  });

  it("knows a chunk the new deployment no longer serves", () => {
    const chunk = new Error("Loading chunk 812 failed.");
    chunk.name = "ChunkLoadError";
    expect(isStaleDeployError(chunk)).toBe(true);
    expect(isStaleDeployError(new Error("Loading chunk 12 failed. (error: /_next/x.js)"))).toBe(
      true,
    );
    expect(
      isStaleDeployError(new TypeError("Failed to fetch dynamically imported module: /a.js")),
    ).toBe(true);
    expect(isStaleDeployError(new TypeError("Importing a module script failed."))).toBe(true);
  });

  it("knows the walk's companion error", () => {
    expect(isStaleDeployError(new ReferenceError("__name is not defined"))).toBe(true);
  });

  it("leaves real errors and network failures to their own handling", () => {
    expect(isStaleDeployError(new Error("Failed to fetch"))).toBe(false);
    expect(isStaleDeployError(new TypeError("Cannot read properties of undefined"))).toBe(false);
    expect(isStaleDeployError(new ReferenceError("name is not defined"))).toBe(false);
    expect(isStaleDeployError(null)).toBe(false);
    expect(isStaleDeployError("was not found on the server")).toBe(false);
    expect(isStaleDeployError({ message: 42 })).toBe(false);
  });
});

describe("isLostChunkError", () => {
  it("knows a part's code that did not load, whatever browser says it", () => {
    // Turbopack's own words carry only the name.
    const chunk = new Error("Failed to load chunk /_next/static/chunks/ab.js from module 12");
    chunk.name = "ChunkLoadError";
    expect(isLostChunkError(chunk)).toBe(true);
    expect(isLostChunkError(new TypeError("Importing a module script failed."))).toBe(true);
  });

  it("is not an action the new server does not have: that one proves the deploy by itself", () => {
    expect(isLostChunkError(new UnrecognizedActionError("was not found on the server"))).toBe(
      false,
    );
    expect(isLostChunkError(new ReferenceError("__name is not defined"))).toBe(false);
    expect(isLostChunkError(new Error("Failed to fetch"))).toBe(false);
    expect(isLostChunkError(null)).toBe(false);
  });
});

describe("deploymentChanged", () => {
  it("is true only when both ids are known and differ", () => {
    expect(deploymentChanged("abc-1-1", "def-2-1")).toBe(true);
    expect(deploymentChanged("abc-1-1", "abc-1-1")).toBe(false);
    expect(deploymentChanged(undefined, "def")).toBe(false);
    expect(deploymentChanged("abc", null)).toBe(false);
    expect(deploymentChanged("", "def")).toBe(false);
  });

  it("never compares a developer's local build", () => {
    expect(deploymentChanged("local", "abc")).toBe(false);
    expect(deploymentChanged("abc", "local")).toBe(false);
  });
});

describe("serverRunsAnotherBuild (a lost lazy part asks before the notice shows)", () => {
  const answers =
    (body: unknown, status = 200) =>
    async () =>
      Response.json(body, { status });

  it("is true only when the server names another build", async () => {
    expect(await serverRunsAnotherBuild("abc-1-1", answers({ id: "def-2-1" }))).toBe(true);
    expect(await serverRunsAnotherBuild("abc-1-1", answers({ id: "abc-1-1" }))).toBe(false);
  });

  it("says it had no answer: a lost connection or an error", async () => {
    const dropped = async () => Promise.reject(new TypeError("Failed to fetch"));
    expect(await serverRunsAnotherBuild("abc-1-1", dropped)).toBeNull();
    expect(await serverRunsAnotherBuild("abc-1-1", answers({ id: "def-2-1" }, 503))).toBeNull();
  });

  it("takes a missing id on either side as no update", async () => {
    expect(await serverRunsAnotherBuild("abc-1-1", answers({ id: null }))).toBe(false);
    expect(await serverRunsAnotherBuild(undefined, answers({ id: "def-2-1" }))).toBe(false);
  });

  it("asks the deployment route itself, never a cached answer", async () => {
    const asked: unknown[] = [];
    await serverRunsAnotherBuild("abc-1-1", async (...args) => {
      asked.push(args);
      return Response.json({ id: "abc-1-1" });
    });
    expect(asked).toEqual([["/api/deployment", { cache: "no-store" }]]);
  });
});
