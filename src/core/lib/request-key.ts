import { z } from "zod";

/**
 * A create's request key (v7.0 unit 2, `useRequestKey`): optional, so a caller that sends none
 * creates exactly as before. A repeat with the same key is answered with the first create's id.
 */
export const requestKeySchema = z.uuid().optional();

/**
 * What a repeat is told when its key's first create was saved with **other** details (the form was
 * changed after a lost reply): never answered as if the new details had been saved. The same words
 * as `app.request_claim()`, which says it for the `_once` functions.
 */
export const SAVED_BEFORE_MESSAGE =
  "This was already saved, with the details it had the first time. Close this and check.";

/**
 * Whether the row a key made holds everything this call sends: the plain inserts' answer to the
 * `_once` functions' hash. Empty, missing and null are the same; an object's keys have no order.
 */
export function sameDetails(
  saved: Readonly<Record<string, unknown>>,
  sent: Readonly<Record<string, unknown>>,
): boolean {
  return Object.entries(sent).every(([key, value]) => plain(saved[key]) === plain(value));
}

function plain(value: unknown): string {
  return JSON.stringify(sorted(value === undefined || value === "" ? null : value));
}

function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, item]) => [key, sorted(item)]),
  );
}
