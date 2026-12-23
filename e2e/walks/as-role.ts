import { type Request, test as base } from "@playwright/test";

import { stagingSession } from "../../scripts/lib/staging-signin.mjs";
import { systemClock } from "../../src/core/time";

export type WalkRole = "owner" | "admin" | "staff";

/** An answer over this is written down. */
const SLOW_MS = 1_500;

/** What was asked, never of whom: ids and anything long are left out, and no query. */
function asked(request: Request): string {
  const path = new URL(request.url()).pathname
    .split("/")
    .map((part) => (/^[0-9a-f-]{36}$/.test(part) ? ":id" : part.length > 24 ? ":x" : part))
    .join("/");
  const headers = request.headers();
  const kind =
    headers["next-action"] !== undefined
      ? "tap"
      : headers["next-router-prefetch"] !== undefined
        ? "ahead"
        : headers["rsc"] !== undefined
          ? "page"
          : request.isNavigationRequest()
            ? "load"
            : request.method();
  return `${kind} ${path}`;
}

/**
 * A walk that plays several people in one run: `test.use({ role })`, and the page is theirs. On a preview
 * each part signs in the staging tools' way and signs out as it ends, passed or failed; the run's own session
 * (`sign-in.ts`, WALK_ROLE) goes unused. Without WALK_BASE, on this machine's own stack, it takes the
 * suite's sign-ins.
 */
export const test = base.extend<{ role: WalkRole }>({
  role: ["owner", { option: true }],
  storageState: async ({ role }, provide) => {
    const preview = process.env.WALK_BASE;
    if (!preview) return provide(`e2e/.auth/${role}.json`);
    const { cookies, end } = await stagingSession({
      base: preview,
      role,
      supabaseUrl: process.env.SUPABASE_URL,
      publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY,
      secretKey: process.env.SUPABASE_SECRET_KEY,
    });
    await provide({
      // A session's own: gone with the browser. `expires` is Playwright's word for that.
      cookies: cookies.map((cookie) => ({ ...cookie, expires: -1, sameSite: "Lax" as const })),
      origins: [],
    });
    await end();
  },
  // MaxOff's own answers, times only: each slow one as it ends, and after a red step the last ones with what
  // was still on its way. In seconds from the step's start.
  context: async ({ context }, provide, info) => {
    const from = systemClock().getTime();
    const since = () => ((systemClock().getTime() - from) / 1000).toFixed(2);
    const seen: { what: string; from: string; to: string | null; first: number }[] = [];
    const open = new Map<Request, (typeof seen)[number]>();
    const line = (one: (typeof seen)[number]) =>
      `${one.what} ${one.from} to ${one.to ?? "still out"} s, first byte ${Math.round(one.first)} ms`;
    context.on("request", (request) => {
      if (!["document", "fetch", "xhr"].includes(request.resourceType())) return;
      if (!/(^localhost|\.workers\.dev)$/.test(new URL(request.url()).hostname)) return;
      if (request.url().includes("/_next/static/")) return;
      const one = { what: asked(request), from: since(), to: null, first: -1 };
      seen.push(one);
      open.set(request, one);
    });
    const ended = (request: Request) => {
      const one = open.get(request);
      if (!one) return;
      open.delete(request);
      one.to = since();
      one.first = request.timing().responseStart;
      if (Number(one.to) - Number(one.from) > SLOW_MS / 1000)
        process.stdout.write(`[walk] slow: ${line(one)}\n`);
    };
    context.on("requestfinished", ended);
    context.on("requestfailed", ended);
    await provide(context);
    if (info.status !== info.expectedStatus)
      process.stdout.write(
        `[walk] red at ${since()} s; the last answers:\n${seen.slice(-40).map(line).join("\n")}\n`,
      );
  },
});
