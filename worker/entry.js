// What the Worker does around OpenNext's handler (`worker/index.js`): the canonical host, the closed
// image route, how long a request may be, and the cron triggers.
import { withinBodyLimit } from "../src/core/http/body-limit.ts";
import { canonicalRedirectUrl } from "../src/core/http/canonical-host.ts";
import { isImageOptimizerRequest } from "../src/core/http/image-optimizer.ts";

/** The security headers a redirect the Worker answers itself still carries (ARCHITECTURE §18.3). */
const REDIRECT_HEADERS = {
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
  "Cache-Control": "no-store",
};

/**
 * Cron expression → the job routes it runs (WORKFLOWS §8, `worker` rows). One trigger may run
 * several jobs: each is its own request, so one failing never stops the others.
 */
const CRON_ROUTES = {
  // 03:00 IST = 21:30 UTC, daily.
  "30 21 * * *": ["/api/cron/storage-cleanup"],
  // Every minute (5.2): queued push and email deliveries, retries, the 07:00 IST quiet-hours
  // summary. v4.5: `upload_watch`, Google's offsets of quiet upload-link sessions and the signals.
  // v5.5: `drive_copy`, what is behind the pasted Google Drive links.
  "* * * * *": ["/api/cron/push-dispatch", "/api/cron/upload-watch", "/api/cron/drive-copy"],
  // 09:05 IST = 03:35 UTC, daily (v4.0): the connected Google Drive's space, alerts at 80 % / 90 %;
  // v4.5: the daily "Removed in Drive" check of upload-link files.
  "35 3 * * *": ["/api/cron/drive-space-check"],
};

/** The jobs' own requests: a service binding routes by binding, not by name, so any address does. */
const JOB_ORIGIN = "https://maxoff.internal";

/**
 * OpenNext notes an isolate's first request's address, and Next uses it when it passes a tap on to
 * another of its pages, or fetches the page an action redirects to. When that first request was a
 * job's, the address is a placeholder nobody answers at: the next person's request puts theirs there.
 *
 * @param {string} requestUrl
 */
function noteAddress(requestUrl) {
  const { origin } = new URL(requestUrl);
  if (process.env.__NEXT_PRIVATE_ORIGIN === JOB_ORIGIN) process.env.__NEXT_PRIVATE_ORIGIN = origin;
}

/**
 * The Worker's two handlers around OpenNext's own, which `worker/index.js` passes in (a test passes
 * a stand-in: `tests/worker-entry.test.ts`).
 *
 * @param {{ fetch: (request: Request, env: Record<string, unknown>, ctx: ExecutionContext) => Response | Promise<Response> }} openNext
 */
export const createEntry = (openNext) => ({
  /**
   * Production only (3c.1, kickoff 3c decision 3a): `CANONICAL_HOST` is a `vars` entry of the
   * production environment in `wrangler.jsonc`, so a request on `maxoff.pixoraclips.workers.dev`
   * is sent to the same path on `https://app.maxoff.in` with one 308. Staging and the branch
   * previews have no such var and are served as they are.
   *
   * @param {Request} request
   * @param {Record<string, unknown>} env
   * @param {ExecutionContext} ctx
   */
  async fetch(request, env, ctx) {
    const canonical = typeof env.CANONICAL_HOST === "string" ? env.CANONICAL_HOST : undefined;
    const target = canonicalRedirectUrl(request.url, canonical);
    if (target) {
      return new Response(null, {
        status: 308,
        headers: { ...REDIRECT_HEADERS, Location: target },
      });
    }
    // The image optimizer is closed (v2.0.1, `src/core/http/image-optimizer.ts`): OpenNext would
    // answer `/_next/image` itself, before the Next server and without reading
    // `images.unoptimized`, so it is refused here, first.
    if (isImageOptimizerRequest(request.url)) {
      return new Response("Not found", {
        status: 404,
        headers: { ...REDIRECT_HEADERS, "Content-Type": "text/plain; charset=utf-8" },
      });
    }
    // How long a body may be, before the app takes it (v7.5, `src/core/http/body-limit.ts`).
    const bounded = await withinBodyLimit(request);
    if (!bounded) {
      return new Response("Too large", {
        status: 413,
        headers: { ...REDIRECT_HEADERS, "Content-Type": "text/plain; charset=utf-8" },
      });
    }
    noteAddress(request.url);
    return openNext.fetch(bounded, env, ctx);
  },

  /**
   * @param {ScheduledController} controller
   * @param {Record<string, unknown>} env
   * @param {ExecutionContext} ctx
   */
  async scheduled(controller, env, ctx) {
    const routes = CRON_ROUTES[controller.cron];
    if (!routes) {
      console.warn(`[cron] no route for "${controller.cron}"`);
      return;
    }
    const secret = typeof env.CRON_SECRET === "string" ? env.CRON_SECRET : "";
    const self = /** @type {{ fetch: typeof fetch } | undefined} */ (env.WORKER_SELF_REFERENCE);
    if (!self) {
      console.error("[cron] WORKER_SELF_REFERENCE binding is missing");
      return;
    }
    for (const route of routes) {
      // Workers Logs records the request itself; only a refusal or a failure is worth a line.
      const run = self
        .fetch(`${JOB_ORIGIN}${route}`, {
          method: "POST",
          headers: { authorization: `Bearer ${secret}`, "x-cron": controller.cron },
        })
        .then(async (response) => {
          if (!response.ok) {
            console.warn(
              `[cron] ${route} → ${response.status} ${(await response.text()).slice(0, 500)}`,
            );
          }
        })
        .catch((error) => {
          console.error(
            `[cron] ${route} failed: ${error instanceof Error ? error.message : String(error)}`,
          );
        });
      ctx.waitUntil(run);
    }
  },
});
