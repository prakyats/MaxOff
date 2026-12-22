import { beforeEach, describe, expect, it, vi } from "vitest";

const { cronAuthorised, driveCopyJob, flushCaptured } = vi.hoisted(() => ({
  cronAuthorised: vi.fn(() => true),
  driveCopyJob: vi.fn(),
  flushCaptured: vi.fn(async () => undefined),
}));

vi.mock("@/core/http/cron-auth", () => ({ cronAuthorised }));
vi.mock("@/core/observability/capture", () => ({
  captureException: () => "event-1",
  flushCaptured,
}));
vi.mock("@/modules/drive-links", () => ({ driveCopyJob }));

import { POST } from "./route";

const request = () => new Request("https://app.example/api/cron/drive-copy", { method: "POST" });

describe("the drive_copy cron route (v5.5)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("refuses a caller without the cron secret and runs nothing", async () => {
    cronAuthorised.mockReturnValueOnce(false);
    expect((await POST(request())).status).toBe(401);
    expect(driveCopyJob).not.toHaveBeenCalled();
  });

  it("answers the job's report: counts only", async () => {
    driveCopyJob.mockResolvedValue({ on: true, links: 1, copied: 12, held: 0 });
    const response = await POST(request());
    expect(await response.json()).toEqual({
      job: "drive_copy",
      on: true,
      links: 1,
      copied: 12,
      held: 0,
    });
    expect(flushCaptured).not.toHaveBeenCalled();
  });

  it("sends what a run reported before it answers: a Worker drops the rest", async () => {
    driveCopyJob.mockResolvedValue({ on: true, links: 1, copied: 0, held: 1 });
    await POST(request());
    expect(flushCaptured).toHaveBeenCalledOnce();
    driveCopyJob.mockRejectedValue(new Error("boom"));
    const response = await POST(request());
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "INTERNAL", eventId: "event-1" });
    expect(flushCaptured).toHaveBeenCalledTimes(2);
  });
});
