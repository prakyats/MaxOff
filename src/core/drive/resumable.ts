/**
 * Google resumable upload sessions into a Drive folder (shared: v4.5 upload links, v5.0 hand-ins;
 * ADR-0010 amendment 2026-11-19). The Worker opens a session on the connected account (`drive.file`)
 * for one file into one folder, under the caller's policy, and hands **only the session address**
 * to the browser. The browser then sends the bytes straight to Google (`core/upload`), so they
 * never pass through MaxOff and the browser never holds a Drive credential. The session address is
 * itself a credential for that one file: keep it out of logs and history, store it sealed.
 *
 * What lives here is Google's protocol only. Who may upload where, and what a file must be, is the
 * caller's: a module passes an `UploadPolicy` and the folder id it has already authorised.
 */
import { canBeSaved } from "@/core/lib/savable-text";

import { googleOrigins } from "./endpoints";
import { folderName } from "./folders";
import { DriveApiError, DriveAuthError, type ErrorBody, type Fetch, FOLDER_MIME } from "./google";

const uploadUrl = () => `${googleOrigins().api}/upload/drive/v3/files`;

/** Is this one of Google's upload addresses (and not a token, or another site)? */
export function isUploadAddress(value: string): boolean {
  return value.startsWith(uploadUrl());
}

/** What Google answers about the finished file: enough to verify it and to link to it. */
/**
 * What Google's final answer to the browser carries: the file's id and checksum, nothing about
 * where it sits (plan A7, review pass 2: no folder id reaches the uploader). The server reads the
 * parents itself (`fileFacts`).
 */
const FILE_FIELDS = "id,size,md5Checksum";

/** The caller's rules for one session. Checked here, before Google is asked. */
export type UploadPolicy = {
  /** Largest file accepted, in bytes; none = Google's own limit. */
  maxBytes?: number;
  /** MIME types accepted (exact, or a `type/*` family); none = any. */
  allowedTypes?: readonly string[];
};

export type ResumableTarget = {
  /** The Drive folder the file goes into (already authorised by the caller). */
  folderId: string;
  /** The file's name in Drive, as the caller decided it (cleaned by the caller). */
  name: string;
  /** The file's size in bytes, as the browser reported it. */
  size: number;
  /** MIME type as the browser reported it; "" becomes application/octet-stream. */
  mimeType: string;
  /** Shown in Drive's details pane, e.g. "Sent by Sam through MaxOff for Brand reel". */
  description?: string;
};

export type PolicyRefusal = "too_big" | "type_not_allowed" | "empty" | "bad_name";

export class UploadPolicyError extends Error {
  constructor(readonly reason: PolicyRefusal) {
    super(`Upload refused: ${reason}`);
    this.name = "UploadPolicyError";
  }
}

/** The finished file, as Google reports it. */
export type DriveFileInfo = {
  id: string;
  name: string;
  size: number;
  md5Checksum: string | null;
  mimeType: string;
};

/** Where a session stands: bytes Google holds so far, or the finished file. */
export type SessionStatus =
  | { state: "incomplete"; received: number }
  | { state: "complete"; file: DriveFileInfo }
  | { state: "gone" };

function typeAllowed(mime: string, allowed: readonly string[] | undefined): boolean {
  if (!allowed || allowed.length === 0) return true;
  return allowed.some((rule) =>
    rule.endsWith("/*") ? mime.startsWith(rule.slice(0, -1)) : mime === rule,
  );
}

/** The policy check alone, for a caller that wants to refuse before anything else. */
export function checkPolicy(target: ResumableTarget, policy: UploadPolicy): PolicyRefusal | null {
  const { name } = target;
  if (!name || name.length > 255 || /[\u0000-\u001f]/.test(name) || !canBeSaved(name)) {
    return "bad_name";
  }
  if (!Number.isSafeInteger(target.size) || target.size <= 0) return "empty";
  if (policy.maxBytes !== undefined && target.size > policy.maxBytes) return "too_big";
  if (!typeAllowed(target.mimeType || "application/octet-stream", policy.allowedTypes)) {
    return "type_not_allowed";
  }
  return null;
}

/**
 * Opens a session for one file. `origin` is the page's origin (the app's own): Google ties the
 * session's CORS answers to it, so the browser on that origin may PUT the bytes. Returns the
 * session address, to hand to that browser only.
 */
export async function openResumableSession(
  fetchImpl: Fetch,
  accessToken: string,
  input: { target: ResumableTarget; policy: UploadPolicy; origin: string },
): Promise<{ sessionUrl: string }> {
  const refusal = checkPolicy(input.target, input.policy);
  if (refusal) throw new UploadPolicyError(refusal);
  const mime = input.target.mimeType || "application/octet-stream";
  const response = await fetchImpl(
    `${uploadUrl()}?uploadType=resumable&supportsAllDrives=false&fields=${FILE_FIELDS}`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json; charset=UTF-8",
        "x-upload-content-type": mime,
        "x-upload-content-length": String(input.target.size),
        origin: input.origin,
      },
      body: JSON.stringify({
        name: input.target.name,
        parents: [input.target.folderId],
        ...(input.target.description ? { description: input.target.description } : {}),
      }),
    },
  );
  if (response.status === 401) throw new DriveAuthError("Google refused the access token");
  if (!response.ok) {
    const answer = (await response.json().catch(() => ({}))) as ErrorBody;
    throw new DriveApiError(
      answer.error?.message ?? `Opening an upload failed (${response.status})`,
      response.status,
      answer.error?.errors?.[0]?.reason ?? null,
    );
  }
  const sessionUrl = response.headers.get("location");
  if (!sessionUrl || !isUploadAddress(sessionUrl)) {
    throw new DriveApiError("Google gave no upload address", response.status);
  }
  return { sessionUrl };
}

function toFileInfo(answer: Record<string, unknown>): DriveFileInfo {
  return {
    id: String(answer.id ?? ""),
    name: String(answer.name ?? ""),
    size: Number(answer.size ?? 0),
    md5Checksum: typeof answer.md5Checksum === "string" ? answer.md5Checksum : null,
    mimeType: String(answer.mimeType ?? ""),
  };
}

/**
 * Asks Google where a session stands (an empty PUT with `Content-Range: bytes * /<size>`), from
 * the server: to verify a file the browser says is done, or to tell a stalled one from a finished
 * one. A session Google no longer knows (404, 410) or that was cancelled (499) is `gone`: the caller
 * opens a new one.
 */
export async function sessionStatus(
  fetchImpl: Fetch,
  input: { sessionUrl: string; size: number },
): Promise<SessionStatus> {
  const response = await fetchImpl(input.sessionUrl, {
    method: "PUT",
    headers: { "content-range": `bytes */${input.size}` },
  });
  if (response.status === 308) {
    const range = response.headers.get("range");
    const match = range ? /bytes=0-(\d+)/.exec(range) : null;
    return { state: "incomplete", received: match ? Number(match[1]) + 1 : 0 };
  }
  if (response.status === 200 || response.status === 201) {
    return {
      state: "complete",
      file: toFileInfo((await response.json()) as Record<string, unknown>),
    };
  }
  if ([404, 410, 499].includes(response.status)) return { state: "gone" };
  throw new DriveApiError(`Upload status failed (${response.status})`, response.status);
}

/**
 * Cancels a resumable session (a `DELETE` on its address; v5.0 Leave out while uploading, owner
 * 18 Dec 2026): Google keeps nothing of it. Google answers 499 for a cancelled session; a session it
 * no longer knows (404, 410) is as good as cancelled. Any other answer throws, so the caller keeps
 * the step for a retry.
 */
export async function cancelSession(
  fetchImpl: Fetch,
  input: { sessionUrl: string },
): Promise<void> {
  const response = await fetchImpl(input.sessionUrl, { method: "DELETE" });
  if ([200, 204, 404, 410, 499].includes(response.status)) return;
  throw new DriveApiError(`Cancelling the upload failed (${response.status})`, response.status);
}

/** What Drive says of a file MaxOff made (v4.5 "Removed in Drive", Q7): there, gone, or in the bin. */
export type FileSeen = "present" | "not_found" | "trashed";

/**
 * Drive's own metadata for a file MaxOff made (`files.get`, fields `id,trashed`; `drive.file`
 * sees it): never the bytes. A 404 is `not_found`; any other refusal throws, so a passing outage
 * is never read as "removed" (DATA-MODEL §8a).
 */
export async function fileSeen(
  fetchImpl: Fetch,
  accessToken: string,
  fileId: string,
): Promise<FileSeen> {
  const response = await fetchImpl(
    `${googleOrigins().api}/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,trashed`,
    { headers: { authorization: `Bearer ${accessToken}` } },
  );
  if (response.status === 404) return "not_found";
  if (response.status === 401) throw new DriveAuthError("Google refused the access token");
  if (!response.ok)
    throw new DriveApiError(`File check failed (${response.status})`, response.status);
  const answer = (await response.json()) as { trashed?: boolean };
  return answer.trashed ? "trashed" : "present";
}

/** Drive's own metadata for a file MaxOff made: whether it is still there and not in the bin. */
export async function fileStillThere(
  fetchImpl: Fetch,
  accessToken: string,
  fileId: string,
): Promise<"there" | "removed"> {
  return (await fileSeen(fetchImpl, accessToken, fileId)) === "present" ? "there" : "removed";
}

/**
 * `fileSeen` for several files on one connection. A file whose check fails for any reason but
 * the token (a 403, 429, 5xx, a timeout) is left out: it is marked nothing and checked again
 * later. A refused token throws, so `withDrive` can renew it and run the batch again.
 */
export async function filesSeen(
  fetchImpl: Fetch,
  accessToken: string,
  fileIds: readonly string[],
): Promise<Map<string, FileSeen>> {
  const seen = new Map<string, FileSeen>();
  // At most SEEN_AT_ONCE reads at a time (review 1, M3: one by one, a long list ran past the
  // request's time). A file Google could not answer for stays unknown; a refused grant stops all.
  let next = 0;
  let authError: unknown = null;
  const worker = async () => {
    while (authError === null && next < fileIds.length) {
      const fileId = fileIds[next++] as string;
      try {
        seen.set(fileId, await fileSeen(fetchImpl, accessToken, fileId));
      } catch (error) {
        if (error instanceof DriveAuthError) authError = error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(SEEN_AT_ONCE, fileIds.length) }, worker));
  if (authError !== null) throw authError;
  return seen;
}

/** Google file reads at once for one check. */
const SEEN_AT_ONCE = 8;

/** Google's own record of a file a MaxOff session made (`drive.file` sees it). */
export type FileFacts = {
  id: string;
  name: string;
  folder: boolean;
  sizeBytes: number;
  /** Absent for Google's own document types; a binary upload always has one. Lower case. */
  md5: string | null;
  parents: string[];
  trashed: boolean;
};

/**
 * What Google holds for a file, or null when Google answers 404 (gone, or never made). Any other
 * refusal throws, so a passing outage is never read as "removed". (From v5.0's 4411041.)
 */
export async function fileFacts(
  fetchImpl: Fetch,
  accessToken: string,
  fileId: string,
): Promise<FileFacts | null> {
  const response = await fetchImpl(
    `${googleOrigins().api}/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size,md5Checksum,parents,trashed`,
    { headers: { authorization: `Bearer ${accessToken}` } },
  );
  if (response.status === 404) return null;
  if (response.status === 401) throw new DriveAuthError("Google refused the access token");
  const answer = (await response.json().catch(() => ({}))) as {
    id?: string;
    name?: string;
    mimeType?: string;
    size?: string;
    md5Checksum?: string;
    parents?: string[];
    trashed?: boolean;
    error?: { message?: string };
  };
  if (!response.ok || !answer.id) {
    throw new DriveApiError(
      answer.error?.message ?? `Drive call failed (${response.status})`,
      response.status,
    );
  }
  return {
    id: answer.id,
    name: answer.name ?? "",
    folder: answer.mimeType === FOLDER_MIME,
    sizeBytes: Number(answer.size ?? 0),
    md5: answer.md5Checksum ? answer.md5Checksum.toLowerCase() : null,
    parents: answer.parents ?? [],
    trashed: answer.trashed === true,
  };
}

/**
 * The check before a finished file is recorded (v4.5 plan F1/F2): Google's answer against what
 * the session was opened for and, when the browser computed one, its MD5.
 */
export function finishedFileProblem(
  facts: FileFacts | null,
  expected: { sizeBytes: number; parentId: string; md5?: string | null },
): "missing" | "size_mismatch" | "wrong_folder" | "checksum_mismatch" | null {
  if (!facts || facts.trashed || facts.folder) return "missing";
  if (facts.sizeBytes !== expected.sizeBytes) return "size_mismatch";
  if (!facts.parents.includes(expected.parentId)) return "wrong_folder";
  if (expected.md5 && facts.md5 && facts.md5 !== expected.md5.toLowerCase()) {
    return "checksum_mismatch";
  }
  return null;
}

/** What a row records of its file in Drive: the name it was given, its size and its folder. */
export type RecordedFile = { name: string | null; sizeBytes: number; parentId: string | null };

/**
 * Is this the file the row records? A file (never a folder) with its name and its size, in its folder.
 * Asked before a hand-in file is put in Drive's trash (v5.0 Leave out).
 */
export function isRecordedFile(facts: FileFacts | null, row: RecordedFile): facts is FileFacts {
  return (
    facts !== null &&
    !facts.folder &&
    row.name !== null &&
    // One spelling for an accented letter, however the device or Google writes it.
    facts.name.normalize() === row.name.normalize() &&
    facts.sizeBytes === row.sizeBytes &&
    row.parentId !== null &&
    facts.parents.includes(row.parentId)
  );
}

/**
 * Is this still that file, whatever it is called now and wherever it was moved? Asked before a hand-in
 * file is brought back (v5.0 Put back). Its id is Google's own and never another file's, so with the
 * size the row records it is the same file: somebody who restored it in Drive by hand may have renamed
 * or moved it, and Put back refused it every time (22 Dec 2026). Bringing a file back takes nothing
 * away; putting one in the trash asks more (`isRecordedFile`).
 */
export function isStillThatFile(facts: FileFacts | null, row: RecordedFile): facts is FileFacts {
  return facts !== null && !facts.folder && facts.sizeBytes === row.sizeBytes;
}

/** A store of folders under one parent, keyed by a path ('' = the top folder itself). */
export type SubfolderStore = {
  find(relativePath: string): Promise<string | null>;
  /** Insert or return: the folder that won a race is the one kept. */
  put(relativePath: string, driveFolderId: string): Promise<string>;
  /** Points a cached path at a new Drive folder (the cached one was gone; review 3, R3). */
  replace?(relativePath: string, driveFolderId: string): Promise<string>;
};

/** An uploader's folders for one path, top first: each one's cache key, name and Drive id. */
export type SubfolderChain = { keys: string[]; names: string[]; ids: string[] };

/** The deepest folder path accepted, and the longest folder name: the same limits as the
 * database's `app.upload_clean_path` (DATA-MODEL §8a, plan C11), so the folder cache and Drive
 * always agree on a path. */
export const RELATIVE_PATH_MAX_DEPTH = 12;
export const RELATIVE_PATH_PART_MAX = 120;

/**
 * The folder path a browser reported ("Day 1/CAM A"), cleaned the way the database cleans it:
 * split on "/" only (a "\\" inside a name is removed, as `app.upload_clean_path` does), each part
 * made a safe folder name (`folderName`), empty, "." and ".." parts dropped, at most 12 levels.
 * The database refuses ".", "..", a part over 120 characters and a 13th level before a session
 * is opened, so for an accepted path the two give the same answer. Never trusted as given.
 */
export function cleanRelativePath(relativePath: string): string {
  return relativePath
    .split("/")
    .map((part) => part.replaceAll("\\", "").trim())
    .filter((part) => part !== "" && part !== "." && part !== "..")
    .slice(0, RELATIVE_PATH_MAX_DEPTH)
    .map(folderName)
    .join("/");
}

/**
 * Makes `‹parent›/‹top›/‹a›/‹b›…` for a cleaned relative path, each folder once: the cache
 * first, then Google, recording each before making the next, so a stopped run resumes where it
 * stopped. Returns the Drive id of the deepest folder. (From v5.0's 4411041.)
 */
export async function ensureSubfolders(
  input: Parameters<typeof ensureSubfolderChain>[0],
): Promise<string> {
  const chain = await ensureSubfolderChain(input);
  return chain.ids.at(-1) ?? input.parentDriveId;
}

/** `ensureSubfolders`, answering every folder of the path (the repair walks them; R3). */
export async function ensureSubfolderChain(input: {
  parentDriveId: string;
  /**
   * The first folder under the parent ("v2", an uploader's name). Null: none, the path's folders
   * sit straight under the parent and a file with no path goes into the parent itself (v5.0 hand-in,
   * owner 18 Dec 2026).
   */
  top: string | null;
  relativePath: string;
  store: SubfolderStore;
  make: (folder: { name: string; parentId: string }) => Promise<{ id: string }>;
  /**
   * One maker per folder across runs (walk, 10 Dec 2026), keyed by `scope` and the path: parallel
   * starts make each folder once.
   */
  claim?: (key: string, make: () => Promise<{ id: string }>) => Promise<{ id: string }>;
  /**
   * Whose folders these are, for the claim's key (review 2, R8: an uploader's id, so two people
   * whose typed names make the same folder name never share folders, and no name is stored).
   * Without it, the parent's Drive id and the top folder's name.
   */
  scope?: string | undefined;
  /** Only the folders already cached, top first, stopping at the first that is not (R3). */
  cachedOnly?: boolean;
}): Promise<SubfolderChain> {
  const clean = cleanRelativePath(input.relativePath);
  const parts = clean === "" ? [] : clean.split("/");
  const pathKeys = parts.map((_, i) => parts.slice(0, i + 1).join("/"));
  const keys = input.top === null ? pathKeys : ["", ...pathKeys];
  const names = input.top === null ? parts : [folderName(input.top), ...parts];
  let parent = input.parentDriveId;
  const ids: string[] = [];
  for (const [i, key] of keys.entries()) {
    const cached = await input.store.find(key);
    if (cached) {
      parent = cached;
      ids.push(parent);
      continue;
    }
    if (input.cachedOnly) {
      return { keys: keys.slice(0, ids.length), names: names.slice(0, ids.length), ids };
    }
    const ask = { name: names[i] ?? "", parentId: parent };
    const made = input.claim
      ? await input.claim(
          `sub:${input.scope ?? `${input.parentDriveId}:${names[0] ?? ""}`}/${key}`,
          () => input.make(ask),
        )
      : await input.make(ask);
    parent = await input.store.put(key, made.id);
    ids.push(parent);
  }
  return { keys, names, ids };
}

/** The name the move gives a file in "Earlier versions" (" (2)" when the folder already holds it). */
export function earlierName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  const ext = /(\.[^./ ]{1,12})$/.exec(name)?.[1] ?? "";
  const stem = name.slice(0, name.length - ext.length);
  for (let n = 2; ; n += 1) {
    const candidate = `${stem} (${n})${ext}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** The task folder's "Earlier versions" subfolder (v5.0, owner 18 Dec 2026). */
export const EARLIER_VERSIONS_FOLDER = "Earlier versions";

/** What a Leave out found at Google for a file still marked as uploading. */
export type LeftOutAtGoogle =
  /** It had finished: its Drive id (the caller trashes it). */
  | { finished: string }
  /** Nothing of it is in Drive (the session cancelled, or none with its name in its folder). */
  | { nothingKept: true }
  /** Not certain: a file with its name but another size, or several with its name. Nothing is
   * trashed; the person is told to check Drive (advisor's guard, 19 Dec 2026). */
  | { checkDrive: true };

/** The folder's answer for a left-out file: exactly one with its name and size, none, or unsure. */
export function leftOutVerdict(
  files: readonly { id: string; size: number | null }[],
  size: number,
): LeftOutAtGoogle {
  if (files.length === 0) return { nothingKept: true };
  if (files.length === 1 && files[0]!.size === size) return { finished: files[0]!.id };
  return { checkDrive: true };
}
