import "server-only";

import type { ServiceSupabase } from "@/core/db/service";
import { captureException } from "@/core/observability/capture";

import { type CachedFolder, ensureTaskFolder } from "./ensure";
import { readDriveEnv } from "./env";
import { ROOT_FOLDER, type TaskFolderInput } from "./folders";
import {
  createFolder,
  DriveApiError,
  DriveAuthError,
  type Fetch,
  folderUsable,
  renameFolder,
  shareWithLink,
} from "./google";
import { markChecked, recentlyChecked, repairIfGone } from "./repair";

export { forgetChecks as forgetFolderChecks } from "./repair";
import {
  ensureSubfolderChain,
  type FileFacts,
  type SubfolderChain,
  fileFacts,
  type FileSeen,
  filesSeen,
  openResumableSession,
  type SubfolderStore,
  type UploadPolicy,
} from "./resumable";
import { type AccountRow, folderClaims, folderStore, withDrive } from "./server";
import { decryptToken, encryptToken } from "./token-crypto";

/**
 * The Worker's side of one browser-to-Drive upload (shared: v4.5 upload links, v5.0 hand-ins;
 * ADR-0010 amendment 2026-11-19, accepted 25 Nov 2026; adapted from v5.0's aeff0d5). The caller has
 * already passed its own permission, scope and state checks in the database; this makes the task's
 * folder and the caller's subfolders (`‹task›/‹top›/‹relative path›`: an uploader's name, or a
 * hand-in's `v2`), opens the session under the caller's policy, and seals its address for storage.
 * The browser is given the address only, never a token.
 */

const ACCOUNT_COLUMNS =
  "org_id, google_sub, refresh_token_encrypted, access_token_encrypted, token_expires_at, root_folder_id";

/** Drive is not set up, not connected, needs reconnecting, or was switched to another account. */
export class DriveUnavailableError extends Error {
  constructor() {
    super("Google Drive is not connected.");
    this.name = "DriveUnavailableError";
  }
}

async function connectedAccount(service: ServiceSupabase, orgId: string): Promise<AccountRow> {
  if (readDriveEnv().mode === "off") throw new DriveUnavailableError();
  const { data, error } = await service
    .from("drive_account")
    .select(ACCOUNT_COLUMNS)
    .eq("org_id", orgId)
    .eq("state", "connected")
    .maybeSingle();
  if (error) throw new Error(`drive_account: ${error.message}`);
  if (!data) throw new DriveUnavailableError();
  return data;
}

export type UploadSession = {
  /** Google's session address, for the browser that sends this file. */
  sessionUrl: string;
  /** The same, sealed (`encryptToken`), for the caller's row. */
  sealedSession: string;
  /** The Drive folder the file goes into (for the finished-file check). */
  parentId: string;
  /** The Google account the session lives in. */
  accountId: string;
};

export async function openUploadSession(input: {
  service: ServiceSupabase;
  orgId: string;
  /** The account the caller recorded for this upload: a switch in between refuses it. */
  accountId: string | null;
  task: TaskFolderInput;
  /** The first folder under the task's ("v2", or an uploader's name). */
  top: string;
  /** The folder path inside what the person chose, as the browser reported it (cleaned here). */
  relativePath: string;
  subfolders: SubfolderStore;
  /** Whose folders `top` holds, for the folder claims (an uploader's id; review 2, R8). */
  scope?: string;
  file: { name: string; size: number; mimeType: string; description?: string };
  policy: UploadPolicy;
  origin: string;
  fetchImpl: Fetch;
  now: Date;
}): Promise<UploadSession> {
  const row = await connectedAccount(input.service, input.orgId);
  if (input.accountId && row.google_sub !== input.accountId) throw new DriveUnavailableError();
  const env = readDriveEnv();
  if (env.mode === "off") throw new DriveUnavailableError();
  const store = folderStore(input.service, input.orgId);

  const opened = await withDrive(
    { service: input.service, row, fetchImpl: input.fetchImpl, now: input.now },
    async (connection) => {
      const root = await store.find(
        { kind: "root", name: ROOT_FOLDER, clientId: null, month: null, taskId: null },
        connection.accountId,
      );
      if (!root) throw new DriveUnavailableError();
      const claim = folderClaims(input.service, input.orgId, connection.accountId, () => input.now);
      const make = (folder: { name: string; parentId: string | null }) =>
        createFolder(input.fetchImpl, connection.accessToken, folder);
      // A folder binned or deleted in Drive is made again before a file goes in (review 3, R3).
      const repair = (taskFolder: CachedFolder, sub: SubfolderChain, force = false) =>
        repairIfGone({
          taskFolder,
          taskChain: async () => {
            const chain: CachedFolder[] = [taskFolder];
            let at = taskFolder;
            // At most root → Clients → client → month → task (five), never a loop.
            while (at.parentId && store.byId && chain.length < 8) {
              const up = await store.byId(at.parentId);
              if (!up) break;
              chain.unshift(up);
              at = up;
            }
            return chain;
          },
          sub,
          usable: (id) => folderUsable(input.fetchImpl, connection.accessToken, id),
          make,
          claim,
          replaceTask: (folder, id) => store.replace(folder, id),
          replaceSub: async (relativePath, id) => {
            if (!input.subfolders.replace) {
              throw new Error("This upload cannot remake its folders.");
            }
            return input.subfolders.replace(relativePath, id);
          },
          now: input.now.getTime(),
          force,
        });
      const isGone = (error: unknown) => error instanceof DriveApiError && error.status === 404;
      const ensured = await ensureTaskFolder({
        store,
        claim,
        make,
        isGone,
        // A cached folder above the task's was deleted: made again before the task's (R3).
        remakeParent: async (parent) =>
          (await repair(parent, { keys: [], names: [], ids: [] }, true)).taskFolder,
        rename: (folder) => renameFolder(input.fetchImpl, connection.accessToken, folder),
        accountId: connection.accountId,
        root,
        folder: input.task,
      });
      const chainOf = (parentDriveId: string, cachedOnly = false) =>
        ensureSubfolderChain({
          parentDriveId,
          top: input.top,
          relativePath: input.relativePath,
          store: input.subfolders,
          scope: input.scope,
          claim,
          make: (folder) => make(folder),
          cachedOnly,
        });
      let sub: SubfolderChain;
      let base = ensured;
      try {
        sub = await chainOf(base.driveFolderId);
      } catch (error) {
        // Drive refused a new folder: one above it was deleted. Remake what is cached, then the rest.
        if (!isGone(error)) throw error;
        base = (await repair(base, await chainOf(base.driveFolderId, true), true)).taskFolder;
        sub = await chainOf(base.driveFolderId);
      }
      const open = (folderId: string) =>
        openResumableSession(input.fetchImpl, connection.accessToken, {
          target: {
            folderId,
            name: input.file.name,
            size: input.file.size,
            mimeType: input.file.mimeType,
            ...(input.file.description ? { description: input.file.description } : {}),
          },
          policy: input.policy,
          origin: input.origin,
        });
      // The task folder opens with its link for the task's Admins (owner, 10 Dec 2026). Never
      // blocks an upload: a failure is reported and asked again on the next file. A task folder
      // made again (R3) is shared again.
      const share = async (folder: CachedFolder) => {
        if (folder.sharedAt) return;
        try {
          await shareWithLink(input.fetchImpl, connection.accessToken, folder.driveFolderId);
          await store.markShared?.(folder);
        } catch (error) {
          if (error instanceof DriveAuthError) throw error;
          captureException(error);
        }
      };
      // R3: the file's folder is asked about while its session opens (no wait added). Only when
      // it is gone is that session left unused, the chain made again and a new one opened.
      const target = sub.ids.at(-1) ?? base.driveFolderId;
      const at = input.now.getTime();
      let taskFolder = base;
      let parentId = target;
      let sessionUrl: string;
      // The share runs beside the session open (owner's walk W1): never on the first file's path.
      if (recentlyChecked(target, at)) {
        sessionUrl = (await Promise.all([open(target), share(base)]))[0].sessionUrl;
      } else {
        const [ok, opened] = await Promise.all([
          folderUsable(input.fetchImpl, connection.accessToken, target),
          open(target).then(
            (session) => ({ session }),
            (error: unknown) => ({ error }),
          ),
          share(base),
        ]);
        if (ok) {
          markChecked(target, at);
          if ("error" in opened) throw opened.error;
          sessionUrl = opened.session.sessionUrl;
        } else {
          ({ taskFolder, parentId } = await repair(base, sub, true));
          sessionUrl = (await open(parentId)).sessionUrl;
        }
      }
      // A task folder made again (R3) is shared again.
      if (taskFolder !== base) await share(taskFolder);
      return { sessionUrl, parentId, accountId: connection.accountId };
    },
  );
  if (!opened) throw new DriveUnavailableError();
  return { ...opened, sealedSession: await encryptToken(opened.sessionUrl, env.tokenKey) };
}

/**
 * The task's folder made (and shared with its link) ahead of the first file (owner's walk W1):
 * called when the upload link is made, after the answer, so the uploader's first file finds the
 * chain MaxOff → … → the task already there. Best effort: a failure is the first file's to redo.
 */
export async function prepareTaskFolder(input: {
  service: ServiceSupabase;
  orgId: string;
  task: TaskFolderInput;
  fetchImpl: Fetch;
  now: Date;
}): Promise<void> {
  const row = await connectedAccount(input.service, input.orgId);
  const store = folderStore(input.service, input.orgId);
  await withDrive(
    { service: input.service, row, fetchImpl: input.fetchImpl, now: input.now },
    async (connection) => {
      const root = await store.find(
        { kind: "root", name: ROOT_FOLDER, clientId: null, month: null, taskId: null },
        connection.accountId,
      );
      if (!root) return null;
      const folder = await ensureTaskFolder({
        store,
        claim: folderClaims(input.service, input.orgId, connection.accountId, () => input.now),
        make: (ask) => createFolder(input.fetchImpl, connection.accessToken, ask),
        rename: (ask) => renameFolder(input.fetchImpl, connection.accessToken, ask),
        accountId: connection.accountId,
        root,
        folder: input.task,
      });
      if (!folder.sharedAt) {
        await shareWithLink(input.fetchImpl, connection.accessToken, folder.driveFolderId);
        await store.markShared?.(folder);
      }
      return null;
    },
  );
}

/** A stored session address, opened again to hand back to the browser that resumes it. */
export async function unsealSession(sealed: string): Promise<string> {
  const env = readDriveEnv();
  if (env.mode === "off") throw new DriveUnavailableError();
  return decryptToken(sealed, env.tokenKey);
}

/** What Google holds for a file (`null` = 404), asked by the Worker itself (v4.5 F1). */
export async function driveFileFacts(input: {
  service: ServiceSupabase;
  orgId: string;
  driveFileId: string;
  fetchImpl: Fetch;
  now: Date;
}): Promise<FileFacts | null> {
  const row = await connectedAccount(input.service, input.orgId);
  // Wrapped, so Google's 404 (null facts) is told apart from no usable connection (null).
  const read = await withDrive(
    { service: input.service, row, fetchImpl: input.fetchImpl, now: input.now },
    async (connection) => ({
      facts: await fileFacts(input.fetchImpl, connection.accessToken, input.driveFileId),
    }),
  );
  if (!read) throw new DriveUnavailableError();
  return read.facts;
}

/**
 * "Removed in Drive" (v4.5, Q7): what Drive says of each of these files, on the organisation's
 * connected account. A file whose check failed is left out (it is marked nothing); with no usable
 * connection nothing is checked at all.
 */
export async function driveFilesSeen(input: {
  service: ServiceSupabase;
  orgId: string;
  driveFileIds: readonly string[];
  fetchImpl: Fetch;
  now: Date;
}): Promise<Map<string, FileSeen>> {
  if (input.driveFileIds.length === 0) return new Map();
  const row = await connectedAccount(input.service, input.orgId);
  const seen = await withDrive(
    { service: input.service, row, fetchImpl: input.fetchImpl, now: input.now },
    (connection) => filesSeen(input.fetchImpl, connection.accessToken, input.driveFileIds),
  );
  return seen ?? new Map();
}
