import { beforeEach, describe, expect, it, vi } from "vitest";

const reads = vi.hoisted(() => ({
  getCurrentMember: vi.fn(),
  assertPermission: vi.fn(),
  getSettings: vi.fn(),
  listHolidays: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/core/auth/server", () => ({ getCurrentMember: reads.getCurrentMember }));
vi.mock("@/core/permissions/server", () => ({ assertPermission: reads.assertPermission }));
vi.mock("@/core/observability/capture", () => ({
  captureException: () => "event-1",
  flushCaptured: async () => {},
}));
vi.mock("@/modules/settings", () => ({
  getSettings: reads.getSettings,
  listHolidays: reads.listHolidays,
}));

import { AppError } from "@/core/errors";

import { GET } from "./route";

const URL = "https://app.example/api/client-work/date-picks";

/** v3.16 Set dates reads its quick picks as it opens: the next 3 working days from Settings. */
describe("GET /api/client-work/date-picks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    // Thursday 17 Dec 2026, 10:00 IST.
    vi.setSystemTime(new Date("2026-12-17T04:30:00Z"));
    reads.getCurrentMember.mockResolvedValue({ id: "admin" });
    reads.assertPermission.mockResolvedValue(undefined);
    reads.getSettings.mockResolvedValue({ weeklyOffDays: [0] });
    reads.listHolidays.mockResolvedValue([{ id: "h", date: "2026-12-21", name: "Holiday" }]);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("answers the next 3 working days after today, days off and holidays skipped", async () => {
    const response = await GET(new Request(URL));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      data: [
        { date: "2026-12-18", label: "Fri 18 Dec" },
        { date: "2026-12-19", label: "Sat 19 Dec" },
        { date: "2026-12-22", label: "Tue 22 Dec" },
      ],
    });
    expect(reads.assertPermission).toHaveBeenCalledWith("projects.manage");
  });

  it("refuses a signed-out caller, and whoever may not set dates", async () => {
    reads.getCurrentMember.mockResolvedValueOnce(null);
    expect((await GET(new Request(URL))).status).toBe(401);
    reads.assertPermission.mockRejectedValueOnce(new AppError("FORBIDDEN"));
    expect((await GET(new Request(URL))).status).toBe(403);
    expect(reads.getSettings).toHaveBeenCalledTimes(0);
  });
});
