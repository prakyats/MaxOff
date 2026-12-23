#!/usr/bin/env node
// Counts on STAGING since a day: members added or changed, upload links open and made, and whether
// the Google Drive connection changed (preview.yml's `staging-counts` job, by hand). Read-only, and
// numbers only: never a name, an address or an id (`scripts/lib/staging-counts.mjs`).
//
//   node scripts/staging-counts.mjs 2026-12-19
//
// Environment: BASE (staging's address), SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY.
import { countsTable, stagingCounts } from "./lib/staging-counts.mjs";
import { assertStagingTarget, stagingClients } from "./lib/staging-signin.mjs";

const env = {
  supabaseUrl: process.env.SUPABASE_URL,
  publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY,
  secretKey: process.env.SUPABASE_SECRET_KEY,
};
assertStagingTarget({ base: process.env.BASE ?? "", supabaseUrl: env.supabaseUrl, role: "owner" });
const { service } = stagingClients(env);
process.stdout.write(countsTable(await stagingCounts(service, process.argv[2] ?? "")));
