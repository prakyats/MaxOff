import { describe, expect, it } from "vitest";

import { deploymentChanged, isStaleDeployError } from "./stale-deploy";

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
