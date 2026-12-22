import { beforeEach, describe, expect, it, vi } from "vitest";

const { after, databaseReachable, reportStoppedJobs } = vi.hoisted(() => ({
  after: vi.fn(),
  databaseReachable: vi.fn(),
  reportStoppedJobs: vi.fn(async () => undefined),
}));
vi.mock("next/server", () => ({ after }));
vi.mock("@/core/db/health", () => ({ databaseReachable }));
vi.mock("@/core/notifications/job-runs", () => ({ reportStoppedJobs }));

import { GET } from "./route";

describe("the health check a monitor makes every five minutes", () => {
  beforeEach(() => vi.clearAllMocks());

  it("answers as before, and looks for a timer that stopped only after its answer", async () => {
    databaseReachable.mockResolvedValue(true);
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("ok");
    expect(reportStoppedJobs).not.toHaveBeenCalled();
    expect(after).toHaveBeenCalledExactlyOnceWith(reportStoppedJobs);
  });

  it("asks nothing more of a database that doesn't answer", async () => {
    databaseReachable.mockResolvedValue(false);
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.text()).toBe("unavailable");
    expect(after).not.toHaveBeenCalled();
  });
});
