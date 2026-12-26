/**
 * The few Google calls v4.0 makes (ADR-0010), over `fetch`. The main app asks for the narrow
 * `drive.file` only: MaxOff sees and manages the files and folders it created, nothing else in the
 * account. The studio's own app (ADR-0020) asks for the whole Drive, which copying somebody else's
 * file needs. `about.get` gives the account's address, its stable id (`permissionId`) and the
 * storage quota under either, so no other Google scope is asked for. Every call takes its `fetch`,
 * so the tests run against a fake Drive.
 */
import { googleOrigins } from "./endpoints";
import type { DriveApp, DriveClient } from "./env";

export const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive";
/** What each app asks for, and must be given. */
export const APP_SCOPE: Record<DriveApp, string> = {
  main: DRIVE_FILE_SCOPE,
  personal: DRIVE_SCOPE,
};
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const tokenUrl = () => `${googleOrigins().oauth}/token`;
const driveApi = () => `${googleOrigins().api}/drive/v3`;
/** Drive's API, for a call without an account (a stranger's look at a pasted link, `copy.ts`). */
export const driveApiUrl = driveApi;
export const FOLDER_MIME = "application/vnd.google-apps.folder";

export type Fetch = typeof fetch;

/** Google refused the stored grant (revoked, expired, password changed): the Owner reconnects. */
export class DriveAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DriveAuthError";
  }
}

/**
 * Any other refusal from Google, with its HTTP status and, when Google names one, its `reason`
 * ("storageQuotaExceeded"). The reason is what tells refusals apart: several share one message.
 */
export class DriveApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly reason: string | null = null,
  ) {
    super(message);
    this.name = "DriveApiError";
  }
}

export function consentUrl(input: {
  clientId: string;
  scope: string;
  redirectUri: string;
  state: string;
  /** The account to sign in with, when it is known (a Reconnect). */
  account?: string | null;
}): string {
  const params = new URLSearchParams({
    client_id: input.clientId,
    redirect_uri: input.redirectUri,
    response_type: "code",
    scope: input.scope,
    // A refresh token on every connect, also on a reconnect of the same account. Google opens with that
    // account chosen; otherwise it asks which one, so "Use another account" can switch.
    access_type: "offline",
    ...(input.account
      ? { prompt: "consent", login_hint: input.account }
      : { prompt: "select_account consent" }),
    include_granted_scopes: "false",
    state: input.state,
  });
  return `${AUTH_URL}?${params.toString()}`;
}

export type Grant = {
  accessToken: string;
  /** Present on a connect (`prompt=consent`); a refresh keeps the stored one. */
  refreshToken: string | null;
  expiresAt: Date;
  /** When Google ends the refresh token by itself, if it says so (`refresh_token_expires_in`). */
  refreshEndsAt: Date | null;
  scopes: string[];
};

type TokenAnswer = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  refresh_token_expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
};

const GRANT_GONE = new Set(["invalid_grant", "unauthorized_client", "deleted_client"]);

async function tokenCall(
  fetchImpl: Fetch,
  body: Record<string, string>,
  now: Date,
): Promise<Grant> {
  const response = await fetchImpl(tokenUrl(), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
  });
  const answer = (await response.json().catch(() => ({}))) as TokenAnswer;
  if (!response.ok || !answer.access_token) {
    // Only a refused grant is the Owner's to fix (Reconnect): revoked or expired (`invalid_grant`),
    // or issued by an app that was since replaced or deleted (`invalid_grant` by the standard;
    // Google also answers `unauthorized_client` or `deleted_client`). A wrong client id or secret
    // (`invalid_client`), a redirect mismatch or an outage is ours: reported, never "reconnect".
    if (GRANT_GONE.has(answer.error ?? "")) {
      throw new DriveAuthError(
        answer.error_description ?? answer.error ?? "Google refused the grant",
      );
    }
    throw new DriveApiError(answer.error ?? "Google token call failed", response.status);
  }
  return {
    accessToken: answer.access_token,
    refreshToken: answer.refresh_token ?? null,
    expiresAt: new Date(now.getTime() + (answer.expires_in ?? 3600) * 1000),
    refreshEndsAt: answer.refresh_token_expires_in
      ? new Date(now.getTime() + answer.refresh_token_expires_in * 1000)
      : null,
    scopes: (answer.scope ?? "").split(" ").filter(Boolean),
  };
}

export function exchangeCode(
  fetchImpl: Fetch,
  input: { code: string; client: DriveClient; redirectUri: string },
  now: Date,
): Promise<Grant> {
  return tokenCall(
    fetchImpl,
    {
      grant_type: "authorization_code",
      code: input.code,
      client_id: input.client.clientId,
      client_secret: input.client.clientSecret,
      redirect_uri: input.redirectUri,
    },
    now,
  );
}

export function refreshAccess(
  fetchImpl: Fetch,
  input: { refreshToken: string; client: DriveClient },
  now: Date,
): Promise<Grant> {
  return tokenCall(
    fetchImpl,
    {
      grant_type: "refresh_token",
      refresh_token: input.refreshToken,
      client_id: input.client.clientId,
      client_secret: input.client.clientSecret,
    },
    now,
  );
}

/** Google's error body (Drive API v3): `errors[0].reason` names the refusal. */
export type ErrorBody = { error?: { message?: string; errors?: { reason?: string }[] } };

/** One Drive API call, its answer or a typed refusal. `core/drive` only: it carries the token. */
export async function driveCall<T>(
  fetchImpl: Fetch,
  accessToken: string,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetchImpl(`${driveApi()}${path}`, {
    ...init,
    headers: { ...(init.headers ?? {}), authorization: `Bearer ${accessToken}` },
  });
  if (response.status === 401) throw new DriveAuthError("Google refused the access token");
  const answer = (await response.json().catch(() => ({}))) as T & ErrorBody;
  if (!response.ok) {
    throw new DriveApiError(
      answer.error?.message ?? `Drive call failed (${response.status})`,
      response.status,
      answer.error?.errors?.[0]?.reason ?? null,
    );
  }
  return answer;
}

export type DriveAbout = {
  email: string;
  /** Stable for the account: what tells one connected account from another. */
  accountId: string;
  /** Null when the account has no limit (Google answers without one). */
  totalBytes: number | null;
  usedBytes: number;
};

export async function about(fetchImpl: Fetch, accessToken: string): Promise<DriveAbout> {
  const answer = await driveCall<{
    user?: { emailAddress?: string; permissionId?: string };
    storageQuota?: { limit?: string; usage?: string };
  }>(
    fetchImpl,
    accessToken,
    "/about?fields=user(emailAddress,permissionId),storageQuota(limit,usage)",
  );
  if (!answer.user?.emailAddress || !answer.user.permissionId) {
    throw new DriveApiError("Google did not say which account this is", 502);
  }
  return {
    email: answer.user.emailAddress,
    accountId: answer.user.permissionId,
    totalBytes: answer.storageQuota?.limit ? Number(answer.storageQuota.limit) : null,
    usedBytes: Number(answer.storageQuota?.usage ?? 0),
  };
}

export async function createFolder(
  fetchImpl: Fetch,
  accessToken: string,
  input: { name: string; parentId: string | null; description?: string },
): Promise<{ id: string }> {
  const answer = await driveCall<{ id?: string }>(fetchImpl, accessToken, "/files?fields=id", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: input.name,
      mimeType: FOLDER_MIME,
      ...(input.parentId ? { parents: [input.parentId] } : {}),
      ...(input.description ? { description: input.description } : {}),
    }),
  });
  if (!answer.id) throw new DriveApiError("Google made no folder", 502);
  return { id: answer.id };
}

export async function renameFolder(
  fetchImpl: Fetch,
  accessToken: string,
  input: { folderId: string; name: string },
): Promise<void> {
  await driveCall(
    fetchImpl,
    accessToken,
    `/files/${encodeURIComponent(input.folderId)}?fields=id`,
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: input.name }),
    },
  );
}

/** A file found in the studio Drive, by its id and size. */
export type FoundFile = { id: string; size: number | null };

/**
 * The files MaxOff made with this exact name in a folder, not in the trash, with their sizes
 * (`files.list`). v5.0 Leave out (owner's re-walk, 19 Dec 2026): a session Google no longer knows may
 * have finished, so the folder is asked; the caller decides from the names and sizes (a few at most:
 * more than one already means "check Drive"). The studio's own app (ADR-0020) is shown what people put
 * in the folder by hand too, so a file counts only with the `mark` its upload wrote at the start of its
 * description: nobody else's file is ever taken for MaxOff's.
 */
export async function filesNamed(
  fetchImpl: Fetch,
  accessToken: string,
  input: { parentId: string; name: string; mark: string },
): Promise<FoundFile[]> {
  const quote = (value: string) => value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const query = new URLSearchParams({
    q: `name = '${quote(input.name)}' and '${quote(input.parentId)}' in parents and trashed = false`,
    fields: "files(id,size,description)",
    pageSize: "100",
  });
  const answer = await driveCall<{
    files?: { id?: string; size?: string; description?: string }[];
  }>(fetchImpl, accessToken, `/files?${query.toString()}`);
  return (answer.files ?? [])
    .filter(
      (file): file is { id: string; size?: string } =>
        typeof file.id === "string" && (file.description ?? "").startsWith(input.mark),
    )
    .map((file) => ({ id: file.id, size: file.size === undefined ? null : Number(file.size) }));
}

/**
 * Moves a file MaxOff made to Drive's trash, or out of it (v5.0 Leave out and Put back, owner
 * 18 Dec 2026; `drive.file` covers it). Drive keeps a trashed file 30 days; MaxOff never deletes one.
 */
export async function setTrashed(
  fetchImpl: Fetch,
  accessToken: string,
  input: { fileId: string; trashed: boolean },
): Promise<void> {
  await driveCall(fetchImpl, accessToken, `/files/${encodeURIComponent(input.fileId)}?fields=id`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ trashed: input.trashed }),
  });
}

/**
 * Moves a file MaxOff made from one folder to another (v5.0 "Earlier versions", owner 18 Dec 2026):
 * the parents change, nothing is copied and no space is used. Optionally renames it on the way (a
 * clash in the folder it moves to).
 */
export async function moveFile(
  fetchImpl: Fetch,
  accessToken: string,
  input: { fileId: string; toFolderId: string; fromFolderId: string; name?: string },
): Promise<void> {
  const query = new URLSearchParams({
    addParents: input.toFolderId,
    removeParents: input.fromFolderId,
    fields: "id",
  });
  await driveCall(
    fetchImpl,
    accessToken,
    `/files/${encodeURIComponent(input.fileId)}?${query.toString()}`,
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input.name ? { name: input.name } : {}),
    },
  );
}

/**
 * Lets anyone with the folder's link view it (owner, 10 Dec 2026: the task's Admins open the
 * received files from the task without the studio's Google account). The task folder only: the
 * files and folders in it inherit it; never MaxOff's top folder, Clients or a month. Not findable
 * by search (allowFileDiscovery false). Asks first, so a folder already shared is left as it is.
 */
export async function shareWithLink(
  fetchImpl: Fetch,
  accessToken: string,
  folderId: string,
): Promise<void> {
  const path = `/files/${encodeURIComponent(folderId)}/permissions`;
  const listed = await driveCall<{ permissions?: Array<{ type?: string; role?: string }> }>(
    fetchImpl,
    accessToken,
    `${path}?fields=permissions(type,role)`,
  );
  const already = (listed.permissions ?? []).some(
    (permission) =>
      permission.type === "anyone" &&
      (permission.role === "reader" ||
        permission.role === "commenter" ||
        permission.role === "writer"),
  );
  if (already) return;
  await driveCall(fetchImpl, accessToken, `${path}?fields=id`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "anyone", role: "reader", allowFileDiscovery: false }),
  });
}

/**
 * Is a folder MaxOff made still usable: there, and not in the bin? Under `drive.file` Google
 * answers 404 for a file that is gone (or that MaxOff no longer may see).
 */
export async function folderUsable(
  fetchImpl: Fetch,
  accessToken: string,
  folderId: string,
): Promise<boolean> {
  try {
    const answer = await driveCall<{ trashed?: boolean }>(
      fetchImpl,
      accessToken,
      `/files/${encodeURIComponent(folderId)}?fields=id,trashed`,
    );
    return answer.trashed !== true;
  } catch (error) {
    if (error instanceof DriveApiError && error.status === 404) return false;
    throw error;
  }
}
