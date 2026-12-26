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
  filesNamed,
  folderUsable,
  moveFile,
  renameFolder,
  setTrashed,
  shareWithLink,
} from "./google";
import { openUnlessDailyLimit } from "./refusals";
import { markChecked, recentlyChecked, repairIfGone } from "./repair";

export { forgetChecks as forgetFolderChecks } from "./repair";
export {
  EARLIER_VERSIONS_FOLDER,
  earlierName,
  type LeftOutAtGoogle,
  leftOutVerdict,
} from "./resumable";
import {
  cancelSession,
  EARLIER_VERSIONS_FOLDER,
  ensureSubfolderChain,
  type LeftOutAtGoogle,
  leftOutVerdict,
  type FileFacts,
  type SubfolderChain,
  fileFacts,
  type FileSeen,
  filesSeen,
  isRecordedFile,
  isStillThatFile,
  isUploadAddress,
  openResumableSession,
  type RecordedFile,
  sessionStatus,
  type SubfolderStore,
  type UploadPolicy,
} from "./resumable";
import {
  ACCOUNT_COLUMNS,
  type AccountRow,
  type DriveConnection,
  folderClaims,
  folderStore,
  withDrive,
} from "./server";
import { decryptToken, encryptToken } from "./token-crypto";

/**
 * The Worker's side of one browser-to-Drive upload (shared: v4.5 upload links, v5.0 hand-ins;
 * ADR-0010 amendment 2026-11-19, accepted 25 Nov 2026; adapted from v5.0's aeff0d5). The caller has
 * already passed its own permission, scope and state checks in the database; this makes the task's
 * folder and the caller's subfolders (`‹task›/‹top›/‹relative path›`: an uploader's name, or a
 * hand-in's `v2`), opens the session under the caller's policy, and seals its address for storage.
 * The browser is given the address only, never a token.
 */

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

/**
 * The task's folder on the connected account, made if it isn't there yet, with what a caller needs to keep it
 * usable: `repair` makes a folder that was binned or deleted in Drive again, `share` opens it with its link.
 */
async function taskFolderIn(
  input: {
    service: ServiceSupabase;
    orgId: string;
    task: TaskFolderInput;
    subfolders?: SubfolderStore;
    fetchImpl: Fetch;
    now: Date;
  },
  connection: DriveConnection,
) {
  const store = folderStore(input.service, input.orgId);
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
        if (!input.subfolders?.replace) {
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
  return { claim, make, repair, isGone, ensured, share };
}

export async function openUploadSession(input: {
  service: ServiceSupabase;
  orgId: string;
  /** The account the caller recorded for this upload: a switch in between refuses it. */
  accountId: string | null;
  task: TaskFolderInput;
  /** The first folder under the task's (an uploader's name); null for none (v5.0 hand-ins). */
  top: string | null;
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

  const opened = await withDrive(
    { service: input.service, row, fetchImpl: input.fetchImpl, now: input.now },
    async (connection) => {
      const { claim, make, repair, isGone, ensured, share } = await taskFolderIn(input, connection);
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
        openUnlessDailyLimit(() =>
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
          }),
        );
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

/**
 * The task's folder, there and usable, for a copy that goes into it (v5.5): made, made again when somebody
 * removed it in Drive, and shared with its link, as before an upload.
 */
export async function readyTaskFolder(input: {
  service: ServiceSupabase;
  orgId: string;
  task: TaskFolderInput;
  fetchImpl: Fetch;
  now: Date;
}): Promise<{ folderId: string; accountId: string }> {
  const row = await connectedAccount(input.service, input.orgId);
  const ready = await withDrive(
    { service: input.service, row, fetchImpl: input.fetchImpl, now: input.now },
    async (connection) => {
      const { repair, ensured, share } = await taskFolderIn(input, connection);
      const { taskFolder } = await repair(ensured, { keys: [], names: [], ids: [] }, true);
      await share(taskFolder);
      return { folderId: taskFolder.driveFolderId, accountId: connection.accountId };
    },
  );
  if (!ready) throw new DriveUnavailableError();
  return ready;
}

/**
 * A stored session address, opened again to hand back to the browser that resumes it. The Drive tokens are
 * sealed with the same key, so what comes out is handed on only when it is one of Google's upload addresses.
 */
export async function unsealSession(sealed: string): Promise<string> {
  const env = readDriveEnv();
  if (env.mode === "off") throw new DriveUnavailableError();
  const address = await decryptToken(sealed, env.tokenKey);
  if (!isUploadAddress(address)) throw new Error("What was stored is not an upload address");
  return address;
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
 * The file a finished upload made (v5.5; the upload link's rule since v4.5): its own session names it.
 * When the session can't (Google forgets one after about a week), the id the browser heard is taken if
 * Google shows it as this row's own file: its name in Drive, its size, its folder. Null: Google has no
 * such file.
 */
export async function driveFinishedFile(input: {
  service: ServiceSupabase;
  orgId: string;
  /** The session as the row keeps it; null when it has none any more. */
  sealedSession: string | null;
  recorded: RecordedFile;
  browserDriveFileId: string;
  fetchImpl: Fetch;
  now: Date;
}): Promise<FileFacts | null> {
  const { sealedSession, recorded } = input;
  const facts = (driveFileId: string) => driveFileFacts({ ...input, driveFileId });
  // Asked together: the two agree on any ordinary call, so this adds no wait.
  const [status, heard] = await Promise.all([
    sealedSession
      ? unsealSession(sealedSession).then((sessionUrl) =>
          sessionStatus(input.fetchImpl, { sessionUrl, size: recorded.sizeBytes }),
        )
      : null,
    facts(input.browserDriveFileId),
  ]);
  if (status?.state !== "complete") return isRecordedFile(heard, recorded) ? heard : null;
  return heard?.id === status.file.id ? heard : facts(status.file.id);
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

/**
 * What Drive holds under the id is not the file the row records: it was left alone. `gone`: the
 * account that held it has nothing there any more (deleted, or its 30 days in the trash are over).
 * `otherAccount`: another Google account is connected now, so nothing is known about the file.
 */
export class NotTheRecordedFileError extends Error {
  constructor(
    readonly gone: boolean,
    readonly otherAccount = false,
  ) {
    super(
      gone ? "The file is no longer in Drive." : "The file in Drive is not the one recorded here.",
    );
    this.name = "NotTheRecordedFileError";
  }
}

/**
 * v5.0 Leave out and Put back (owner 18 Dec 2026): a file MaxOff made goes to Drive's trash, or out
 * of it, on the organisation's connected account. Google is asked first: into the trash goes only the
 * file exactly as the row records it (`isRecordedFile`), out of it also one renamed or moved by hand
 * (`isStillThatFile`); anything else throws `NotTheRecordedFileError`. Throws when there is no usable
 * connection or Drive refuses, so the caller keeps the step for a retry.
 */
export async function driveSetTrashed(input: {
  service: ServiceSupabase;
  orgId: string;
  driveFileId: string;
  recorded: RecordedFile;
  /** The Google account the file was made on: only that one's "not found" means gone. */
  accountId: string;
  trashed: boolean;
  fetchImpl: Fetch;
  now: Date;
}): Promise<void> {
  const row = await connectedAccount(input.service, input.orgId);
  const done = await withDrive(
    { service: input.service, row, fetchImpl: input.fetchImpl, now: input.now },
    async (connection) => {
      const facts = await fileFacts(input.fetchImpl, connection.accessToken, input.driveFileId);
      const isIt = input.trashed ? isRecordedFile : isStillThatFile;
      if (!isIt(facts, input.recorded)) {
        const otherAccount = connection.accountId !== input.accountId;
        throw new NotTheRecordedFileError(facts === null && !otherAccount, otherAccount);
      }
      await setTrashed(input.fetchImpl, connection.accessToken, {
        fileId: input.driveFileId,
        trashed: input.trashed,
      });
      return true;
    },
  );
  if (!done) throw new DriveUnavailableError();
}

/**
 * v5.0 Leave out of a file still marked as uploading (owner's re-walk, 19 Dec 2026): the upload may
 * have finished at Google already, so it is asked first. A finished session gives the file's own
 * id. One still open is cancelled and its folder checked after, in case its last chunk landed
 * meanwhile; one Google no longer knows is looked for in its folder. In the folder, only **exactly
 * one** file of MaxOff's with the exact Drive name **and** the expected size counts as it; none means
 * nothing was kept; anything else is "check Drive" (nothing is trashed on a guess). `mark` is how the
 * uploads of this kind begin their description. Throws when Google cannot be asked, so the caller
 * keeps the step for Try again.
 */
export async function driveSettleLeftOut(input: {
  service: ServiceSupabase;
  orgId: string;
  sealedSession: string;
  size: number;
  parentId: string | null;
  name: string;
  elsewhere: IdsElsewhere;
  mark: string;
  fetchImpl: Fetch;
  now: Date;
}): Promise<LeftOutAtGoogle> {
  const sessionUrl = await unsealSession(input.sealedSession);
  const status = await sessionStatus(input.fetchImpl, { sessionUrl, size: input.size });
  if (status.state === "complete") return { finished: status.file.id };
  if (status.state === "incomplete") await cancelSession(input.fetchImpl, { sessionUrl });
  return driveLeftOutInFolder(input);
}

/** Which of these Drive ids MaxOff has recorded for something else (v5.5, `drive_ids_elsewhere`). */
export type IdsElsewhere = (ids: string[]) => Promise<readonly string[]>;

/**
 * The folder's own answer for a left-out file: **exactly one** file there that MaxOff made (`mark`),
 * with the row's Drive name and size, counts as it (`leftOutVerdict`). A file recorded for something
 * else (another person's upload of the same clip) is never it. Throws when Google cannot be asked.
 */
export async function driveLeftOutInFolder(input: {
  service: ServiceSupabase;
  orgId: string;
  size: number;
  parentId: string | null;
  name: string;
  elsewhere: IdsElsewhere;
  mark: string;
  fetchImpl: Fetch;
  now: Date;
}): Promise<LeftOutAtGoogle> {
  if (!input.parentId || !input.name) return { nothingKept: true };
  const parentId = input.parentId;
  const row = await connectedAccount(input.service, input.orgId);
  const found = await withDrive(
    { service: input.service, row, fetchImpl: input.fetchImpl, now: input.now },
    async (connection) => ({
      files: await filesNamed(input.fetchImpl, connection.accessToken, {
        parentId,
        name: input.name,
        mark: input.mark,
      }),
    }),
  );
  if (!found) throw new DriveUnavailableError();
  const others = found.files.length ? await input.elsewhere(found.files.map((f) => f.id)) : [];
  return leftOutVerdict(
    found.files.filter((file) => !others.includes(file.id)),
    input.size,
  );
}

/**
 * v5.0 Leave out while uploading (owner 18 Dec 2026): the file's resumable session is cancelled, so
 * Google keeps nothing. The address is its own credential; no account call is needed.
 */
export async function driveCancelSession(input: {
  sealedSession: string;
  fetchImpl: Fetch;
}): Promise<void> {
  const sessionUrl = await unsealSession(input.sealedSession);
  await cancelSession(input.fetchImpl, { sessionUrl });
}

/**
 * v5.0 "Earlier versions" (owner 18 Dec 2026): moves files ticked for redo out of their folder into
 * the task folder's "Earlier versions" (made once, one maker across runs through the folder claims;
 * cached by the caller). Nothing is copied. Each file's outcome is reported through `moved`; a
 * failure never stops the others.
 */
export async function driveMoveToEarlier(input: {
  service: ServiceSupabase;
  orgId: string;
  taskFolderId: string;
  earlier: {
    find: () => Promise<string | null>;
    put: (id: string, replace: boolean) => Promise<string>;
  };
  files: readonly { key: string; driveFileId: string; fromFolderId: string; name: string }[];
  moved: (key: string, outcome: { ok: true } | { ok: false; error: string }) => Promise<void>;
  fetchImpl: Fetch;
  now: Date;
}): Promise<void> {
  if (input.files.length === 0) return;
  const row = await connectedAccount(input.service, input.orgId);
  const done = await withDrive(
    { service: input.service, row, fetchImpl: input.fetchImpl, now: input.now },
    async (connection) => {
      const claim = folderClaims(input.service, input.orgId, connection.accountId, () => input.now);
      const make = async () => {
        const made = await claim(`earlier:${input.taskFolderId}`, () =>
          createFolder(input.fetchImpl, connection.accessToken, {
            name: EARLIER_VERSIONS_FOLDER,
            parentId: input.taskFolderId,
          }),
        );
        return made.id;
      };
      let folderId = await input.earlier.find();
      if (folderId && !(await folderUsable(input.fetchImpl, connection.accessToken, folderId))) {
        // Binned or deleted in Drive: made again, and the cache points at the new one.
        folderId = await input.earlier.put(await make(), true);
      }
      if (!folderId) folderId = await input.earlier.put(await make(), false);
      for (const file of input.files) {
        try {
          await moveFile(input.fetchImpl, connection.accessToken, {
            fileId: file.driveFileId,
            toFolderId: folderId,
            fromFolderId: file.fromFolderId,
            name: file.name,
          });
          await input.moved(file.key, { ok: true });
        } catch (error) {
          if (error instanceof DriveAuthError) throw error;
          await input.moved(file.key, {
            ok: false,
            error: error instanceof Error ? error.message.slice(0, 200) : "Drive refused the move.",
          });
        }
      }
      return true;
    },
  );
  if (!done) throw new DriveUnavailableError();
}
