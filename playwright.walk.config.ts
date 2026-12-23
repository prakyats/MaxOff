import { defineConfig, devices } from "@playwright/test";

import { WALK_STATE } from "./e2e/walks/state";

/**
 * The builder's walk (CLAUDE.md "builder walks it first", ci-speedup 19 Dec 2026): one named walk,
 * `e2e/walks/<WALK>.walk.ts`, with real taps on a BRANCH PREVIEW, at the laptop width and at
 * 375 px, signed in as one staging member (`scripts/lib/staging-signin.mjs`, the staging
 * screenshots' sign-in). Run by preview.yml's `walk` job:
 *
 *   WALK=smoke WALK_BASE=https://<branch>-maxoff-staging.<sub>.workers.dev WALK_ROLE=owner \
 *     pnpm exec playwright test --config playwright.walk.config.ts
 *
 * A config of its own, so `pnpm test:e2e` and CI's shards (tests/ci-shards.test.ts) never run it.
 * Staging and its previews only: the global setup refuses any other host and production's project.
 * The run's artifact is the walk's evidence: the HTML report (every step) and a screenshot after each
 * test. To look closer, run the walk's steps on the local stack.
 */
const WALK = process.env.WALK ?? "";
if (!/^[a-z0-9-]{1,60}$/.test(WALK)) {
  throw new Error("WALK must name one walk in e2e/walks (lowercase letters, digits, dashes).");
}
const BASE = (process.env.WALK_BASE ?? "").replace(/\/$/, "");

export default defineConfig({
  testDir: "e2e/walks",
  testMatch: new RegExp(`(^|/)${WALK}\\.walk\\.ts$`),
  globalSetup: "./e2e/walks/sign-in.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: "walk-report" }],
    ["./e2e/walks/slow-waits.ts"],
  ],
  // This helper branch only, never merged: a wait over 5 s is written down as slow (`slow-waits.ts`) and goes
  // on to 30 s at most; a walk with many of them is not called clean.
  expect: { timeout: 30_000 },
  use: {
    baseURL: BASE,
    storageState: WALK_STATE,
    timezoneId: "Asia/Kolkata",
    trace: "off",
    screenshot: "on",
  },
  projects: [
    {
      name: "laptop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } },
    },
    {
      // Real taps: a touch phone at 375 px.
      name: "phone-375",
      use: { ...devices["Pixel 5"], viewport: { width: 375, height: 812 } },
    },
  ],
});
