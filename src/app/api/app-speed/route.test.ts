import { beforeEach, describe, expect, it, vi } from "vitest";

const { getCurrentMember, countAppSpeed } = vi.hoisted(() => ({
  getCurrentMember: vi.fn(),
  countAppSpeed: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/core/auth/server", () => ({ getCurrentMember }));
vi.mock("@/core/observability/capture", () => ({
  captureException: () => "event-1",
  flushCaptured: async () => {},
}));
// What it takes and leaves out is `modules/reports/tests/background.test.ts`'s.
vi.mock("@/modules/reports", () => ({ countAppSpeed }));

import { AppError } from "@/core/errors";

import { POST } from "./route";

const ORIGIN = "https://app.example";
const TIMES = { version: "v4.12.0", times: { "/tasks": [180, 210] } };

function put(body: string, origin: string | null = ORIGIN): Promise<Response> {
  const headers = new Headers({ "content-type": "application/json" });
  if (origin !== null) headers.set("origin", origin);
  return POST(new Request(`${ORIGIN}/api/app-speed`, { method: "POST", headers, body }));
}

/** A phone's times, as MaxOff is put away (ARCHITECTURE §18.4). */
describe("POST /api/app-speed", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCurrentMember.mockResolvedValue({ id: "m1" });
    countAppSpeed.mockResolvedValue(null);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("counts a member's phone's times, says nothing back and is never cached", async () => {
    const response = await put(JSON.stringify(TIMES));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, data: null });
    expect(response.headers.get("cache-control")).toBe("no-store");
    // The times alone: not whose they are.
    expect(countAppSpeed.mock.calls).toEqual([[TIMES]]);
  });

  it("refuses another origin and a signed-out phone before anything is counted", async () => {
    expect((await put(JSON.stringify(TIMES), "https://evil.example")).status).toBe(403);
    expect((await put(JSON.stringify(TIMES), null)).status).toBe(403);
    getCurrentMember.mockResolvedValueOnce(null);
    expect((await put(JSON.stringify(TIMES))).status).toBe(401);
    expect(countAppSpeed).not.toHaveBeenCalled();
  });

  it("answers a refusal or a failure as one, and hands on what it cannot read as nothing", async () => {
    countAppSpeed.mockRejectedValueOnce(new AppError("VALIDATION"));
    expect((await put("not json")).status).toBe(400);
    expect(countAppSpeed).toHaveBeenLastCalledWith(null);
    countAppSpeed.mockRejectedValueOnce(new Error("the database is away"));
    expect((await put(JSON.stringify(TIMES))).status).toBe(500);
  });
});
