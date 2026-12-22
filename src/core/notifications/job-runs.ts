import "server-only";

import { createServiceSupabase } from "@/core/db/service";
import { captureException, flushCaptured } from "@/core/observability/capture";

/**
 * The jobs on the Worker's every-minute timer (`worker/index.js`; WORKFLOWS §8). One that fails reports it; one that
 * is never called can't. So each says when it was called (`job_runs`, which also holds how long it may be quiet), and an
 * ordinary request asks which have stopped: the health check a monitor makes every five minutes, and a person's tap
 * on a pasted Drive link. It is ours to put right, so it is told to us and never to people.
 */
export type TimedJob = "push_dispatch" | "upload_watch" | "drive_copy";

/** The timer called this job: said before the job does anything. Never stops the job. */
export async function jobRan(job: TimedJob): Promise<void> {
  try {
    const { error } = await createServiceSupabase().rpc("job_ran", { p_job: job });
    if (error) throw error;
  } catch (error) {
    captureException(error);
  }
}

export class JobStoppedError extends Error {
  constructor(job: string) {
    super(`${job} has stopped: the Worker's every-minute timer doesn't call it any more`);
    this.name = "JobStoppedError";
  }
}

/**
 * Tells us of the jobs that have stopped: once an outage, however many requests ask (the database marks it), and as an
 * issue of its own each time, so the alert for a new issue goes out again next time. Never throws; sends before it ends.
 */
export async function reportStoppedJobs(): Promise<void> {
  try {
    const { data, error } = await createServiceSupabase().rpc("jobs_stopped");
    if (error) throw error;
    for (const { job, ran_at } of data ?? []) {
      captureException(new JobStoppedError(job), { fingerprint: ["job-stopped", job, ran_at] });
    }
  } catch (error) {
    captureException(error);
  }
  await flushCaptured();
}
