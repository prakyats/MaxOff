import { describe, expect, it } from "vitest";

import { announceIfStale, appUpdatedNow } from "./app-updated";

describe("a caught lazy-import failure and the update notice (fix-startup-crash)", () => {
  it("stays quiet for an ordinary failure, turns on for a chunk from an older deploy", () => {
    announceIfStale(new Error("offline"));
    announceIfStale(null);
    expect(appUpdatedNow()).toBe(false);

    const stale = new Error("Failed to load chunk /_next/static/chunks/abc.js from module 12");
    stale.name = "ChunkLoadError";
    announceIfStale(stale);
    expect(appUpdatedNow()).toBe(true);
  });
});
