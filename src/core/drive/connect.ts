import "server-only";

import { cookies, headers } from "next/headers";

import { getCurrentMember } from "@/core/auth/server";
import { createServerSupabase } from "@/core/db/server";
import { createServiceSupabase } from "@/core/db/service";
import { resolveAppOrigin } from "@/core/lib/app-url";
import { captureException } from "@/core/observability/capture";
import { can } from "@/core/permissions/can";
import { systemClock } from "@/core/time";

import { type DriveApp, driveApp, type DriveClient, readDriveEnv } from "./env";
import { ROOT_FOLDER } from "./folders";
import {
  about,
  APP_SCOPE,
  consentUrl,
  createFolder,
  DriveAuthError,
  exchangeCode,
  type Fetch,
  folderUsable,
  refreshAccess,
} from "./google";
import { folderClaims, folderStore } from "./server";
import { decryptToken, encryptToken } from "./token-crypto";
import { googleOrigins } from "./endpoints";

/**
 * The Owner's Google sign-in for Drive (v4.0, ADR-0010): start → Google's consent screen →
 * callback. The `state` is random, kept in a short-lived httpOnly cookie on `/api/drive` and
 * tied to the member who started, so a callback from another person or another tab's start is
 * refused; it also keeps which Google app was used (ADR-0020), and only that app's own permission is
 * asked for; and what was tapped, so a Reconnect that comes back with another account changes nothing.
 * The tokens are sealed before they reach the database, and the account's address is stored there only
 * (never logged, never in the repo).
 */

export const DRIVE_CALLBACK_PATH = "/api/drive/callback";
export const DRIVE_SETTINGS_PATH = "/settings/drive";
const STATE_COOKIE = "maxoff_drive_state";
const STATE_MAX_AGE_SECONDS = 600;

/** What the settings screen says after the round trip (`?drive=`). */
export type ConnectOutcome =
  | "connected"
  | "reconnected"
  | "account_switched"
  | "another_account"
  | "folder_not_seen"
  | "cancelled"
  | "expired"
  | "no_access"
  | "other_app"
  | "failed"
  | "off";

export function settingsUrl(outcome: ConnectOutcome): string {
  return `${DRIVE_SETTINGS_PATH}?drive=${outcome}`;
}

async function redirectUri(): Promise<string> {
  const head = await headers();
  const origin = resolveAppOrigin(
    process.env.NEXT_PUBLIC_APP_URL,
    head.get("host"),
    head.get("x-forwarded-proto"),
    process.env.NEXT_PUBLIC_APP_ENV,
  );
  return `${origin}${DRIVE_CALLBACK_PATH}`;
}

function randomState(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

/** Secure on staging, production and any https origin (a preview); plain http only on a laptop. */
async function secureCookies(): Promise<boolean> {
  const appEnv = process.env.NEXT_PUBLIC_APP_ENV;
  if (appEnv === "staging" || appEnv === "production") return true;
  return (await redirectUri()).startsWith("https://");
}

/** What was tapped: Connect and Reconnect stay with the account there is, "Use another account" changes it. */
type Meant = "same" | "another";

/** Where the start route sends the Owner: Google's consent screen, or back with why not. */
export async function startDriveConnect({
  anotherAccount = false,
}: { anotherAccount?: boolean } = {}): Promise<string> {
  const member = await getCurrentMember();
  if (!member) return "/login";
  if (!can(member.role, "drive.manage")) return "/forbidden?for=drive.manage";
  const env = readDriveEnv();
  if (env.mode === "off") return settingsUrl("off");

  const { app, client } = env.connectWith;
  const meant: Meant = anotherAccount ? "another" : "same";
  const state = randomState();
  (await cookies()).set(STATE_COOKIE, `${state}.${member.id}.${app}.${meant}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: await secureCookies(),
    path: "/api/drive",
    maxAge: STATE_MAX_AGE_SECONDS,
  });
  return consentUrl({
    clientId: client.clientId,
    scope: APP_SCOPE[app],
    redirectUri: await redirectUri(),
    state,
    account: meant === "same" ? await accountInUse(member.id) : null,
  });
}

/** Only so that Google opens with the right account: when it can't be read, the sign-in goes on without it. */
async function accountInUse(memberId: string): Promise<string | null> {
  try {
    const row = await storedRow(await orgOf(memberId));
    return row && row.state !== "disconnected" ? row.google_email : null;
  } catch (error) {
    captureException(error);
    return null;
  }
}

/** The app a sign-in was started with and what was tapped, when this answer is to it (its state, its person). */
function startedWith(
  cookie: string | undefined,
  state: string | null,
  memberId: string,
): { app: DriveApp; meant: Meant } | null {
  if (!cookie || !state) return null;
  const [kept, startedBy, name, meant] = cookie.split(".");
  if (kept !== state || startedBy !== memberId) return null;
  // Started on an earlier release: the first ones knew the main app only, none kept what was tapped (it ends as there).
  const app = driveApp(name ?? "main");
  return app && { app, meant: meant === "same" ? "same" : "another" };
}

/** The callback: checks the state, takes the grant, prepares the top folder, stores it all. */
export async function completeDriveConnect(
  params: URLSearchParams,
  fetchImpl: Fetch = fetch,
): Promise<string> {
  const member = await getCurrentMember();
  if (!member) return "/login";
  if (!can(member.role, "drive.manage")) return "/forbidden?for=drive.manage";

  const jar = await cookies();
  const started = startedWith(jar.get(STATE_COOKIE)?.value, params.get("state"), member.id);
  jar.delete({ name: STATE_COOKIE, path: "/api/drive" });
  if (!started) return settingsUrl("expired");
  const { app, meant } = started;
  if (params.get("error")) return settingsUrl("cancelled");
  const code = params.get("code");
  if (!code) return settingsUrl("failed");

  const env = readDriveEnv();
  if (env.mode === "off") return settingsUrl("off");
  const client = env.apps[app];
  if (!client) return settingsUrl("expired");

  try {
    const now = systemClock();
    const grant = await exchangeCode(
      fetchImpl,
      { code, client, redirectUri: await redirectUri() },
      now,
    );
    if (!grant.refreshToken || !grant.scopes.includes(APP_SCOPE[app])) {
      return settingsUrl("no_access");
    }
    const account = await about(fetchImpl, grant.accessToken);
    const orgId = await orgOf(member.id);
    const previous = await storedConnection(orgId);
    // A Reconnect never changes the account: new files would go to another Drive without a word. Through the studio's
    // own app that is the likely slip, as Google lets in only the account that made it. Nothing is made or stored.
    if (meant === "same" && previous?.connected && previous.accountId !== account.accountId) {
      return settingsUrl("another_account");
    }
    // Never back to the main app (the database refuses it too): it can't see what the other app
    // made, so it would make a second top folder and every newer file would read as removed.
    if (app === "main" && previous?.accountId === account.accountId && previous.app !== "main") {
      return settingsUrl("other_app");
    }
    const rootFolderId = await prepareRoot(orgId, account.accountId, {
      make: (input) => createFolder(fetchImpl, grant.accessToken, input),
      usable: (folderId) => folderUsable(fetchImpl, grant.accessToken, folderId),
      // Only when another app takes over in the same account.
      stillSeen: async (folderId) =>
        previous !== null &&
        previous.accountId === account.accountId &&
        previous.app !== app &&
        (await seenByAppBefore(fetchImpl, env.apps, previous, folderId, now)),
    });
    if (rootFolderId === null) return settingsUrl("folder_not_seen");
    const sealedRefresh = await encryptToken(grant.refreshToken, env.tokenKey);

    const supabase = await createServerSupabase();
    const { data: action, error } = await supabase.rpc("drive_connect_complete", {
      p_email: account.email,
      p_sub: account.accountId,
      p_refresh_enc: sealedRefresh,
      p_access_enc: await encryptToken(grant.accessToken, env.tokenKey),
      p_expires_at: grant.expiresAt.toISOString(),
      p_scopes: grant.scopes,
      p_root_folder_id: rootFolderId,
      p_oauth_app: app,
      p_grant_ends_at: grant.refreshEndsAt?.toISOString() ?? null,
    });
    if (error) throw new Error(`drive_connect_complete: ${error.message}`);
    // Connected from here on: what follows is best effort and never turns the answer into
    // "failed" (review S5).
    if (action === "account_switched" && previous && previous.accountId !== account.accountId) {
      // The old account forgets MaxOff. Never on a reconnect of the same account: revoking
      // that grant would revoke the one just stored, or stop uploads the other app opened.
      await revokeGrant(previous.refreshToken, fetchImpl);
    }
    await recordFirstReading(orgId, sealedRefresh, account.totalBytes, account.usedBytes);
    return settingsUrl(
      action === "reconnected" || action === "account_switched" ? action : "connected",
    );
  } catch (error) {
    if (error instanceof DriveAuthError) return settingsUrl("no_access");
    throw error;
  }
}

async function orgOf(memberId: string): Promise<string> {
  const service = createServiceSupabase();
  const { data, error } = await service
    .from("members")
    .select("org_id")
    .eq("id", memberId)
    .single();
  if (error) throw new Error(`members: ${error.message}`);
  return data.org_id;
}

/**
 * Whether the app used until now still sees MaxOff's folder, outside the bin. No when it can't be asked for good (its
 * access was taken back, its settings are gone), so nobody is held up by it; an outage throws, and is tried again.
 */
async function seenByAppBefore(
  fetchImpl: Fetch,
  apps: Record<DriveApp, DriveClient | null>,
  before: { app: string; refreshToken: string | null },
  folderId: string,
  now: Date,
): Promise<boolean> {
  const app = driveApp(before.app);
  const client = app && apps[app];
  if (!client || !before.refreshToken) return false;
  try {
    const grant = await refreshAccess(
      fetchImpl,
      { refreshToken: before.refreshToken, client },
      now,
    );
    return await folderUsable(fetchImpl, grant.accessToken, folderId);
  } catch (error) {
    if (error instanceof DriveAuthError) return false;
    throw error;
  }
}

/**
 * MaxOff's top folder in this account: the one already made for it (a reconnect) while it is
 * still there and not in the bin, otherwise a new "MaxOff" folder in My Drive, which the cached
 * key then points at (review S6). Kept in the folder cache under the account, so switching to
 * another account makes that account its own and never reuses (or deletes) the first's.
 *
 * Null, and nothing made: this sign-in can't see the folder while the app before it still can. A second
 * top folder would hide every older file from MaxOff.
 */
async function prepareRoot(
  orgId: string,
  accountId: string,
  drive: {
    make: (input: { name: string; parentId: null; description: string }) => Promise<{ id: string }>;
    usable: (folderId: string) => Promise<boolean>;
    stillSeen: (folderId: string) => Promise<boolean>;
  },
): Promise<string | null> {
  const store = folderStore(createServiceSupabase(), orgId);
  const step = {
    kind: "root",
    name: ROOT_FOLDER,
    clientId: null,
    month: null,
    taskId: null,
  } as const;
  const cached = await store.find(step, accountId);
  if (cached && (await drive.usable(cached.driveFolderId))) return cached.driveFolderId;
  if (cached && (await drive.stillSeen(cached.driveFolderId))) return null;
  // One maker per top folder (walk, 10 Dec 2026): a double callback makes it once. The key names
  // the folder it replaces, so a reconnect after the old one went to the bin makes a fresh one.
  const claim = folderClaims(createServiceSupabase(), orgId, accountId, systemClock);
  const made = await claim(`root:${cached?.driveFolderId ?? "new"}`, () =>
    drive.make({
      name: ROOT_FOLDER,
      parentId: null,
      description: "Made by MaxOff for the studio's client work, by client and month.",
    }),
  );
  if (cached) return (await store.replace(cached, made.id)).driveFolderId;
  return (await store.put(step, accountId, null, made.id)).driveFolderId;
}

async function storedRow(orgId: string) {
  const { data, error } = await createServiceSupabase()
    .from("drive_account")
    .select("google_sub, google_email, state, oauth_app, refresh_token_encrypted")
    .eq("org_id", orgId)
    .maybeSingle();
  if (error) throw new Error(`drive_account: ${error.message}`);
  return data;
}

/** The connection stored before this sign-in: its account, its app and its grant, when readable. */
async function storedConnection(orgId: string): Promise<{
  accountId: string;
  app: string;
  /** Not disconnected: in use, or waiting for a Reconnect. */
  connected: boolean;
  refreshToken: string | null;
} | null> {
  const env = readDriveEnv();
  if (env.mode === "off") return null;
  const data = await storedRow(orgId);
  if (!data) return null;
  let refreshToken: string | null = null;
  if (data.refresh_token_encrypted) {
    refreshToken = await decryptToken(data.refresh_token_encrypted, env.tokenKey).catch(() => null);
  }
  return {
    accountId: data.google_sub,
    app: data.oauth_app,
    connected: data.state !== "disconnected",
    refreshToken,
  };
}

/**
 * The space Google reported at sign-in, so Settings shows it at once (alerts as the daily
 * check). Best effort: the connection is already stored, so a failure here is reported and the
 * Owner still hears "connected"; the morning check fills it in.
 */
async function recordFirstReading(
  orgId: string,
  sealedRefresh: string,
  total: number | null,
  used: number,
) {
  if (total === null || total <= 0) return;
  const { error } = await createServiceSupabase().rpc("drive_record_quota", {
    p_org: orgId,
    p_read_refresh_enc: sealedRefresh,
    p_total: total,
    p_used: used,
  });
  if (error) captureException(new Error(`drive_record_quota at connect: ${error.message}`));
}

/**
 * Disconnect, in two halves around `drive_disconnect()`: the stored grant is read first (the
 * database drops it), and Google is asked to forget it after (best effort: the Owner may already
 * have removed MaxOff in their Google account). Revoking only after the database has
 * disconnected means a failed disconnect never leaves a "connected" account with a dead grant.
 */
export async function storedGrant(memberId: string): Promise<string | null> {
  const env = readDriveEnv();
  if (env.mode === "off") return null;
  const { data, error } = await createServiceSupabase()
    .from("drive_account")
    .select("refresh_token_encrypted")
    .eq("org_id", await orgOf(memberId))
    .maybeSingle();
  if (error) throw new Error(`drive_account: ${error.message}`);
  if (!data?.refresh_token_encrypted) return null;
  try {
    return await decryptToken(data.refresh_token_encrypted, env.tokenKey);
  } catch {
    // Sealed with an older key: nothing to revoke from here; disconnecting still works.
    return null;
  }
}

export async function revokeGrant(token: string | null, fetchImpl: Fetch = fetch) {
  if (!token) return;
  try {
    await fetchImpl(`${googleOrigins().oauth}/revoke`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }).toString(),
    });
  } catch {
    // Best effort: the database has already disconnected.
  }
}
