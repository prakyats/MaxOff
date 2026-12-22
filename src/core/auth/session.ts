import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import type { Database } from "@/core/db";
import { publicSupabaseEnv, sessionCookieOptions } from "@/core/db";
import { fakeGoogleOrigin } from "@/core/drive/endpoints";
import { applyResponseHeaders, uploadPageCsp } from "@/core/http/response-headers";
import { isolateTick, serverTiming } from "@/core/observability/isolate";

import { HOME_HINT_COOKIE, rootRedirect } from "./home-hint";
import {
  bodyWithin,
  postNeeds,
  PUBLIC_POST_MAX_BYTES,
  UNCHECKED_POST_MAX_BYTES,
} from "./page-posts";
import {
  LOGIN_PATH,
  isFilePath,
  isPublicPath,
  isSignedOutOnlyPath,
  isUploadApiPath,
  isUploadPagePath,
  safeNextPath,
} from "./paths";
import { classifySessionError, isAuthUnreachable } from "./session-errors";
import { SIGNED_OUT_ANSWER, SIGNED_OUT_STATUS } from "./signed-out";
import { accessTokenFrom, WARM_PATH, warmSessionVerification } from "./warm";

/**
 * What `src/proxy.ts` runs on every page request (ADR-0012):
 * 1. refreshes the Supabase session cookies, which Server Components can't write themselves;
 * 2. an optimistic redirect from the JWT alone: no session on a members-only path → `/login`
 *    with `next=`; a session on `/login` or `/forgot-password` → that `next` when it is safe, else
 *    `/`; `/` itself (the installed app's `start_url`, `/?source=pwa`: the query is dropped) →
 *    `/login`, or the role's home when the home hint names it (2.7, `home-hint.ts`), else it
 *    renders and `src/app/page.tsx` reads the member;
 * 3. every redirect it answers carries the security headers itself (3c.1, ARCHITECTURE §18.3):
 *    on the Worker a proxy redirect never reaches `next.config.ts`'s `headers()` rule.
 * (3b.1 dropped the `x-maxoff-path` header the 2.2 day gate read: nothing reads it now.)
 * 4. every response it lets through or answers carries `Server-Timing` (unit P, 2026-10-15):
 *    `claims` (the verification above, in ms: 0 when the JWT was checked locally, a round trip
 *    to GoTrue otherwise) and the isolate's state (`core/observability/isolate`), so a probe can
 *    tell a cold start from a slow Worker. Numbers only, no data.
 * 5. the warm-up (`/api/warm`, P2) passes straight through: its token is verified without a
 *    refresh, so this bundle's JWKS is cached, and nothing is redirected or written (`warm.ts`).
 * 6. the upload page (`/upload`) and its API (`/api/upload/*`, v4.5) pass straight through
 *    untouched: no session is read or refreshed and no cookie is set there (plan B5, J7, J9);
 * 7. a POST goes on when its page takes one from this person (v7.5, `page-posts.ts`), by the session
 *    check above. A request for a file goes on untouched.
 *
 * It reads no table on purpose (Next's own guidance for proxies). The decision that counts,
 * "is this an active member", is `requireMember()` in `server.ts`, run by the app layout.
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;
  const needs = request.method === "POST" ? postNeeds(pathname, request.headers) : null;
  if (needs === "refused") return refusedPost(404);
  if (needs === "short-body" && !(await bodyWithin(request, PUBLIC_POST_MAX_BYTES))) {
    return refusedPost(413);
  }
  if (isFilePath(pathname)) return NextResponse.next();
  if (pathname === WARM_PATH) return warmPassThrough(request);
  if (isUploadApiPath(pathname)) return NextResponse.next();
  if (isUploadPagePath(pathname)) return uploadPagePassThrough(request);
  const forward = () => {
    // Rebuilt after every cookie refresh: `request.cookies.set` rewrites the Cookie header.
    return NextResponse.next({ request: { headers: new Headers(request.headers) } });
  };
  let response = forward();
  const env = publicSupabaseEnv();

  const supabase = createServerClient<Database>(env.url, env.publishableKey, {
    cookieOptions: sessionCookieOptions(),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = forward();
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // Verifies the JWT (and refreshes it through the cookie adapter when it is about to expire).
  // A transient failure (GoTrue unreachable, a 5xx, a timeout) is not "signed out": the
  // request passes through untouched and `requireMember()` in the layout shows a retryable
  // error instead of sending a signed-in person to /login (2.6, owner decision 2026-09-24).
  const started = performance.now();
  const timed = (res: NextResponse) => {
    res.headers.set(
      "Server-Timing",
      serverTiming({ claims: performance.now() - started }, isolateTick()),
    );
    return res;
  };
  // The session could not be checked. A page is asked for as before; a POST goes on only when Auth
  // did not answer and the request carries a session (v7.5): anything else is no session.
  const unchecked = async (error: unknown) => {
    if (needs !== "session") return timed(response);
    if (!isAuthUnreachable(error) || !(await accessTokenFrom(request.cookies.getAll()))) {
      return timed(withCookies(signedOutPost(request), response));
    }
    return timed(
      (await bodyWithin(request, UNCHECKED_POST_MAX_BYTES)) ? response : refusedPost(413),
    );
  };
  let userId: string | null;
  try {
    const { data, error } = await supabase.auth.getClaims();
    if (error && classifySessionError(error) === "transient") return await unchecked(error);
    userId = data?.claims.sub ?? null;
  } catch (error) {
    return await unchecked(error);
  }
  const signedIn = userId !== null;

  if (needs === "session" && !signedIn) {
    return timed(withCookies(signedOutPost(request), response));
  }

  if (pathname === "/") {
    const target = rootRedirect(userId, request.cookies.get(HOME_HINT_COOKIE)?.value);
    if (!target) return timed(response);
    const url = request.nextUrl.clone();
    url.pathname = target;
    url.search = "";
    return timed(withCookies(sendTo(request, url), response));
  }

  if (!signedIn && !isPublicPath(pathname)) {
    return timed(withCookies(NextResponse.redirect(signInUrl(request)), response));
  }

  if (signedIn && isSignedOutOnlyPath(pathname)) {
    // Signed in meanwhile (from another tab): on to the page that asked for the sign-in, else home.
    const next = safeNextPath(request.nextUrl.searchParams.get("next")) ?? "/";
    return timed(withCookies(sendTo(request, new URL(next, request.nextUrl)), response));
  }

  return timed(response);
}

/** The sign-in page, coming back to the page asked for afterwards. */
function signInUrl(request: NextRequest): URL {
  const url = request.nextUrl.clone();
  const { pathname, search } = url;
  url.pathname = LOGIN_PATH;
  url.search = "";
  url.searchParams.set("next", `${pathname}${search}`);
  return url;
}

/**
 * A signed-out person's tap: its page is told so and stays as it is (`signed-out.ts`); a form's own
 * POST goes to the sign-in page.
 */
function signedOutPost(request: NextRequest): NextResponse {
  if (!request.headers.has("next-action")) return sendTo(request, signInUrl(request));
  // Exactly "text/plain": Next hands the caller the words of such an answer, and no other's.
  return new NextResponse(SIGNED_OUT_ANSWER, {
    status: SIGNED_OUT_STATUS,
    headers: { "Cache-Control": "no-store", "Content-Type": "text/plain" },
  });
}

/**
 * Another page instead of this one. A browser repeats a POST it is redirected with, so an action's
 * caller is told in Next's own words (`x-action-redirect`, as `redirect()` in an action answers), and
 * any other POST gets a 303, which makes it a GET.
 */
function sendTo(request: NextRequest, url: URL): NextResponse {
  if (request.method !== "POST") return NextResponse.redirect(url);
  if (!request.headers.has("next-action")) return NextResponse.redirect(url, 303);
  return new NextResponse(null, {
    status: 303,
    headers: {
      "Cache-Control": "no-store",
      "x-action-redirect": `${url.pathname}${url.search};replace`,
    },
  });
}

/** Nothing here takes this POST (404), or it is longer than anything the page sends (413). */
function refusedPost(status: 404 | 413): NextResponse {
  const response = new NextResponse(status === 404 ? "Not found" : "Too large", {
    status,
    headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
  });
  applyResponseHeaders(response.headers);
  return response;
}

/**
 * The warm-up's way through (P2): the token checked once without a refresh (`warm.ts`), then on
 * to the route with the request untouched and no cookie set, timed like every other response.
 */
async function warmPassThrough(request: NextRequest): Promise<NextResponse> {
  const started = performance.now();
  await warmSessionVerification(request.cookies.getAll());
  const response = NextResponse.next();
  response.headers.set(
    "Server-Timing",
    serverTiming({ claims: performance.now() - started }, isolateTick()),
  );
  return response;
}

/**
 * A redirect must still carry the refreshed cookies, or the next request repeats the refresh,
 * and the security headers, which nothing else puts on a response the proxy answers itself.
 */
function withCookies(target: NextResponse, source: NextResponse): NextResponse {
  for (const cookie of source.cookies.getAll()) target.cookies.set(cookie);
  applyResponseHeaders(target.headers);
  return target;
}

/**
 * `/upload` (v4.5, plan J1): no session, no cookie (B5), and a nonce of its own on every request.
 * The request carries the CSP so Next puts the nonce on the scripts it renders, and `x-nonce` for
 * the page's own layout; the answer carries the same CSP.
 */
function uploadPagePassThrough(request: NextRequest): NextResponse {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const nonce = btoa(String.fromCharCode(...bytes));
  const csp = uploadPageCsp(nonce, request.nextUrl.protocol === "https:", fakeGoogleOrigin());
  const headers = new Headers(request.headers);
  headers.set("content-security-policy", csp);
  headers.set("x-nonce", nonce);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}
