import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentMember: vi.fn(),
  assertPermission: vi.fn(),
  readClientRevenueMonth: vi.fn(),
  captureException: vi.fn(() => "event-1"),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/core/auth/server", () => ({ getCurrentMember: mocks.getCurrentMember }));
vi.mock("@/core/observability/capture", () => ({
  captureException: mocks.captureException,
  flushCaptured: async () => {},
}));
vi.mock("@/core/permissions/server", () => ({ assertPermission: mocks.assertPermission }));
vi.mock("@/modules/revenue/data/revenue", () => ({
  readClientRevenueMonth: mocks.readClientRevenueMonth,
  readRevenueMonth: vi.fn(),
  readRevenueMonths: vi.fn(),
}));

import { AppError } from "@/core/errors";

import { GET } from "./route";

const CLIENT = "11111111-1111-4111-8111-111111111111";
const address = (query: string) =>
  new Request(`https://app.example/api/revenue/client-month${query}`);
/** Two lines of the client's month: a retainer half done, and a film not started and not priced. */
const MONTH = {
  month: "2026-12-01",
  lines: [
    {
      kind: "cycle",
      amount: 40000,
      potential: 40000,
      achieved: 12000,
      remaining: 28000,
      closedNotAchieved: 0,
      notPricedCount: 1,
      held: false,
    },
    {
      kind: "project",
      amount: null,
      potential: 0,
      achieved: 0,
      remaining: 0,
      closedNotAchieved: 0,
      held: false,
    },
  ],
};

/** The Owner's money line on a client (v4.16): read on Show alone, never kept, the Owner only. */
describe("GET /api/revenue/client-month", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentMember.mockResolvedValue({ id: "owner" });
    mocks.assertPermission.mockResolvedValue({ id: "owner" });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("answers the Owner that client's totals, added up as the Revenue page does, never kept", async () => {
    mocks.readClientRevenueMonth.mockResolvedValue(MONTH);
    const response = await GET(address(`?client=${CLIENT}`));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      ok: true,
      data: {
        month: "2026-12-01",
        potential: 40000,
        achieved: 12000,
        remaining: 28000,
        onHold: 0,
        closedNotAchieved: 0,
        notPriced: 1,
        noAmount: 1,
      },
    });
    expect(mocks.assertPermission).toHaveBeenCalledWith("finance.view");
    expect(mocks.readClientRevenueMonth).toHaveBeenCalledWith(CLIENT);
  });

  it("refuses a signed-out caller, an Admin and Crew before any read, with no figure", async () => {
    mocks.getCurrentMember.mockResolvedValueOnce(null);
    expect((await GET(address(`?client=${CLIENT}`))).status).toBe(401);
    expect(mocks.assertPermission).not.toHaveBeenCalled();
    mocks.assertPermission.mockRejectedValueOnce(new AppError("FORBIDDEN"));
    const refused = await GET(address(`?client=${CLIENT}`));
    expect(refused.status).toBe(403);
    expect(refused.headers.get("cache-control")).toBe("no-store");
    expect(await refused.text()).not.toMatch(/₹|\d{4,}/);
    expect(mocks.readClientRevenueMonth).not.toHaveBeenCalled();
  });

  it.each(["", "?client=", "?client=not-an-id"])("asks for one client (%s)", async (query) => {
    expect((await GET(address(query))).status).toBe(400);
    expect(mocks.readClientRevenueMonth).not.toHaveBeenCalled();
  });

  it("says only that it failed when the read does, and reports it with no figure", async () => {
    mocks.readClientRevenueMonth.mockRejectedValue(
      new Error("The revenue read's month is missing."),
    );
    const failed = await GET(address(`?client=${CLIENT}`));
    expect(failed.status).toBe(500);
    expect(await failed.text()).not.toMatch(/₹|\d{4,}|revenue read/);
    expect(JSON.stringify(mocks.captureException.mock.calls)).not.toMatch(/₹|\d{5,}/);
  });
});
