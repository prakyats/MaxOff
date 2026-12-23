// Signing in as one member, for every tool that looks at staging or a branch preview: the design
// screenshots (`scripts/staging-shots.mjs`), the builder's walk (`playwright.walk.config.ts`,
// CLAUDE.md "builder walks it first"), the perf probe, and the upload round trip and pen test. The
// first active member of the role, a magic link from the service key (never sent), verified, then the
// SSR cookies the app reads. Staging and its *.workers.dev previews only, never production's project.
// One place on purpose: no other script reads a member's address or mints a session, nothing here
// returns the address, and whoever signs in ends the session (`tests/workflow-evidence.test.ts`).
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

const NO_SESSION_KEPT = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
};

/** Staging's two clients: `anon` (a visitor's key) and `service` (the secret key). */
export function stagingClients({ supabaseUrl, publishableKey, secretKey }) {
  if (!publishableKey || !secretKey) throw new Error("Staging Supabase env is missing.");
  return {
    anon: createClient(supabaseUrl, publishableKey, NO_SESSION_KEPT),
    service: createClient(supabaseUrl, secretKey, NO_SESSION_KEPT),
  };
}

/** Runs one Auth request, waiting while Auth asks for a pause (429), for up to ten minutes. */
async function patiently(
  name,
  request,
  wait = (ms) => new Promise((done) => setTimeout(done, ms)),
) {
  for (let tries = 0; ; tries += 1) {
    const { data, error } = await request();
    if (!error) return data;
    if (error.status !== 429 || tries >= 20) throw new Error(`${name} failed: ${error.message}`);
    await wait(30_000);
  }
}

/** A session for one address: a magic link from the service key (never sent), verified. */
export async function sessionFor({ service, anon }, email) {
  const link = await patiently("generateLink", () =>
    service.auth.admin.generateLink({ type: "magiclink", email }),
  );
  const verified = await patiently("verifyOtp", () =>
    anon.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: "magiclink" }),
  );
  return verified.session;
}

/** Ends the session a token belongs to (`local`), or every session of its member (`global`). */
export async function endSession(service, accessToken, scope = "local") {
  const { error } = await service.auth.admin.signOut(accessToken, scope);
  // Already gone is ended.
  if (error && error.name !== "AuthSessionMissingError") {
    throw new Error(`sign-out failed: ${error.message}`);
  }
}

/** Whether a session can still be carried on: Auth takes its refresh token. */
export async function sessionLives({ anon }, session) {
  const { data, error } = await anon.auth.refreshSession({ refresh_token: session.refresh_token });
  if (data?.session) return true;
  // Refused (4xx) is ended; anything else says nothing about the session.
  if (error?.status >= 400 && error.status < 500 && error.status !== 429) return false;
  throw new Error(`refresh failed: ${error?.message ?? "no answer"}`);
}

/**
 * Signs out every account that has ever signed in, on every device, then checks that the sessions in
 * `earlier` are refused. A banned account keeps no working session and cannot sign in, so it is counted
 * and left. Returns the counts and how long an access token lives; never an address or an id.
 */
export async function signEveryoneOut(clients, earlier = []) {
  const accounts = [];
  for (let page = 1; ; page += 1) {
    const { users } = await patiently("listUsers", () =>
      clients.service.auth.admin.listUsers({ page, perPage: 200 }),
    );
    accounts.push(...users);
    if (users.length < 200) break;
  }
  const signedIn = accounts.filter((user) => user.email && user.last_sign_in_at);
  // eslint-disable-next-line no-restricted-syntax -- the real instant: whether a ban still runs
  const now = Date.now();
  const banned = signedIn.filter(
    (user) => user.banned_until && Date.parse(user.banned_until) > now,
  );
  let tokenSeconds = 0;
  let ended = 0;
  for (const user of signedIn) {
    if (banned.includes(user)) continue;
    const session = await sessionFor(clients, user.email);
    tokenSeconds = Math.max(tokenSeconds, session.expires_in ?? 0);
    await endSession(clients.service, session.access_token, "global");
    earlier.push(session);
    ended += 1;
  }
  let alive = 0;
  for (const session of earlier) if (await sessionLives(clients, session)) alive += 1;
  return {
    accounts: accounts.length,
    ended,
    banned: banned.length,
    neverSignedIn: accounts.length - signedIn.length,
    checked: earlier.length,
    alive,
    tokenSeconds,
  };
}

/**
 * A session as the first active member of `role`, or of the account named by `email` (a local one).
 * The session only: whose address it is stays here.
 */
export async function roleSession(clients, role, email) {
  if (email) return sessionFor(clients, email);
  const members = await clients.service
    .from("members")
    .select("email")
    .eq("role", role)
    .eq("status", "active")
    .order("created_at", { ascending: true })
    .limit(1);
  if (members.error) throw new Error(`members read failed: ${members.error.message}`);
  const first = members.data?.[0]?.email;
  if (!first) throw new Error(`no active ${role} on this project`);
  return sessionFor(clients, first);
}

/**
 * Signs in as the first active staging member of `role` and returns the session, its cookies for the
 * app's host (Playwright's cookie shape), the service client, and `end`, which signs the session out
 * (`endSession`).
 */
export async function stagingSession({ base, role, supabaseUrl, publishableKey, secretKey }) {
  const hostname = assertStagingTarget({ base, supabaseUrl, role });
  const clients = stagingClients({ supabaseUrl, publishableKey, secretKey });
  const { service } = clients;
  const session = await roleSession(clients, role);

  const jar = new Map();
  const ssr = createServerClient(supabaseUrl, publishableKey, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (cookies) => cookies.forEach(({ name, value }) => jar.set(name, value)),
    },
  });
  const set = await ssr.auth.setSession({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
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
  const end = () => endSession(service, session.access_token);
  return { cookies, service, session, end };
}
