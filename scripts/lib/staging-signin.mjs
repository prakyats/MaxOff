// Signing in on STAGING as one member, for tools that look at staging or a branch preview: the
// design screenshots (`scripts/staging-shots.mjs`) and the builder's walk (`playwright.walk.config.ts`,
// CLAUDE.md "builder walks it first"). The probe's magic-link mint: the first active member of the
// role, a magic link from the service key, verified, then the SSR cookies the app reads.
// Staging and its *.workers.dev previews only, never production's Supabase project.
// Static imports, no `import.meta`: the walk's global setup loads this file through Playwright's
// TypeScript loader, which compiles it to CommonJS (`import.meta` broke it there, 19 Dec 2026).
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

export const PRODUCTION_PROJECT_REF = "peshoflxypujbzecgwqq";
export const ROLES = ["owner", "admin", "staff"];

/**
 * Refuses anything but staging: the app address must be https on *.workers.dev, the Supabase
 * project must not be production's, and the role must be one of the three. Returns the app host.
 */
export function assertStagingTarget({ base, supabaseUrl, role }) {
  const { protocol, hostname } = new URL(base);
  if (protocol !== "https:" || !hostname.endsWith(".workers.dev")) {
    throw new Error(`Only staging or its previews (*.workers.dev), not ${hostname}.`);
  }
  if (!supabaseUrl) throw new Error("Staging Supabase env is missing.");
  if (new URL(supabaseUrl).hostname.startsWith(`${PRODUCTION_PROJECT_REF}.`)) {
    throw new Error("Never sign in on production's Supabase project.");
  }
  if (!ROLES.includes(role)) throw new Error(`Unknown role ${role}.`);
  return hostname;
}

/**
 * Signs in as the first active staging member of `role` and returns the session's cookies for the
 * app's host (Playwright's cookie shape), the member's email, and the service client.
 */
export async function stagingSession({ base, role, supabaseUrl, publishableKey, secretKey }) {
  const hostname = assertStagingTarget({ base, supabaseUrl, role });
  if (!publishableKey || !secretKey) throw new Error("Staging Supabase env is missing.");

  const opts = {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  };
  const anon = createClient(supabaseUrl, publishableKey, opts);
  const service = createClient(supabaseUrl, secretKey, opts);

  const members = await service
    .from("members")
    .select("email")
    .eq("role", role)
    .eq("status", "active")
    .order("created_at", { ascending: true })
    .limit(1);
  if (members.error) throw new Error(`members read failed: ${members.error.message}`);
  const email = members.data?.[0]?.email;
  if (!email) throw new Error(`no active ${role} on staging`);
  const link = await service.auth.admin.generateLink({ type: "magiclink", email });
  if (link.error) throw new Error(`generateLink failed: ${link.error.message}`);
  const verified = await anon.auth.verifyOtp({
    token_hash: link.data.properties.hashed_token,
    type: "magiclink",
  });
  if (verified.error) throw new Error(`verifyOtp failed: ${verified.error.message}`);

  const jar = new Map();
  const ssr = createServerClient(supabaseUrl, publishableKey, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (cookies) => cookies.forEach(({ name, value }) => jar.set(name, value)),
    },
  });
  const set = await ssr.auth.setSession({
    access_token: verified.data.session.access_token,
    refresh_token: verified.data.session.refresh_token,
  });
  if (set.error) throw new Error(`setSession failed: ${set.error.message}`);

  const cookies = [...jar].map(([name, value]) => ({
    name,
    value: encodeURIComponent(value),
    domain: hostname,
    path: "/",
    secure: true,
    httpOnly: false,
    sameSite: "Lax",
  }));
  return { cookies, email, service };
}
