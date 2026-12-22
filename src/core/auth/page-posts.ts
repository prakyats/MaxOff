import {
  CONFIRM_LINK_PATH,
  FORGOT_PASSWORD_PATH,
  isFilePath,
  isPublicPath,
  isUploadPagePath,
  LOGIN_PATH,
} from "./paths";

/**
 * Which POSTs the app takes (v7.5; ARCHITECTURE §18.5). Every tap that saves something is a server
 * action: a POST to the page it was made on. Who may send one, and how long it may be, is settled in
 * the proxy, from the address, the headers and the session check it already makes:
 *
 * - **a member's page** (and any address nobody listed here): a signed-in person's goes on; signed
 *   out, the page stays as it is and says so (`signed-out.ts`);
 * - **the three pages with a form for people without a session** (sign in, forgot password, a
 *   one-time link's Continue): it goes on up to `PUBLIC_POST_MAX_BYTES`;
 * - **an address with no form of its own** (the API and the other route handlers, the upload page,
 *   `/offline`, a file): never an action. The handlers read their own JSON as before.
 */
export type PostNeeds =
  /** Goes on as it is. */
  | "nothing"
  /** Goes on when its body is short (`PUBLIC_POST_MAX_BYTES`). */
  | "short-body"
  /** Goes on for a signed-in person. */
  | "session"
  /** Nothing here takes it. */
  | "refused";

/** An email, a password, a link's two values and where to go next: 3 KB at their longest. */
export const PUBLIC_POST_MAX_BYTES = 16 * 1024;

/**
 * While Auth can't be asked, a person with a session still goes on (they are signed in, 2.6), and
 * only a body longer than anything a screen sends is held back.
 */
export const UNCHECKED_POST_MAX_BYTES = 128 * 1024;

const PUBLIC_FORM_PAGES: ReadonlySet<string> = new Set([
  LOGIN_PATH,
  FORGOT_PASSWORD_PATH,
  CONFIRM_LINK_PATH,
]);

/** A page's action, by the two signs Next reads one by: its header, or a form's body. */
function isActionPost(headers: Headers): boolean {
  return (
    headers.has("next-action") ||
    (headers.get("content-type") ?? "").toLowerCase().includes("multipart/form-data")
  );
}

export function postNeeds(pathname: string, headers: Headers): PostNeeds {
  if (isFilePath(pathname) || isUploadPagePath(pathname)) return "refused";
  // Every form of the app is sent by its own script, so it always carries the header.
  if (PUBLIC_FORM_PAGES.has(pathname)) return headers.has("next-action") ? "short-body" : "refused";
  if (pathname === "/offline") return "refused";
  // What is left of the public paths are route handlers (`/api/*`, `/auth/signout`, diagnostics).
  if (isPublicPath(pathname)) return isActionPost(headers) ? "refused" : "nothing";
  return "session";
}

/**
 * Whether a body is at most `max` bytes: by the length it states, or counted when it states none (a
 * browser always states one; Next passing an action on to another of its pages does not).
 */
export async function bodyWithin(request: Request, max: number): Promise<boolean> {
  const stated = request.headers.get("content-length");
  if (stated !== null) return /^\d+$/.test(stated) && Number(stated) <= max;
  if (!request.body) return true;
  const reader = request.body.getReader();
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return true;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return false;
    }
  }
}
