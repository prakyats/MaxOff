/**
 * The server's database timeout as an error (v7.0 unit 2; the timeout itself is
 * `core/db/timeout.ts`): the marker its error carries, how to know it, and what the person reads.
 */
export const DB_TIMEOUT_MARKER = "MaxOff database request timed out";
/** The platform's own words when the limit falls while an answer's body is still coming in. */
const CUT_OFF_HALFWAY = "aborted due to timeout";

/**
 * The database may still finish what it was asked, so it reads as a lost reply does
 * (`NETWORK_ERROR_CREATE_MESSAGE`): never a plain "Try again", which on a create without a request
 * key could make it twice.
 */
export const DB_TIMEOUT_MESSAGE =
  "MaxOff took too long to answer, so it may or may not have been saved. Check before trying again.";

/** A PostgREST answer (postgrest-js reports it as `TimeoutError: <marker>`), or a thrown error. */
export function isDbTimeout(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const message = (error as { message?: unknown }).message;
  return (
    typeof message === "string" &&
    (message.includes(DB_TIMEOUT_MARKER) || message.includes(CUT_OFF_HALFWAY))
  );
}
