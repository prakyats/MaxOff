import { cronAuthorised } from "@/core/http/cron-auth";
import { jobRan } from "@/core/notifications/job-runs";
import { captureException, flushCaptured } from "@/core/observability/capture";
import { driveCopyJob } from "@/modules/drive-links";

/**
 * `drive_copy` (v5.5, WORKFLOWS §8): every minute, the Worker's `scheduled` handler (`worker/index.js`) calls this
 * route with the shared cron secret; nothing else may. It looks at the Google Drive links people pasted, lists what
 * is behind them and copies it on Google's side into each task's folder, a little at a time. Safe to call again
 * at any moment: a link is held by one run, and a copy asked for is looked for before it is asked for twice.
 * What failed is sent before the answer: a Worker drops whatever is still on its way when it returns.
 */
export async function POST(request: Request): Promise<Response> {
  if (!cronAuthorised(request)) return Response.json({ error: "UNAUTHORIZED" }, { status: 401 });
  await jobRan("drive_copy");
  try {
    const report = await driveCopyJob();
    await flushCaptured();
    return Response.json({ job: "drive_copy", ...report });
  } catch (error) {
    const eventId = captureException(error);
    console.error(`[cron] drive_copy failed (sentry event ${eventId})`);
    await flushCaptured();
    return Response.json({ error: "INTERNAL", eventId }, { status: 500 });
  }
}
