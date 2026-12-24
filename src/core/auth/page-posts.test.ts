import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SECURITY_HEADERS } from "@/core/http/response-headers";

import {
  bodyWithin,
  postNeeds,
  PUBLIC_POST_MAX_BYTES,
  UNCHECKED_POST_MAX_BYTES,
} from "./page-posts";
import { updateSession } from "./session";
import { isSignedOutError } from "./signed-out";

import type * as Ssr from "@supabase/ssr";

const getClaims = vi.fn();
let setAll: (cookies: { name: string; value: string; options: object }[]) => void = () => undefined;

vi.mock("@supabase/ssr", async (importOriginal) => ({
  ...(await importOriginal<typeof Ssr>()),
  createServerClient: (
    _url: string,
    _key: string,
    options: { cookies: { setAll: typeof setAll } },
  ) => {
    setAll = options.cookies.setAll;
    return { auth: { getClaims } };
  },
}));
vi.mock("@/core/db", () => ({
  publicSupabaseEnv: () => ({ url: "http://127.0.0.1:24321", publishableKey: "pk" }),
  sessionCookieOptions: () => ({ httpOnly: true, sameSite: "lax", secure: false }),
}));

const ACTION = { "next-action": "40".padEnd(42, "0"), "content-type": "text/plain;charset=UTF-8" };
const FORM = { "content-type": "multipart/form-data; boundary=x" };
const JSON_BODY = { "content-type": "application/json" };
const MEMBER = "10000000-0000-4000-8000-000000000003";
const SIGNED_IN = { data: { claims: { sub: MEMBER } }, error: null };
const SIGNED_OUT = { data: null, error: null };
const AUTH_DOWN = { data: null, error: { name: "AuthRetryableFetchError", status: 0 } };

/** The session cookie as `@supabase/ssr` writes it; what is in it is Auth's to judge. */
const session = `sb-127-auth-token=base64-${Buffer.from(
  JSON.stringify({ access_token: "a.b.c", refresh_token: "r" }),
).toString("base64url")}`;

/** A POST as a browser sends it: its length stated, unless `counted` (a body that states none). */
function post(
  path: string,
  headers: Record<string, string>,
  {
    bytes = 40,
    cookie,
    counted = false,
  }: { bytes?: number; cookie?: string; counted?: boolean } = {},
): NextRequest {
  const body = "x".repeat(bytes);
  return new NextRequest(`https://app.example${path}`, {
    method: "POST",
    headers: {
      ...headers,
      ...(counted ? {} : { "content-length": String(bytes) }),
      ...(cookie ? { cookie } : {}),
    },
    body,
  });
}

const goesOn = (response: Response) => response.headers.get("x-middleware-next") === "1";

describe("which POSTs a path takes (v7.5)", () => {
  it.each([
    // A member's page, and an address nobody listed: a signed-in person's.
    ["/today", ACTION, "session"],
    ["/tasks/5f0c", ACTION, "session"],
    ["/set-password", ACTION, "session"],
    ["/", ACTION, "session"],
    ["/today", FORM, "session"],
    ["/today", JSON_BODY, "session"],
    ["/no-such-page", ACTION, "session"],
    ["/Login", ACTION, "session"],
    ["/login/", ACTION, "session"],
    // The three pages with a form for people without a session.
    ["/login", ACTION, "short-body"],
    ["/forgot-password", ACTION, "short-body"],
    ["/auth/confirm", ACTION, "short-body"],
    ["/login", FORM, "refused"],
    ["/login", JSON_BODY, "refused"],
    // The route handlers read their own JSON, and never an action.
    ["/api/upload/start", JSON_BODY, "nothing"],
    ["/api/handin/start", JSON_BODY, "nothing"],
    ["/api/cron/push-dispatch", {}, "nothing"],
    ["/api/upload/start", ACTION, "refused"],
    ["/api/no-such-route", ACTION, "refused"],
    ["/api/no-such-route", { "content-type": "Multipart/Form-Data; boundary=x" }, "refused"],
    ["/auth/signout", ACTION, "refused"],
    ["/diagnostics/timing", FORM, "refused"],
    // Nothing to post to.
    ["/upload", ACTION, "refused"],
    ["/Upload", JSON_BODY, "refused"],
    ["/offline", ACTION, "refused"],
    ["/sw.js", ACTION, "refused"],
    ["/icons/icon-192.png", ACTION, "refused"],
    ["/tasks/5f0c.png", ACTION, "refused"],
    ["/_next/static/chunks/a.js", FORM, "refused"],
    ["/robots.txt", ACTION, "refused"],
  ] as const)("%s with %j: %s", (path, headers, needs) => {
    expect(postNeeds(path, new Headers(headers as Record<string, string>))).toBe(needs);
  });
});

describe("how long a body is (v7.5)", () => {
  const sized = (bytes: number, headers: Record<string, string> = {}) =>
    new Request("https://app.example/login", {
      method: "POST",
      body: "x".repeat(bytes),
      headers,
    });

  it("by the length it states", async () => {
    expect(await bodyWithin(sized(10, { "content-length": "10" }), 10)).toBe(true);
    expect(await bodyWithin(sized(11, { "content-length": "11" }), 10)).toBe(false);
    for (const odd of ["-1", "1e1", "ten", ""]) {
      expect(await bodyWithin(sized(1, { "content-length": odd }), 10), odd).toBe(false);
    }
  });

  it("counted, and no further than the most it may be, when it states none", async () => {
    expect(await bodyWithin(sized(10), 10)).toBe(true);
    let pulled = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(new Uint8Array(4));
      },
    });
    const init = { method: "POST", body: endless, duplex: "half" } as RequestInit;
    expect(await bodyWithin(new Request("https://app.example/login", init), 10)).toBe(false);
    expect(pulled).toBeLessThan(8);
    expect(await bodyWithin(new Request("https://app.example/login"), 10)).toBe(true);
  });
});

describe("a tap that saves, through the proxy (v7.5)", () => {
  beforeEach(() => {
    getClaims.mockReset();
  });

  it("a signed-in person's goes on, however long, from any page", async () => {
    getClaims.mockResolvedValue(SIGNED_IN);
    for (const path of ["/tasks/5f0c?tab=chat", "/set-password", "/today"]) {
      expect(goesOn(await updateSession(post(path, ACTION, { cookie: session }))), path).toBe(true);
    }
    const long = post("/clients/5f0c", FORM, { cookie: session, bytes: 900_000 });
    expect(goesOn(await updateSession(long))).toBe(true);
  });

  it("a session that had to be renewed goes on, with the new cookie for the page and the browser", async () => {
    getClaims.mockImplementation(async () => {
      setAll([{ name: "sb-127-auth-token", value: "renewed", options: { path: "/" } }]);
      return SIGNED_IN;
    });
    const response = await updateSession(post("/tasks", ACTION, { cookie: session }));
    expect(goesOn(response)).toBe(true);
    expect(response.headers.get("set-cookie")).toContain("sb-127-auth-token=renewed");
    expect(response.headers.get("x-middleware-request-cookie")).toContain("renewed");
  });

  it("signed out: the page is told so, in the words Next hands to an action's caller, and goes nowhere", async () => {
    getClaims.mockResolvedValue(SIGNED_OUT);
    const response = await updateSession(post("/tasks?tab=team", ACTION));
    expect(response.status).toBe(401);
    // Next hands on the words of exactly this type (`fetchServerAction`), and nothing sends it away.
    expect(response.headers.get("content-type")).toBe("text/plain");
    expect(isSignedOutError(new Error(await response.text()))).toBe(true);
    expect(response.headers.get("x-action-redirect")).toBeNull();
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("no-store");
    for (const { key, value } of SECURITY_HEADERS) expect(response.headers.get(key)).toBe(value);
  });

  it("signed in from another tab, a sign-in page's tap goes on to the app, never a repeated POST", async () => {
    getClaims.mockResolvedValue(SIGNED_IN);
    for (const [path, to] of [
      ["/login?next=%2Ftasks%3Ftab%3Dteam", "/tasks?tab=team"],
      ["/login", "/"],
      ["/login?next=https://other.example/", "/"],
      ["/forgot-password", "/"],
    ] as const) {
      const response = await updateSession(post(path, ACTION, { cookie: session }));
      expect(response.headers.get("x-action-redirect"), path).toBe(`${to};replace`);
      expect(response.headers.get("location"), path).toBeNull();
    }
    // A page that is asked for is redirected as before.
    const page = new NextRequest("https://app.example/login", { headers: { cookie: session } });
    const asked = await updateSession(page);
    expect(asked.status).toBe(307);
    expect(asked.headers.get("location")).toBe("https://app.example/");
  });

  it("signed out, without an action's header: a redirect the browser follows with a GET", async () => {
    getClaims.mockResolvedValue(SIGNED_OUT);
    for (const headers of [FORM, JSON_BODY]) {
      const response = await updateSession(post("/no-such-page", headers));
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe(
        "https://app.example/login?next=%2Fno-such-page",
      );
    }
  });

  it("signed out, sign in and the one-time link's page go on while the body is short", async () => {
    getClaims.mockResolvedValue(SIGNED_OUT);
    for (const path of ["/login?next=%2Ftasks", "/forgot-password", "/auth/confirm?type=invite"]) {
      expect(goesOn(await updateSession(post(path, ACTION))), path).toBe(true);
      expect(goesOn(await updateSession(post(path, ACTION, { counted: true }))), path).toBe(true);
      for (const counted of [false, true]) {
        const long = post(path, ACTION, { bytes: PUBLIC_POST_MAX_BYTES + 1, counted });
        const response = await updateSession(long);
        expect(response.status, `${path} ${String(counted)}`).toBe(413);
        expect(response.headers.get("x-frame-options")).toBe("DENY");
      }
    }
  });

  it("an address with no form is refused before anything is asked of Auth", async () => {
    for (const path of ["/upload", "/offline", "/api/upload/start", "/tasks/5f0c.png", "/sw.js"]) {
      const response = await updateSession(post(path, ACTION));
      expect(response.status, path).toBe(404);
      expect(response.headers.get("x-content-type-options"), path).toBe("nosniff");
    }
    expect(getClaims).not.toHaveBeenCalled();
  });

  it("the upload page's own calls and the app's background calls go on as before", async () => {
    getClaims.mockResolvedValue(SIGNED_OUT);
    for (const path of ["/api/upload/start", "/api/handin/start", "/api/cron/push-dispatch"]) {
      expect(goesOn(await updateSession(post(path, JSON_BODY))), path).toBe(true);
    }
  });

  it("while Auth can't be asked, a person with a session goes on; without one, they are signed out", async () => {
    getClaims.mockResolvedValue(AUTH_DOWN);
    expect(goesOn(await updateSession(post("/tasks", ACTION, { cookie: session })))).toBe(true);
    const long = { cookie: session, bytes: UNCHECKED_POST_MAX_BYTES + 1 };
    expect((await updateSession(post("/tasks", ACTION, long))).status).toBe(413);
    for (const cookie of [undefined, "other=1", "sb-127-auth-token=base64-%%%"]) {
      const response = await updateSession(post("/tasks", ACTION, cookie ? { cookie } : {}));
      expect(response.status, String(cookie)).toBe(401);
    }
  });

  it("a cookie that can't be read is no session for a POST; a page is still asked for as before", async () => {
    getClaims.mockRejectedValue(new SyntaxError("Unexpected token"));
    expect((await updateSession(post("/tasks", ACTION, { cookie: session }))).status).toBe(401);
    const page = new NextRequest("https://app.example/tasks", { headers: { cookie: session } });
    expect(goesOn(await updateSession(page))).toBe(true);
  });
});
