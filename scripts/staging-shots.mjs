#!/usr/bin/env node
// Staging screenshots for design reviews (advisor, owner request 1 Dec 2026): signs in on STAGING
// as one member (the probe's magic-link mint) and saves full-page screenshots of the given routes
// at phone and laptop widths, light and dark, then signs out. Staging and its *.workers.dev previews
// only, never production.
//
//   node scripts/staging-shots.mjs --base https://maxoff-staging.<sub>.workers.dev --role owner \
//     --routes "/reports,/reports/client-work?view=admin,:client" --out shots
//
// Environment: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY (staging's).
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { stagingSession } from "./lib/staging-signin.mjs";

const require = createRequire(import.meta.url);
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};
const base = (arg("base") ?? "").replace(/\/$/, "");
const role = arg("role", "owner");
const out = arg("out", "shots");
const routes = (arg("routes", "/reports") ?? "")
  .split(",")
  .map((r) => r.trim())
  .filter(Boolean);

const { cookies, service, end } = await stagingSession({
  base,
  role,
  supabaseUrl: process.env.SUPABASE_URL,
  publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY,
  secretKey: process.env.SUPABASE_SECRET_KEY,
});

try {
  // `:client` is the first active client, so the client page is shot with real staging data.
  let clientId = null;
  if (routes.some((r) => r.includes(":client"))) {
    const c = await service
      .from("clients")
      .select("id")
      .eq("state", "active")
      .order("created_at", { ascending: true })
      .limit(1);
    clientId = c.data?.[0]?.id ?? null;
  }

  const { chromium } = require("@playwright/test");
  const browser = await chromium.launch();
  mkdirSync(out, { recursive: true });
  const widths = [
    { name: "375", viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true },
    { name: "1280", viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false },
  ];
  // Light and dark: approved samples show both (owner, 17 Dec: samples are the real screens).
  const schemes = ["light", "dark"];
  for (const scheme of schemes)
    for (const w of widths) {
      const context = await browser.newContext({
        viewport: w.viewport,
        deviceScaleFactor: 2,
        isMobile: w.isMobile,
        hasTouch: w.hasTouch,
        colorScheme: scheme,
        timezoneId: "Asia/Kolkata",
      });
      await context.addCookies(cookies);
      const page = await context.newPage();
      for (const route of routes) {
        if (route.includes(":client") && !clientId) continue;
        const path = route.replace(":client", clientId ?? "");
        const file = `${role}-${scheme}-${w.name}-${path.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "_") || "home"}.png`;
        try {
          await page.goto(base + path, { waitUntil: "networkidle", timeout: 45_000 });
          await page.waitForTimeout(1500);
          await page.screenshot({ path: join(out, file), fullPage: true });
          console.error(`saved ${file}`);
        } catch (error) {
          console.error(`::warning::${path} at ${w.name}: ${error.message}`);
        }
      }
      await context.close();
    }
  await browser.close();
} finally {
  await end();
}
