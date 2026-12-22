import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { stagingSession } from "../../scripts/lib/staging-signin.mjs";
import { WALK_STATE } from "./state";

/**
 * The walk's global setup: signs in on staging as the first active member of WALK_ROLE (the staging
 * screenshots' magic-link mint) and leaves the cookies where every walk project reads them. It
 * refuses any address but a *.workers.dev preview and production's Supabase project. The function it
 * returns is Playwright's global teardown: the session ends with the walk, passed or failed.
 */
export default async function signIn(): Promise<() => Promise<void>> {
  const { cookies, end } = await stagingSession({
    base: process.env.WALK_BASE ?? "",
    role: process.env.WALK_ROLE ?? "owner",
    supabaseUrl: process.env.SUPABASE_URL,
    publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY,
    secretKey: process.env.SUPABASE_SECRET_KEY,
  });
  mkdirSync(dirname(WALK_STATE), { recursive: true });
  writeFileSync(WALK_STATE, JSON.stringify({ cookies, origins: [] }));
  // No email, not even masked: the repository and its CI logs are public.
  process.stderr.write(`walk: signed in as the first active ${process.env.WALK_ROLE ?? "owner"}\n`);
  return () => end();
}
