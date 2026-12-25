import { beforeEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/core/db/server", () => ({ createServerSupabase: async () => ({ rpc }) }));

import { APP_SPEED_AT_ONCE, LONGEST_OPEN_MS } from "@/core/observability/screen-speed";

import { countAppSpeed } from "../actions/background";

/** A phone's or a laptop's times (`POST /api/app-speed`, ARCHITECTURE §18.4): counted without a name. */
describe("countAppSpeed", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpc.mockResolvedValue({ data: null, error: null });
  });

  it("counts each screen's times under the version the phone ran, and says nothing else", async () => {
    const times = { "/calendar": [340], "/tasks/:id": [0, 180, LONGEST_OPEN_MS] };
    expect(await countAppSpeed({ version: "v4.12.0", times })).toBeNull();
    expect(rpc.mock.calls).toEqual([["app_speed_add", { p_version: "v4.12.0", p_times: times }]]);
  });

  it("counts a laptop's apart, by the word it sends them under", async () => {
    const laptop = { "/calendar": [190], "/tasks": [110, 140] };
    expect(await countAppSpeed({ version: "v4.28.0", laptop })).toBeNull();
    expect(rpc.mock.calls).toEqual([
      ["app_speed_add_laptop", { p_version: "v4.28.0", p_times: laptop }],
    ]);
    await expect(countAppSpeed({ version: "v1", laptop: { "/tasks": [-1] } })).rejects.toThrow();
  });

  it("drops anything else a phone would say about itself", async () => {
    await countAppSpeed({ version: "v1", times: { "/tasks": [180] }, member: "Asha", at: "10:42" });
    expect(rpc).toHaveBeenCalledWith("app_speed_add", {
      p_version: "v1",
      p_times: { "/tasks": [180] },
    });
  });

  it("leaves out a screen that is not timed here and keeps the others", async () => {
    await countAppSpeed({
      version: "v4.11.0",
      times: { "/tasks": [180], "/a-screen-of-before": [90], "/reports/revenue": [70], "/me": [] },
    });
    expect(rpc).toHaveBeenCalledWith("app_speed_add", {
      p_version: "v4.11.0",
      p_times: { "/tasks": [180] },
    });
    rpc.mockClear();
    expect(await countAppSpeed({ version: "v4.11.0", times: { "/before": [90] } })).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses what is no list of times, before the database", async () => {
    for (const input of [
      null,
      "v1",
      {},
      { version: "v1" },
      { version: "", times: { "/tasks": [180] } },
      { version: "v".repeat(41), times: { "/tasks": [180] } },
      { version: "v1", times: [180] },
      { version: "v1", times: { "/tasks": 180 } },
      { version: "v1", times: { "/tasks": ["180"] } },
      { version: "v1", times: { "/tasks": [180.5] } },
      { version: "v1", times: { "/tasks": [-1] } },
      { version: "v1", times: { "/tasks": [LONGEST_OPEN_MS + 1] } },
      { version: "v1", times: { "/tasks": Array(APP_SPEED_AT_ONCE + 1).fill(180) } },
    ]) {
      await expect(countAppSpeed(input), JSON.stringify(input)).rejects.toBeInstanceOf(ZodError);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("passes the database's refusal on", async () => {
    const error = { code: "P0001", message: "UNAUTHENTICATED", details: "Sign in again." };
    rpc.mockResolvedValueOnce({ data: null, error });
    await expect(countAppSpeed({ version: "v1", times: { "/tasks": [180] } })).rejects.toBe(error);
  });
});
