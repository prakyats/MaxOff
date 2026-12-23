import { test as base } from "@playwright/test";

import { stagingSession } from "../../scripts/lib/staging-signin.mjs";

export type WalkRole = "owner" | "admin" | "staff";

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
});
