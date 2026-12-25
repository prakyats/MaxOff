/**
 * Which paths a signed-out visitor may open, and where a sign-in may send someone. Pure, so
 * the proxy, the actions and the tests share one answer.
 */

import { SECOND_STEP_PATH } from "./second-step-paths";

export const LOGIN_PATH = "/login";
export const FORGOT_PASSWORD_PATH = "/forgot-password";
/** Where a one-time link lands: a page with one button (3cB review). */
export const CONFIRM_LINK_PATH = "/auth/confirm";
/** Where an accepted invite lands: the profile, with a welcome (WORKFLOWS §1a). */
export const WELCOME_PATH = "/me?welcome=1";

/** Pages that exist for people without a session. */
const PUBLIC_PAGES = new Set([
  LOGIN_PATH,
  FORGOT_PASSWORD_PATH,
  "/offline",
  "/robots.txt",
  "/upload",
]);

/**
 * Prefixes that never need a session: the auth link and sign-out handlers, the staging Sentry
 * diagnostic, and `/api/*`, whose handlers authenticate themselves (cron secret, webhooks).
 */
const PUBLIC_PREFIXES = ["/auth/", "/diagnostics/", "/api/"];

/**
 * The upload page's public API (v4.5, plan B5, J7): it authenticates by the link's token alone,
 * so the proxy neither reads nor refreshes a MaxOff session on it and sets no cookie.
 */
export const UPLOAD_API_PREFIX = "/api/upload/";

export function isUploadApiPath(pathname: string): boolean {
  return pathname.startsWith(UPLOAD_API_PREFIX);
}

/**
 * The upload page itself (v4.5, WORKFLOWS §5B.2; plan B5, J9): public, and like its API it never
 * reads, refreshes or sets a MaxOff session, so the page works the same from its own origin.
 */
export const UPLOAD_PAGE_PATH = "/upload";

export function isUploadPagePath(pathname: string): boolean {
  // Any case: Next's header matcher is case-insensitive, so `/Upload` also skips the global CSP
  // rule (`EVERY_PATH_BUT_UPLOAD_PAGE`) and must get the proxy's strict one (review, 26 Nov).
  return pathname.toLowerCase() === UPLOAD_PAGE_PATH;
}

/**
 * A file's address, never a page: Next's own assets, the PWA's files and images. The proxy leaves
 * a request for one alone; its first matcher (`src/proxy.ts`) is this same expression, which Next
 * needs written out there (`tests/proxy-paths.test.ts` holds the two together).
 */
const NOT_A_FILE =
  /^\/((?!_next\/static|_next\/image|icons\/|favicon.ico|manifest.webmanifest|sw.js|.*\.(?:png|svg|ico|webp|txt)$).*)$/;

export function isFilePath(pathname: string): boolean {
  return !NOT_A_FILE.test(pathname);
}

export function isPublicPath(pathname: string): boolean {
  if (PUBLIC_PAGES.has(pathname)) return true;
  return PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

/** Pages a signed-in member has no use for: they are sent home instead. */
export function isSignedOutOnlyPath(pathname: string): boolean {
  return pathname === LOGIN_PATH || pathname === FORGOT_PASSWORD_PATH;
}

const PROBE_ORIGIN = "http://maxoff.invalid";

/**
 * A `next` value is honoured only when it is a same-origin path. It is parsed the way the
 * browser will parse it (the WHATWG URL parser strips tabs and newlines before looking at
 * `//`, so a character check alone is not enough: `/\t//evil.example` resolves to
 * `https://evil.example/`). Printable ASCII only, a single leading `/`, the probe origin must
 * survive, and the sign-in pages are never a target. Anything else returns null and the caller
 * falls back to `/`. Returns the normalised path + search + hash, never the raw input.
 */
export function safeNextPath(value: string | null | undefined): string | null {
  if (!value) return null;
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  if (/[^\x21-\x7e]/.test(value) || value.includes("\\") || value.includes(":")) return null;

  let url: URL;
  try {
    url = new URL(value, PROBE_ORIGIN);
  } catch {
    return null;
  }
  if (url.origin !== PROBE_ORIGIN || url.pathname.startsWith("//")) return null;
  if (isSignedOutOnlyPath(url.pathname) || url.pathname.startsWith("/auth/")) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Where a sign-in lands (5.5; owner answers 2026-10-06, 2): a `next` the sign-in asked for wins
 * when it is safe (a deep link, as before); otherwise a new joiner whose walkthrough is unfinished
 * goes to the welcome screen, on any device, until they finish it or tap Later; everyone else, and
 * every member who joined before 5.5 (no walkthrough), goes to their home.
 */
export function signInLanding(input: {
  next: string | null | undefined;
  home: string;
  walkthroughUnfinished: boolean;
}): string {
  return safeNextPath(input.next) ?? (input.walkthroughUnfinished ? WELCOME_PATH : input.home);
}

/** The code first, then `next` when it is a safe path. */
export function secondStepPath(next: string | null | undefined): string {
  const safe = safeNextPath(next);
  return safe ? `${SECOND_STEP_PATH}?next=${encodeURIComponent(safe)}` : SECOND_STEP_PATH;
}
