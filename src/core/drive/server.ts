import "server-only";

import { createServiceSupabase, type ServiceSupabase } from "@/core/db/service";
import { captureException } from "@/core/observability/capture";
import type { Clock } from "@/core/time";

import { type CachedFolder, type FolderClaim, type FolderStore } from "./ensure";
import { driveApp, readDriveEnv } from "./env";
import type { FolderStep } from "./folders";
import { about, DriveAuthError, type Fetch, refreshAccess } from "./google";
import { filesSeen } from "./resumable";
import { decryptToken, encryptToken } from "./token-crypto";

/**
 * The Worker's side of the connected Drive (v4.0, ADR-0010), service role only: the tokens are
 * read and refreshed here and never leave the server; the Owner's screens read
 * `drive_status()`, which holds no token. A refused grant moves the account to
 * `needs_reconnect` (the Owner is told once by the database) instead of failing every call.
 */

/** An access token is renewed this long before Google says it ends. */
const RENEW_BEFORE_MS = 5 * 60_000;

export type DriveConnection = {
  orgId: string;
  accountId: string;
  accessToken: string;
  rootFolderId: string | null;
};

export type AccountRow = {
  org_id: string;
  google_sub: string;
  refresh_token_encrypted: string | null;
  access_token_encrypted: string | null;
  token_expires_at: string | null;
  root_folder_id: string | null;
  /** The Google app that issued the connection: the only one that can renew it (ADR-0020). */
  oauth_app: string;
};

export const ACCOUNT_COLUMNS =
  "org_id, google_sub, refresh_token_encrypted, access_token_encrypted, token_expires_at, root_folder_id, oauth_app";

/** The error the database keeps for the Owner: short, and never a token. */
function errorWords(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.slice(0, 300);
}

/** The words kept for the Owner when the sealing key changed and the stored grant is unreadable. */
const KEY_CHANGED =
  "MaxOff's Drive key changed on this server, so the stored access can't be read. Reconnect.";

/**
 * A usable access token for one connected account: the stored one while it is fresh (unless
 * `forceRefresh`), otherwise a refresh (stored again, sealed). `null` when Drive is not set up
 * here or the account is not connected. A refused refresh, or a stored grant this server can no
 * longer open (`DRIVE_TOKEN_KEY` changed), marks the account `needs_reconnect` and returns `null`.
 * The renewal goes through the app that issued the connection; when that app's settings are missing
 * here, that is ours to fix: reported, `null`, and the connection stays as it is.
 * Every write names the sealed refresh token this read saw, so nothing lands on a connection the
 * Owner has replaced in the meantime (review S4).
 */
export async function connectionFor(input: {
  service: ServiceSupabase;
  row: AccountRow;
  fetchImpl: Fetch;
  now: Date;
  forceRefresh?: boolean;
}): Promise<DriveConnection | null> {
  const env = readDriveEnv();
  const sealedRefresh = input.row.refresh_token_encrypted;
  if (env.mode === "off" || !sealedRefresh) return null;
  const base = {
    orgId: input.row.org_id,
    accountId: input.row.google_sub,
    rootFolderId: input.row.root_folder_id,
  };

  const expiresAt = input.row.token_expires_at ? Date.parse(input.row.token_expires_at) : 0;
  const fresh = expiresAt - RENEW_BEFORE_MS > input.now.getTime();
  if (!input.forceRefresh && input.row.access_token_encrypted && fresh) {
    try {
      const accessToken = await decryptToken(input.row.access_token_encrypted, env.tokenKey);
      return { ...base, accessToken };
    } catch {
      // Sealed under another key: fall through to the refresh, which says so if it fails too.
    }
  }

  const app = driveApp(input.row.oauth_app);
  const client = app && env.apps[app];
  if (!client) {
    reportMissingApp(input.row.oauth_app);
    return null;
  }
  let refreshToken: string;
  try {
    refreshToken = await decryptToken(sealedRefresh, env.tokenKey);
  } catch {
    await markNeedsReconnect(input.service, input.row, KEY_CHANGED);
    return null;
  }
  try {
    const grant = await refreshAccess(input.fetchImpl, { refreshToken, client }, input.now);
    const { error } = await input.service.rpc("drive_store_access_token", {
      p_org: input.row.org_id,
      p_read_refresh_enc: sealedRefresh,
      p_access_enc: await encryptToken(grant.accessToken, env.tokenKey),
      p_expires_at: grant.expiresAt.toISOString(),
    });
    if (error) throw new Error(`drive_store_access_token: ${error.message}`);
    return { ...base, accessToken: grant.accessToken };
  } catch (error) {
    if (!(error instanceof DriveAuthError)) throw error;
    await markNeedsReconnect(input.service, input.row, errorWords(error));
    return null;
  }
}

let missingAppReported = false;

/** Once per running server: every upload asks, and one report is enough to act on. */
function reportMissingApp(app: string) {
  if (missingAppReported) return;
  missingAppReported = true;
  captureException(
    new Error(
      `Google Drive is connected through the "${app}" app, whose settings are missing here`,
    ),
  );
}

async function markNeedsReconnect(service: ServiceSupabase, row: AccountRow, words: string) {
  const { error } = await service.rpc("drive_mark_needs_reconnect", {
    p_org: row.org_id,
    p_read_refresh_enc: row.refresh_token_encrypted ?? "",
    p_error: words,
  });
  if (error) throw new Error(`drive_mark_needs_reconnect: ${error.message}`);
}

/**
 * Runs one Drive call with the account's access token. Google may drop an access token before
 * its expiry: a 401 on a stored token is answered with one forced refresh and a retry, and only
 * a refused refresh means "reconnect" (review S2). `null` when there is no usable connection.
 */
export async function withDrive<T>(
  input: { service: ServiceSupabase; row: AccountRow; fetchImpl: Fetch; now: Date },
  call: (connection: DriveConnection) => Promise<T>,
): Promise<T | null> {
  const connection = await connectionFor(input);
  if (!connection) return null;
  try {
    return await call(connection);
  } catch (error) {
    if (!(error instanceof DriveAuthError)) throw error;
    const renewed = await connectionFor({ ...input, forceRefresh: true });
    if (!renewed) return null;
    try {
      return await call(renewed);
    } catch (again) {
      if (!(again instanceof DriveAuthError)) throw again;
      await markNeedsReconnect(input.service, input.row, errorWords(again));
      return null;
    }
  }
}

/**
 * `withDrive` for the many calls of one run (the copier, v5.5): the connection is opened once and kept, and
 * when Google drops the token in the middle, the calls refused together share one renewal.
 */
export function driveCalls(input: {
  service: ServiceSupabase;
  row: AccountRow;
  fetchImpl: Fetch;
  clock: Clock;
}): <T>(call: (connection: DriveConnection) => Promise<T>) => Promise<T | null> {
  const open = (forceRefresh: boolean) => {
    const opening = connectionFor({ ...input, now: input.clock(), forceRefresh });
    // A failure to connect is the next call's to try again.
    opening.catch(() => {
      if (current === opening) current = null;
    });
    return opening;
  };
  let current: Promise<DriveConnection | null> | null = null;
  return async (call) => {
    const used = (current ??= open(false));
    const connection = await used;
    if (!connection) return null;
    try {
      return await call(connection);
    } catch (error) {
      if (!(error instanceof DriveAuthError)) throw error;
      if (current === used) current = open(true);
      const renewed = await (current ??= open(true));
      if (!renewed) return null;
      try {
        return await call(renewed);
      } catch (again) {
        if (!(again instanceof DriveAuthError)) throw again;
        await markNeedsReconnect(input.service, input.row, errorWords(again));
        return null;
      }
    }
  };
}

export type SpaceCheckReport = {
  checked: number;
  alerts: number;
  needsReconnect: number;
  failed: { orgId: string; error: string }[];
  /** v4.5 "Removed in Drive": received upload-link files checked, found gone, found back. */
  uploads: { checked: number; removed: number; restored: number };
};

/**
 * One organisation's quota, read again now (v4.5 C8, WORKFLOWS §5B.6: the upload space guard's
 * reading is refreshed when older than 5 minutes). The same read and record as the daily check;
 * no usable connection, or an account with no limit, changes nothing.
 */
export async function refreshDriveQuota(input: {
  service: ServiceSupabase;
  orgId: string;
  fetchImpl: Fetch;
  now: Date;
}): Promise<void> {
  if (readDriveEnv().mode === "off") return;
  const { data: row, error } = await input.service
    .from("drive_account")
    .select(ACCOUNT_COLUMNS)
    .eq("org_id", input.orgId)
    .eq("state", "connected")
    .maybeSingle();
  if (error) throw new Error(`drive_account: ${error.message}`);
  if (!row) return;
  const space = await withDrive({ ...input, row }, (connection) =>
    about(input.fetchImpl, connection.accessToken),
  );
  if (!space || space.totalBytes === null) return;
  const { error: dbError } = await input.service.rpc("drive_record_quota", {
    p_org: row.org_id,
    p_read_refresh_enc: row.refresh_token_encrypted ?? "",
    p_total: space.totalBytes,
    p_used: space.usedBytes,
  });
  if (dbError) throw new Error(`drive_record_quota: ${dbError.message}`);
}

/**
 * `drive_space_check` (WORKFLOWS §8, daily): reads each connected account's used and total
 * space and stores it; the database tells the Owner once at 80 % and once at 90 %. An account
 * with no limit is read but not stored (nothing to alert on). Nothing to do without the Google
 * settings. A failure on one account is reported and leaves the others alone.
 */
export async function runDriveSpaceCheck(input: {
  service: ServiceSupabase;
  fetchImpl: Fetch;
  now: Date;
}): Promise<SpaceCheckReport> {
  const report: SpaceCheckReport = {
    checked: 0,
    alerts: 0,
    needsReconnect: 0,
    failed: [],
    uploads: { checked: 0, removed: 0, restored: 0 },
  };
  if (readDriveEnv().mode === "off") return report;

  for (const row of await connectedAccounts(input.service)) {
    try {
      const space = await withDrive({ ...input, row }, (connection) =>
        about(input.fetchImpl, connection.accessToken),
      );
      if (!space) {
        report.needsReconnect += 1;
        continue;
      }
      report.checked += 1;
      if (space.totalBytes === null) continue;
      const { data: level, error: dbError } = await input.service.rpc("drive_record_quota", {
        p_org: row.org_id,
        p_read_refresh_enc: row.refresh_token_encrypted ?? "",
        p_total: space.totalBytes,
        p_used: space.usedBytes,
      });
      if (dbError) throw new Error(`drive_record_quota: ${dbError.message}`);
      if (level && level > 0) report.alerts += 1;
    } catch (error) {
      report.failed.push({ orgId: row.org_id, error: errorWords(error) });
    }
  }

  try {
    report.uploads = await checkUploadedFilesInDrive(input);
  } catch (error) {
    report.failed.push({ orgId: "uploads", error: errorWords(error) });
  }
  return report;
}

async function connectedAccounts(service: ServiceSupabase): Promise<AccountRow[]> {
  const { data, error } = await service
    .from("drive_account")
    .select(ACCOUNT_COLUMNS)
    .eq("state", "connected");
  if (error) throw new Error(`drive_account: ${error.message}`);
  return data ?? [];
}

/** Files claimed per call of `upload_drive_check_daily`, and calls per run (5,000 files a day). */
const DRIVE_CHECK_BATCH = 200;
const DRIVE_CHECK_BATCHES = 25;

/**
 * The daily "Removed in Drive" pass (v4.5, Q7; WORKFLOWS §8 `drive_space_check`): the received
 * files of upload links active in the last 30 days, and the files found removed in the last 30
 * days (a file restored from the bin comes back), each read from Drive by metadata only
 * (`files.get`, `id,trashed`), on its organisation's connected account. `upload_drive_check_daily`
 * stamps what it hands out, so a file that could not be read waits for the next day; only a 404
 * or the bin marks a file, and nobody is notified (DATA-MODEL §8a). MaxOff never deletes, moves
 * or trashes a file.
 * The account is read as it stands once files are due, and used only for files that are its own: its
 * access may have been renewed a moment ago (the row read before would renew it again), and an account
 * replaced since would answer "not found" for another's files.
 */
async function checkUploadedFilesInDrive(input: {
  service: ServiceSupabase;
  fetchImpl: Fetch;
  now: Date;
}): Promise<SpaceCheckReport["uploads"]> {
  const tally = { checked: 0, removed: 0, restored: 0 };
  for (let batch = 0; batch < DRIVE_CHECK_BATCHES; batch += 1) {
    const { data: due, error } = await input.service.rpc("upload_drive_check_daily", {
      p_now: input.now.toISOString(),
      p_limit: DRIVE_CHECK_BATCH,
    });
    if (error) throw new Error(`upload_drive_check_daily: ${error.message}`);
    if (!due || due.length === 0) break;

    const { data: owners, error: ownersError } = await input.service
      .from("upload_files")
      .select("id, org_id, account_sub")
      .in(
        "id",
        due.map((file) => file.file_id),
      );
    if (ownersError) throw new Error(`upload_files: ${ownersError.message}`);
    const ownerOf = new Map((owners ?? []).map((file) => [file.id, file]));

    for (const row of await connectedAccounts(input.service)) {
      const files = due.filter((file) => {
        const owner = ownerOf.get(file.file_id);
        return owner?.org_id === row.org_id && owner.account_sub === row.google_sub;
      });
      if (files.length === 0) continue;
      const seen = await withDrive({ ...input, row }, (connection) =>
        filesSeen(
          input.fetchImpl,
          connection.accessToken,
          files.map((file) => file.drive_file_id),
        ),
      );
      if (!seen) continue;
      for (const file of files) {
        const outcome = seen.get(file.drive_file_id);
        if (!outcome) continue;
        tally.checked += 1;
        const { data: state, error: seenError } = await input.service.rpc("upload_drive_seen", {
          p_file_id: file.file_id,
          p_outcome: outcome,
          p_at: input.now.toISOString(),
        });
        if (seenError) throw new Error(`upload_drive_seen: ${seenError.message}`);
        if (file.state === "done" && state === "missing_in_drive") tally.removed += 1;
        if (file.state === "missing_in_drive" && state === "done") tally.restored += 1;
      }
    }
    if (due.length < DRIVE_CHECK_BATCH) break;
  }
  return tally;
}

export function driveSpaceCheckJob(clock: Clock): Promise<SpaceCheckReport> {
  return runDriveSpaceCheck({ service: createServiceSupabase(), fetchImpl: fetch, now: clock() });
}

/** The folder cache (`drive_folders`) for one organisation, through its service-role functions. */
export function folderStore(service: ServiceSupabase, orgId: string): FolderStore {
  const key = (step: FolderStep, accountId: string) => ({
    p_org: orgId,
    p_account_sub: accountId,
    p_kind: step.kind,
    // The generated types mark a function's arguments not-null; null is "not keyed by this".
    p_client: step.clientId as string,
    p_month: step.month as string,
    p_task: step.taskId as string,
  });
  const toCached = (
    row: {
      id: string | null;
      drive_folder_id: string | null;
      name: string | null;
      shared_at?: string | null;
      parent_id?: string | null;
    } | null,
  ) =>
    row?.id && row.drive_folder_id && row.name
      ? {
          id: row.id,
          driveFolderId: row.drive_folder_id,
          name: row.name,
          sharedAt: row.shared_at ?? null,
          parentId: row.parent_id ?? null,
        }
      : null;

  return {
    async find(step, accountId) {
      const { data, error } = await service.rpc("drive_folder_find", key(step, accountId));
      if (error) throw new Error(`drive_folder_find: ${error.message}`);
      return toCached(data);
    },
    async put(step, accountId, parent: CachedFolder | null, driveFolderId) {
      const { data, error } = await service.rpc("drive_folder_put", {
        ...key(step, accountId),
        p_parent: (parent?.id ?? null) as string,
        p_drive_folder_id: driveFolderId,
        p_name: step.name,
      });
      if (error) throw new Error(`drive_folder_put: ${error.message}`);
      const cached = toCached(data);
      if (!cached) throw new Error("drive_folder_put returned no folder");
      return cached;
    },
    async replace(folder, driveFolderId) {
      const { data, error } = await service.rpc("drive_folder_replace", {
        p_org: orgId,
        p_id: folder.id,
        p_drive_folder_id: driveFolderId,
      });
      if (error) throw new Error(`drive_folder_replace: ${error.message}`);
      const cached = toCached(data);
      if (!cached) throw new Error("drive_folder_replace returned no folder");
      return cached;
    },
    async byId(id) {
      const { data, error } = await service
        .from("drive_folders")
        .select("id, drive_folder_id, name, shared_at, parent_id")
        .eq("org_id", orgId)
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(`drive_folders: ${error.message}`);
      return toCached(data);
    },
    async markShared(folder) {
      const { error } = await service.rpc("drive_folder_mark_shared", {
        p_org: orgId,
        p_id: folder.id,
      });
      if (error) throw new Error(`drive_folder_mark_shared: ${error.message}`);
    },
    async rename(folder, name) {
      const { data, error } = await service.rpc("drive_folder_rename", {
        p_org: orgId,
        p_id: folder.id,
        p_name: name,
      });
      if (error) throw new Error(`drive_folder_rename: ${error.message}`);
      const cached = toCached(data);
      if (!cached) throw new Error("drive_folder_rename returned no folder");
      return cached;
    },
  };
}

/** Another run kept making the same folder for too long: the caller answers "try again soon". */
export class DriveBusyError extends Error {
  constructor() {
    super("Another upload is making this Drive folder.");
    this.name = "DriveBusyError";
  }
}

/** How long a run waits for another to make a folder, and how often it asks. */
const CLAIM_WAIT_MS = 15_000;
const CLAIM_POLL_MS = 300;

/**
 * One maker per Drive folder across Workers, pages and devices (walk, 10 Dec 2026; the claims in
 * `drive_folder_claims`): the run that claims a key makes the folder and records it; a run that
 * finds the key being made waits for its id (DriveBusyError after 15 s); a made key is reused.
 */
export function folderClaims(
  service: ServiceSupabase,
  orgId: string,
  accountSub: string,
  clock: Clock,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): FolderClaim {
  // The database's claim alone decides (review 2, R8: a promise shared inside a Worker could hang
  // every request on it when the first one was cancelled).
  return async (key, make) => {
    for (let waited = 0; waited <= CLAIM_WAIT_MS; waited += CLAIM_POLL_MS) {
      const { data, error } = await service.rpc("drive_folder_claim", {
        p_org: orgId,
        p_account_sub: accountSub,
        p_key: key,
        p_now: clock().toISOString(),
      });
      if (error) throw new Error(`drive_folder_claim: ${error.message}`);
      const claim = data as { state: "yours" | "made" | "wait"; drive_folder_id?: string } | null;
      if (claim?.state === "made" && claim.drive_folder_id) return { id: claim.drive_folder_id };
      if (claim?.state === "yours") {
        let made: { id: string };
        try {
          made = await make();
        } catch (error) {
          // Let the claim go at once, so the next run makes the folder (review 2, R8).
          await service.rpc("drive_folder_claim_release", {
            p_org: orgId,
            p_account_sub: accountSub,
            p_key: key,
          });
          throw error;
        }
        const { data: kept, error: doneError } = await service.rpc("drive_folder_claim_done", {
          p_org: orgId,
          p_account_sub: accountSub,
          p_key: key,
          p_drive_folder_id: made.id,
          p_now: clock().toISOString(),
        });
        if (doneError) throw new Error(`drive_folder_claim_done: ${doneError.message}`);
        return { id: kept ?? made.id };
      }
      await sleep(CLAIM_POLL_MS);
    }
    throw new DriveBusyError();
  };
}
