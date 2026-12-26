import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc, captureException, flushCaptured } = vi.hoisted(() => ({
  rpc: vi.fn(),
  captureException: vi.fn(),
  flushCaptured: vi.fn(async () => undefined),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/core/db/service", () => ({ createServiceSupabase: () => ({ rpc }) }));
vi.mock("@/core/observability/capture", () => ({ captureException, flushCaptured }));

import { jobRan, JobStoppedError, reportStoppedJobs, type TimedJob } from "./job-runs";

const file = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../../../${path}`, import.meta.url)), "utf8");
/** Each job, and the route the timer calls for it. */
const JOBS: Record<TimedJob, string> = {
  push_dispatch: "push-dispatch",
  upload_watch: "upload-watch",
  drive_copy: "drive-copy",
};

beforeEach(() => {
  vi.clearAllMocks();
  rpc.mockResolvedValue({ data: null, error: null });
});

describe("the every-minute jobs say when they were called", () => {
  it("covers every job of that timer, in the Worker, its route and the database alike", () => {
    const routes = /"\* \* \* \* \*": \[([^\]]*)\]/.exec(file("worker/entry.js"))![1]!;
    expect([...routes.matchAll(/\/api\/cron\/([a-z-]+)/g)].map((found) => found[1]).sort()).toEqual(
      Object.values(JOBS).sort(),
    );
    const migration = file("supabase/migrations/20261225202000_v55_job_runs.sql");
    for (const [job, route] of Object.entries(JOBS)) {
      expect(file(`src/app/api/cron/${route}/route.ts`)).toContain(`await jobRan("${job}")`);
      expect(migration).toContain(`('${job}', interval`);
    }
  });

  it("never stops the job when that can't be written", async () => {
    await jobRan("push_dispatch");
    expect(rpc).toHaveBeenCalledExactlyOnceWith("job_ran", { p_job: "push_dispatch" });
    expect(captureException).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: null, error: new Error("no database") });
    await expect(jobRan("push_dispatch")).resolves.toBeUndefined();
    expect(captureException).toHaveBeenCalledOnce();
  });
});

describe("one that stopped is told to us", () => {
  it("by its name, as an issue of its own for each outage, and sent before the request ends", async () => {
    rpc.mockResolvedValue({
      data: [
        { job: "push_dispatch", ran_at: "2026-12-22T09:00:00Z" },
        { job: "drive_copy", ran_at: "2026-12-22T09:01:00Z" },
      ],
      error: null,
    });
    await reportStoppedJobs();
    expect(captureException.mock.calls).toEqual([
      [
        new JobStoppedError("push_dispatch"),
        { fingerprint: ["job-stopped", "push_dispatch", "2026-12-22T09:00:00Z"] },
      ],
      [
        new JobStoppedError("drive_copy"),
        { fingerprint: ["job-stopped", "drive_copy", "2026-12-22T09:01:00Z"] },
      ],
    ]);
    expect(flushCaptured).toHaveBeenCalledOnce();
  });

  it("says nothing while all run, and never throws", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    await reportStoppedJobs();
    expect(captureException).not.toHaveBeenCalled();
    rpc.mockRejectedValue(new Error("no database"));
    await expect(reportStoppedJobs()).resolves.toBeUndefined();
    expect(captureException).toHaveBeenCalledOnce();
  });
});
