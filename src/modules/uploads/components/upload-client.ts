/**
 * The upload page's side of the public API (v4.5, plan A8, B3, J7): the token from the link's
 * fragment, the device key, and the `/api/upload/*` calls. Browser only, no React.
 *
 * - The token is read from `location.hash` once, kept in this tab's `sessionStorage` (so a reload
 *   keeps working) and removed from the address bar at once: it never reaches a server log, a
 *   `Referer` or a screenshot of the address (A8).
 * - The device key is 32 random bytes kept in `localStorage` for this link only (under a name made
 *   from the token's hash, never the token), so a returning device sees its own files (Q4, B3).
 * - Every call is a `POST` of JSON to the page's own origin, the token in the body (never a header
 *   or a URL: headers may be logged by the platform, the body is not), with no
 *   cookie and no referrer, so the page works the same from a sibling origin (J9) and never carries
 *   a member's MaxOff session.
 */
import type { Result } from "@/core/errors/result";

import type { UploadEndpoint } from "../actions/public-api";
import { isTokenShaped } from "../domain/token";

const TOKEN_SLOT = "maxoff.upload.token";
const DEVICE_SLOT_PREFIX = "maxoff.upload.device.";

function base64url(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function session(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}
function local(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * The link's token: from the fragment on arrival (then cleared from the address bar), else from
 * this tab's storage after a reload. Null for anything that is not shaped like a token: the page
 * then shows the one bad-link screen without asking the server.
 */
export function readToken(): string | null {
  const fromHash = window.location.hash.replace(/^#/, "");
  if (fromHash) {
    // Not `replaceViewAddress()`: the token must leave the address bar now, before anything else
    // runs or is captured (plan A8, J4), not when the router is next idle; Next keeps its own state.
    // eslint-disable-next-line no-restricted-syntax -- the token leaves the address at once (A8).
    window.history.replaceState(window.history.state, "", window.location.pathname);
    if (!isTokenShaped(fromHash)) return null;
    try {
      session()?.setItem(TOKEN_SLOT, fromHash);
    } catch {
      // Private mode: a reload then needs the link again.
    }
    return fromHash;
  }
  let kept: string | null = null;
  try {
    kept = session()?.getItem(TOKEN_SLOT) ?? null;
  } catch {
    kept = null;
  }
  return kept && isTokenShaped(kept) ? kept : null;
}

async function slotFor(token: string): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`device:${token}`)),
  );
  return DEVICE_SLOT_PREFIX + base64url(digest.slice(0, 12));
}

/** This browser's key for this link, made on first use (B3). `fresh` makes a new one ("Not Sam?"). */
export async function deviceKey(token: string, fresh = false): Promise<string> {
  const slot = await slotFor(token);
  if (!fresh) {
    try {
      const kept = local()?.getItem(slot);
      if (kept && isTokenShaped(kept)) return kept;
    } catch {
      // No storage: a key for this visit only.
    }
  }
  const key = base64url(crypto.getRandomValues(new Uint8Array(32)));
  try {
    local()?.setItem(slot, key);
  } catch {
    // Kept in memory for this visit.
  }
  return key;
}

const UNREACHABLE: Result<never> = {
  ok: false,
  error: { code: "INTERNAL", message: "Couldn't reach the studio. Check the connection." },
};

/**
 * Until when every call waits: set only when the server answered RATE_LIMITED (owner, 10 Dec 2026:
 * "speed can't be compromised", so the page never slows itself on a guess; it backs off only when
 * the server's flood guard actually answers, for the time the answer names).
 */
let holdUntil = 0;

/** How long one call to the studio may take before it counts as unreachable. */
const CALL_TIMEOUT_MS = 20_000;

async function afterAnyHold(): Promise<void> {
  const wait = holdUntil - performance.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
}

/** One call to `/api/upload/<endpoint>`. Never rejects: a network failure is `INTERNAL`. */
export async function callUpload<T>(
  endpoint: UploadEndpoint,
  token: string,
  body: Record<string, unknown>,
): Promise<Result<T>> {
  // Our own limiter's answer (RATE_LIMITED) is waited out and asked again, a few times: a report
  // is never lost to it and no file is failed by it (walk); every call waits out the same hold. `start` and the link's own
  // calls let the page decide (a file waits, or the page says "Slow down").
  for (let attempt = 1; ; attempt += 1) {
    const answer = await callOnce<T>(endpoint, token, body);
    // Only the network's flood guard ("Carrying on in N s") holds every call (review 2, R5);
    // a limit of one file or one link is that file's to wait out.
    if (
      !answer.ok &&
      answer.error.code === "RATE_LIMITED" &&
      /Carrying on in \d+\s*s/.test(answer.error.message)
    ) {
      holdUntil = Math.max(holdUntil, performance.now() + limitedWaitMs(answer.error.message));
    }
    if (
      answer.ok ||
      answer.error.code !== "RATE_LIMITED" ||
      PAGE_DECIDES.has(endpoint) ||
      attempt >= LIMITED_TRIES
    ) {
      return answer;
    }
    await new Promise((resolve) => setTimeout(resolve, limitedWaitMs(answer.error.message)));
  }
}

/** Calls whose RATE_LIMITED answer the page handles itself. */
const PAGE_DECIDES = new Set<UploadEndpoint>(["resolve", "register", "start"]);
const LIMITED_TRIES = 4;

/** "Too many tries. Carrying on in 12 s." → 12 s (and a little), else 15 s. */
function limitedWaitMs(message: string): number {
  const seconds = Number(/(\d+)\s*s\b/.exec(message)?.[1] ?? "15");
  return (Math.min(Math.max(seconds, 1), 60) + 1) * 1000;
}

async function callOnce<T>(
  endpoint: UploadEndpoint,
  token: string,
  body: Record<string, unknown>,
): Promise<Result<T>> {
  await afterAnyHold();
  try {
    const response = await fetch(`/api/upload/${endpoint}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...body, token }),
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      // A call that hangs is given up after 20 s and answered as "couldn't reach" (review 1,
      // N10): a start is then asked again by itself, its row saying "trying again".
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
    });
    const answer = (await response.json()) as Result<T>;
    return typeof answer === "object" && answer !== null && "ok" in answer ? answer : UNREACHABLE;
  } catch {
    return UNREACHABLE;
  }
}

/** "path/name|size" for each file of the batch this device chose (walk fix R1). */
export type BatchRecord = { files: string[] };

/** The batch's own slot: the device key's slot with "batch:" before it, per link. */
async function batchSlot(token: string): Promise<string> {
  return `batch:${await slotFor(token)}`;
}

/**
 * Keeps the whole batch this device chose (paths and sizes only, never the bytes), so the page
 * after a close or a reload knows the full count ("369 of 757 arrived"). Added to as more files are
 * chosen; cleared when everything has arrived. Without storage it is simply not kept.
 */
export async function rememberBatch(token: string, keys: readonly string[]): Promise<void> {
  if (keys.length === 0) return;
  const slot = await batchSlot(token);
  try {
    const kept = readBatchFrom(local()?.getItem(slot) ?? null);
    const all = new Set([...(kept?.files ?? []), ...keys]);
    local()?.setItem(slot, JSON.stringify({ files: [...all] }));
  } catch {
    // No storage, or full: the resume screen then counts what the server knows.
  }
}

/** The batch kept for this link, or null. */
export async function readBatch(token: string): Promise<BatchRecord | null> {
  try {
    return readBatchFrom(local()?.getItem(await batchSlot(token)) ?? null);
  } catch {
    return null;
  }
}

/** Drops one file from the kept batch: the uploader removed it before sending (review 3, BS8). */
export async function dropFromBatch(token: string, key: string): Promise<void> {
  try {
    const slot = await batchSlot(token);
    const kept = readBatchFrom(local()?.getItem(slot) ?? null);
    if (!kept) return;
    const files = kept.files.filter((one) => one !== key);
    if (files.length === 0) local()?.removeItem(slot);
    else local()?.setItem(slot, JSON.stringify({ files }));
  } catch {
    // No storage: nothing kept to drop from.
  }
}

/** Forgets the batch (everything arrived). */
export async function forgetBatch(token: string): Promise<void> {
  try {
    local()?.removeItem(await batchSlot(token));
  } catch {
    // Nothing kept.
  }
}

function readBatchFrom(raw: string | null): BatchRecord | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { files?: unknown };
    return Array.isArray(parsed.files)
      ? { files: parsed.files.filter((key): key is string => typeof key === "string") }
      : null;
  } catch {
    return null;
  }
}
