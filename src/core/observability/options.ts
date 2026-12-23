import { observabilityEnv } from "./env";
import { scrubMetric } from "./screen-speed";
import { scrubBreadcrumb, scrubEvent } from "./scrub";

export type SentryRuntime = "server" | "edge" | "client";

/**
 * The options every `Sentry.init` shares (ARCHITECTURE §18). Errors only: no tracing, no
 * session replay, no profiling, no PII. With no DSN the SDK stays off, so local runs and CI
 * never talk to Sentry. The one thing beside errors is the browser's phone speed: two times per
 * screen opened, as metrics, with nothing personal on them (`screen-speed.ts`).
 */
export function sentryOptions(runtime: SentryRuntime) {
  const env = observabilityEnv();
  return {
    dsn: env.dsn ?? "",
    enabled: env.dsn !== undefined,
    environment: env.appEnv,
    sendDefaultPii: false,
    tracesSampleRate: 0,
    maxBreadcrumbs: 30,
    initialScope: { tags: { runtime } },
    // Never `debug: true` here: the SDK logger prints the raw, unscrubbed event message to
    // Workers Logs. To troubleshoot the pipeline, add it on a branch, deploy to staging, and
    // remove it again (see PROGRESS.md, phase 0 review).
    debug: false,
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
    enableMetrics: runtime === "client",
    beforeSendMetric: scrubMetric,
    // The SDK's own tally of what it did not send (with tracing at 0, one for every screen opened).
    sendClientReports: false,
  };
}
