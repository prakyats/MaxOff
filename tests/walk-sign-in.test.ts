import { beforeEach, describe, expect, it, vi } from "vitest";

const { stagingSession, end, writeFileSync } = vi.hoisted(() => ({
  stagingSession: vi.fn(),
  end: vi.fn(),
  writeFileSync: vi.fn(),
}));
vi.mock("../scripts/lib/staging-signin.mjs", () => ({ stagingSession }));
vi.mock("node:fs", () => ({ mkdirSync: vi.fn(), writeFileSync }));

import signIn from "../e2e/walks/sign-in";

/** Playwright calls what the global setup returns once the run is over, passed or failed. */
describe("the walk's sign-in", () => {
  beforeEach(() => vi.clearAllMocks());

  it("keeps the cookies for the run, and ends the session after it", async () => {
    stagingSession.mockResolvedValue({ cookies: [{ name: "c" }], end });
    const teardown = await signIn();
    expect(writeFileSync.mock.calls.map(([path]) => path)).toEqual(["e2e/.auth/walk.json"]);
    expect(end).not.toHaveBeenCalled();
    await teardown();
    expect(end).toHaveBeenCalledTimes(1);
  });

  it("says so when the session could not be ended", async () => {
    stagingSession.mockResolvedValue({ cookies: [], end });
    end.mockRejectedValue(new Error("sign-out failed: unavailable"));
    await expect((await signIn())()).rejects.toThrow("sign-out failed");
  });
});
