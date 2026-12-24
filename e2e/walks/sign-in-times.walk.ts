import { randomBytes } from "node:crypto";

import { type Request, test } from "@playwright/test";

import { stagingClients } from "../../scripts/lib/staging-signin.mjs";
import { ADMIN, caller, open, walkAdmin } from "./v75b-two-step";

/**
 * How long a password sign-in takes on staging: the walk's preview beside `main`'s, in turn, typed at once on a new
 * device, as the walks do, and each step by itself: the page, its code, the tap, the answer. The sign-in server
 * alone beside them. It judges nothing: the log has the times. As the Owner, with the walk's own Admin, who is
 * switched off again.
 */
const TURNS = 5;
const say = (line: string) => process.stdout.write(`walk: ${line}\n`);

test("sign-in times, beside main's", async ({ page, browser }, info) => {
  test.skip((process.env.WALK_ROLE ?? "owner") !== "owner", "the Owner makes the walk's Admin");
  test.skip(!info.project.name.startsWith("phone"), "once is enough");
  test.setTimeout(5 * 60_000);
  const here = (process.env.WALK_BASE ?? "").replace(/\/$/, "");
  const main = here.replace(
    /^https:\/\/[a-z0-9-]+-maxoff-staging\./,
    "https://main-maxoff-staging.",
  );
  const { service, anon } = stagingClients({
    supabaseUrl: process.env.SUPABASE_URL,
    publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY,
    secretKey: process.env.SUPABASE_SECRET_KEY,
  });
  await open(page, "/today");
  const owner = await caller(page);
  const password = randomBytes(18).toString("base64url");
  const adminId = await walkAdmin(service, owner, password);
  const times = new Map<string, number[]>();
  const keep = (what: string, ms: number) => times.set(what, [...(times.get(what) ?? []), ms]);
  const signIn = async (base: string, what: string) => {
    const context = await browser.newContext({
      baseURL: base,
      storageState: { cookies: [], origins: [] },
    });
    const screen = await context.newPage();
    const start = performance.now();
    const at = () => Math.round(performance.now() - start);
    const steps: Record<string, number> = {};
    const isSignIn = (request: Request) =>
      request.method() === "POST" && new URL(request.url()).pathname === "/login";
    screen.on("request", (request) => {
      if (isSignIn(request)) steps.sent = at();
    });
    screen.on("response", (answer) => {
      if (isSignIn(answer.request())) steps.answered = at();
    });
    await screen.goto("/login", { waitUntil: "commit" });
    steps.page = at();
    const button = screen.getByRole("button", { name: "Sign in" });
    // The page's code is there once React holds the button; a tap before that is kept until then.
    const live = screen
      .waitForFunction(() =>
        Object.keys(document.querySelector('form button[type="submit"]') ?? {}).some((key) =>
          key.startsWith("__reactProps"),
        ),
      )
      .then(
        () => (steps.code = at()),
        () => undefined,
      );
    await screen.getByLabel("Email").fill(ADMIN.email);
    await screen.getByLabel("Password", { exact: true }).fill(password);
    await button.tap({ noWaitAfter: true });
    steps.tapped = at();
    await screen.waitForURL((url) => url.pathname !== "/login", {
      timeout: 25_000,
      waitUntil: "commit",
    });
    steps.in = at();
    await Promise.race([live, screen.waitForTimeout(100)]);
    const { page: shown, code, tapped, sent, answered } = steps;
    say(
      `${what}: page ${shown}, tapped ${tapped}, code ${code ?? "?"}, sent ${sent ?? "?"}, answered ${answered ?? "?"}, in ${steps.in} ms`,
    );
    keep(`${what}, in all`, steps.in);
    if (sent !== undefined && answered !== undefined) {
      keep(`${what}, until sent`, sent);
      keep(`${what}, the answer`, answered - sent);
    }
    await context.close();
  };
  try {
    // This preview first: the walk's own case, right after its Admin was made.
    for (let turn = 0; turn < TURNS; turn += 1) {
      const pair = [
        [here, "this preview"],
        [main, "main's preview"],
      ] as const;
      for (const [base, what] of turn % 2 === 0 ? pair : pair.toReversed()) {
        await signIn(base, what);
      }
      const start = performance.now();
      const { error } = await anon.auth.signInWithPassword({ email: ADMIN.email, password });
      if (error) throw error;
      keep("the sign-in server alone", Math.round(performance.now() - start));
    }
  } finally {
    for (const [what, all] of times) {
      const sorted = [...all].sort((a, b) => a - b);
      say(`${what}: median ${sorted[sorted.length >> 1]} ms, slowest ${sorted.at(-1)} ms`);
    }
    await owner.call("member_deactivate", { member_id: adminId, reason: "The walk is over" });
  }
});
