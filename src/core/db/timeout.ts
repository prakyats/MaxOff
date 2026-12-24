import { DB_TIMEOUT_MARKER } from "@/core/errors/db-timeout";

export { DB_TIMEOUT_MARKER, isDbTimeout } from "@/core/errors/db-timeout";

/**
 * The server's database requests give up after 10 s (v7.0 unit 2, audit 12; ROADMAP v2.1 unit 2):
 * a Worker → Supabase request that never answers used to hold the screen or the action until the
 * Worker itself was cut off, with nothing to tell the person. Now it fails as a timeout, which the
 * action answers with "MaxOff took too long to answer, so it may or may not have been saved…"
 * (`DB_TIMEOUT_MESSAGE`) and a screen with its retryable error state.
 *
 * A write can still land after the timeout (the request is abandoned, not undone), which is why
 * the creates people make often carry a request key (`request_keys`): their Retry is answered with
 * what the first one made. A state change sent again is refused by its own state check.
 *
 * **The limit is 10 s in all, for reads too:** postgrest-js asks a failed read again three times, 1,
 * 2 and 4 s apart, except one that was aborted, so the error carries that code (`ABORT_ERR`). A
 * database that doesn't answer isn't asked again, by the library or by the session's own second
 * read (`core/auth/server.ts`): one Save would have waited a minute and a half.
 */
export const DB_TIMEOUT_MS = 10_000;

export function withTimeout(base: typeof fetch, ms: number = DB_TIMEOUT_MS): typeof fetch {
  return (input, init) => {
    const timeout = AbortSignal.timeout(ms);
    const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
    return base(input, { ...init, signal }).catch((error: unknown) => {
      if (timeout.aborted && !init?.signal?.aborted) {
        throw Object.assign(new Error(DB_TIMEOUT_MARKER), {
          name: "TimeoutError",
          code: "ABORT_ERR",
        });
      }
      throw error;
    });
  };
}
