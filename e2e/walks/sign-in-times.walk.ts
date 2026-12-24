import { randomBytes } from "node:crypto";

import { test } from "@playwright/test";

import { stagingClients } from "../../scripts/lib/staging-signin.mjs";
import { enterPassword } from "../two-step-screens";
import { ADMIN, caller, walkAdmin } from "./v75b-two-step";

/**
 * How long a password sign-in takes on staging: the walk's preview beside `main`'s, in turn, and the sign-in
 * server alone, so a slow one can be told apart (the page, the Worker's start, the server). It judges nothing: the
 * log has the times. As the Owner, with the walk's own Admin, who is switched off again.
 */
const TURNS = 6;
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
  await page.goto("/today");
  const owner = await caller(page);
  const password = randomBytes(18).toString("base64url");
  const adminId = await walkAdmin(service, owner, password);
  const times = new Map<string, number[]>();
  const time = async (
    what: string,
    run: () => Promise<unknown>,
    arrived?: () => Promise<unknown>,
  ) => {
    const start = performance.now();
    const late = await run().then(
      () => false,
      () => true,
    );
    // Late for a walk is not lost: how long it really took.
    if (late) await arrived?.().catch(() => undefined);
    const ms = Math.round(performance.now() - start);
    times.set(what, [...(times.get(what) ?? []), ms]);
    say(`${what}: ${ms} ms${late ? " (late)" : ""}`);
  };
  const signIn = async (base: string, what: string) => {
    const context = await browser.newContext({
      baseURL: base,
      storageState: { cookies: [], origins: [] },
    });
    const screen = await context.newPage();
    // The page itself first, so the time is the sign-in's.
    await screen.goto("/login", { waitUntil: "networkidle" });
    await time(
      what,
      () => enterPassword(screen, ADMIN.email, password, { press: (target) => target.tap() }),
      () => screen.waitForURL((url) => url.pathname !== "/login", { timeout: 20_000 }),
    );
    await context.close();
  };
  try {
    for (let turn = 0; turn < TURNS; turn += 1) {
      await signIn(main, "main's preview");
      await signIn(here, "this preview");
      await time("the sign-in server alone", async () => {
        const { error } = await anon.auth.signInWithPassword({ email: ADMIN.email, password });
        if (error) throw error;
      });
    }
  } finally {
    for (const [what, all] of times) {
      const sorted = [...all].sort((a, b) => a - b);
      say(`${what}: median ${sorted[sorted.length >> 1]} ms, slowest ${sorted.at(-1)} ms`);
    }
    await owner.call("member_deactivate", { member_id: adminId, reason: "The walk is over" });
  }
});
