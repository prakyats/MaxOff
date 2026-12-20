import { captureException, flushCaptured } from "./capture";

/**
 * Errors that escape the Worker's own entry (`worker/index.js`): the 1101 ("Worker threw
 * exception"; issue #52, IDEAS "Exceptions outside Next are not reported", owner 19 Dec 2026).
 * Next reports what fails inside a request (`onRequestError`), but an exception thrown by
 * OpenNext's handler, by the Next server's start-up on a cold isolate, or by the cron entry never
 * reached Sentry, so the walk's 1101s showed nothing there.
 *
 * The wrapper sends ONE event and rethrows the same error, so Cloudflare answers exactly as
 * before (the 1101, the cron's failed invocation, Workers Logs' own line). It goes through the
 * existing setup: `@sentry/nextjs` shares one client per isolate, the one the Next server
 * initialised with the scrubber and the fetch transport, and the Worker's debug id is already
 * registered first in the bundle (`scripts/lib/worker-sourcemaps.mjs`), so frames map like any
 * server event. With no client yet (Sentry off, or the throw came before the server's
 * `instrumentation.ts` ran), capturing is a no-op and Workers Logs keeps the stack.
 *
 * Only the method and the path are attached, never the query (`/auth/confirm?token_hash=…`) or
 * headers. Reporting never throws: a failure to report can't hide or replace the original error.
 */

/** What the report sends with the error. */
export interface EntryContext {
  handler: "fetch" | "scheduled";
  method?: string | undefined;
  path?: string | undefined;
  cron?: string | undefined;
}

/** The two calls the wrapper makes; tests pass their own. */
export interface EntryReporter {
  capture: (error: unknown, context: EntryContext) => void;
  /** Waits for the event to leave, at most a couple of seconds; never rejects. */
  flush: () => Promise<void>;
}

export const sentryEntryReporter: EntryReporter = {
  capture: (error, context) => {
    captureException(error, {
      tags: { entry: context.handler, ...(context.cron ? { cron: context.cron } : {}) },
      extra: { ...context },
      level: "fatal",
    });
  },
  flush: () => flushCaptured(2000),
};

/** The path of a request URL without its query or fragment; undefined if it can't be read. */
export function pathOf(url: string): string | undefined {
  try {
    return new URL(url).pathname;
  } catch {
    return undefined;
  }
}

/** Sends one event for an escaped error and waits for it to leave. Never throws. */
export async function reportEntryError(
  error: unknown,
  context: EntryContext,
  reporter: EntryReporter = sentryEntryReporter,
): Promise<void> {
  try {
    reporter.capture(error, context);
    await reporter.flush();
  } catch {
    // Reporting must never turn one failure into another.
  }
}

/** The shape of the Worker's default export that the wrapper touches. */
export interface EntryWorker<Env, Ctx> {
  fetch: (request: Request, env: Env, ctx: Ctx) => Response | Promise<Response>;
  scheduled: (controller: { cron: string }, env: Env, ctx: Ctx) => void | Promise<void>;
}

/**
 * The Worker with `fetch` and `scheduled` wrapped: an exception (thrown or rejected) is reported
 * once, then rethrown unchanged. Answers and other properties are untouched.
 */
export function withEntryReport<
  Env = unknown,
  Ctx = unknown,
  W extends EntryWorker<Env, Ctx> = EntryWorker<Env, Ctx>,
>(
  worker: W,
  reporter: EntryReporter = sentryEntryReporter,
): Omit<W, "fetch" | "scheduled"> & EntryWorker<Env, Ctx> {
  return {
    ...worker,
    async fetch(request: Request, env: Env, ctx: Ctx) {
      try {
        return await worker.fetch(request, env, ctx);
      } catch (error) {
        await reportEntryError(
          error,
          { handler: "fetch", method: request.method, path: pathOf(request.url) },
          reporter,
        );
        throw error;
      }
    },
    async scheduled(controller: { cron: string }, env: Env, ctx: Ctx) {
      try {
        await worker.scheduled(controller, env, ctx);
      } catch (error) {
        await reportEntryError(error, { handler: "scheduled", cron: controller.cron }, reporter);
        throw error;
      }
    },
  };
}
