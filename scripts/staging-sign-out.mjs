#!/usr/bin/env node
// Signs every staging account out, on every device (preview.yml's `staging-sign-out` job, by hand).
// First it signs in as the first active Owner, Admin and Crew member, the way the staging tools do;
// at the end those sessions must be refused, or the run fails. Staging only: the sign-in refuses any
// other address and production's Supabase project. Prints counts, never an address.
//
// Environment: BASE (staging's address), SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY.
import { ROLES, signEveryoneOut, stagingClients, stagingSession } from "./lib/staging-signin.mjs";

const env = {
  base: process.env.BASE ?? "",
  supabaseUrl: process.env.SUPABASE_URL,
  publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY,
  secretKey: process.env.SUPABASE_SECRET_KEY,
};
const earlier = [];
for (const role of ROLES) earlier.push((await stagingSession({ ...env, role })).session);

const result = await signEveryoneOut(stagingClients(env), earlier);
process.stdout.write(
  `${result.ended} accounts signed out on every device (${result.accounts} on staging: ` +
    `${result.neverSignedIn} never signed in, ${result.banned} banned).\n` +
    `${result.checked} sessions opened before the sign-out were tried again: ${result.alive} still work.\n` +
    `An access token lives ${Math.round(result.tokenSeconds / 60)} minutes.\n`,
);
if (result.alive > 0) process.exit(1);
