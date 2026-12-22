/**
 * Google's side of copying a pasted link into the studio Drive (v5.5, ADR-0010 amendment): what an
 * item is, what a folder holds, a file copied on Google's servers (`files.copy`, no byte passes
 * through MaxOff), and what each refusal means. Google's protocol only: which file, where to and
 * when is the caller's (`modules/drive-links`).
 *
 * **A retry never makes a second copy.** Google lets the new file's id be chosen beforehand
 * (`files.generateIds`): MaxOff records it, then copies under it, so asking again answers 409 and the
 * copy already there is used. Google's own documents take no chosen id, so every copy also carries a
 * marker (`appProperties`, readable by MaxOff's app only) that is looked for before a retry.
 *
 * Checked against Google's documentation on 22 Dec 2026 (files.copy, generateIds, resource keys,
 * shared drives, limits, errors).
 */
import {
  driveCall,
  DriveApiError,
  DriveAuthError,
  type Fetch,
  FOLDER_MIME,
  type FoundFile,
} from "./google";

export const SHORTCUT_MIME = "application/vnd.google-apps.shortcut";
const GOOGLE_MIME = "application/vnd.google-apps.";
/** A third party's shortcut: "can never be copied" (Google). */
const APP_SHORTCUT_MIME = "application/vnd.google-apps.drive-sdk";

/** The `appProperties` key a copy carries; its value is the MaxOff row it was made for. */
export const COPY_MARKER = "maxoff_copy";
/** Google's most ids per call, and most items per page. */
export const IDS_PER_CALL = 1000;
const PAGE_SIZE = 1000;
/** The largest file Google copies ("The maximum file size that users can copy is 750 GB"). */
export const COPY_MAX_BYTES = 750_000_000_000;

/**
 * `doc`: a Google document (Docs, Sheets, Slides…): it has no checksum, so it is checked by being
 * there. `shortcut`: a pointer to something else; it is never followed inside a folder.
 */
export type ItemKind = "folder" | "file" | "doc" | "shortcut";

/** Somebody else's file or folder, as Google describes it to the studio's account. */
export type SourceItem = {
  id: string;
  name: string;
  mimeType: string;
  kind: ItemKind;
  /** Null for what has no size (a folder, a shortcut). */
  sizeBytes: number | null;
  /** Lower-case hex; null for a Google document. */
  md5: string | null;
  /** The key a link-shared item may need in each request; null for most. */
  resourceKey: string | null;
  /** False: its owner turned copying off (or it is a kind Google never copies). */
  canCopy: boolean;
  /** The studio's own account owns it. */
  ownedByMe: boolean;
  trashed: boolean;
  /** When it arrived in its owner's Drive. */
  createdAt: string | null;
  modifiedAt: string | null;
  shortcut: { targetId: string; targetResourceKey: string | null } | null;
};

/** A file or folder and the key it needs, for the request header. */
export type KeyedId = { id: string; resourceKey: string | null };

const ITEM_FIELDS =
  "id,name,mimeType,size,md5Checksum,resourceKey,ownedByMe,trashed,createdTime,modifiedTime," +
  "capabilities(canCopy),shortcutDetails(targetId,targetResourceKey)";
const COPY_FIELDS = "id,name,size,md5Checksum,parents,trashed";

type RawItem = {
  id?: string;
  name?: string;
  mimeType?: string;
  size?: string;
  md5Checksum?: string;
  resourceKey?: string;
  ownedByMe?: boolean;
  trashed?: boolean;
  createdTime?: string;
  modifiedTime?: string;
  capabilities?: { canCopy?: boolean };
  shortcutDetails?: { targetId?: string; targetResourceKey?: string };
};

function kindOf(mimeType: string): ItemKind {
  if (mimeType === FOLDER_MIME) return "folder";
  if (mimeType === SHORTCUT_MIME || mimeType.startsWith(APP_SHORTCUT_MIME)) return "shortcut";
  return mimeType.startsWith(GOOGLE_MIME) ? "doc" : "file";
}

function toItem(raw: RawItem): SourceItem {
  const mimeType = raw.mimeType ?? "";
  const kind = kindOf(mimeType);
  const target = raw.shortcutDetails?.targetId;
  return {
    id: raw.id ?? "",
    name: raw.name ?? "",
    mimeType,
    kind,
    sizeBytes: raw.size === undefined ? null : Number(raw.size),
    md5: raw.md5Checksum ? raw.md5Checksum.toLowerCase() : null,
    resourceKey: raw.resourceKey ?? null,
    // A folder is never "copied" (its files are); only a plain "no" on a file counts.
    canCopy: kind === "folder" || raw.capabilities?.canCopy !== false,
    ownedByMe: raw.ownedByMe === true,
    trashed: raw.trashed === true,
    createdAt: raw.createdTime ?? null,
    modifiedAt: raw.modifiedTime ?? null,
    shortcut: target
      ? { targetId: target, targetResourceKey: raw.shortcutDetails?.targetResourceKey ?? null }
      : null,
  };
}

/** `X-Goog-Drive-Resource-Keys: <id>/<key>,<id>/<key>`, for the items of a request that have one. */
export function resourceKeyHeader(items: readonly KeyedId[]): Record<string, string> {
  const pairs = items
    .filter((item) => item.resourceKey && /^[\w-]+$/.test(item.resourceKey))
    .map((item) => `${item.id}/${item.resourceKey}`);
  return pairs.length > 0 ? { "X-Goog-Drive-Resource-Keys": [...new Set(pairs)].join(",") } : {};
}

type CallOptions = { signal?: AbortSignal | undefined };

function init(keys: readonly KeyedId[], options: CallOptions, more: RequestInit = {}): RequestInit {
  return {
    ...more,
    headers: { ...resourceKeyHeader(keys), ...((more.headers as Record<string, string>) ?? {}) },
    ...(options.signal ? { signal: options.signal } : {}),
  };
}

const quote = (value: string) => value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

/** What the pasted item is, or null when Google shows the studio's account nothing (404). */
export async function sourceItem(
  fetchImpl: Fetch,
  accessToken: string,
  item: KeyedId,
  options: CallOptions = {},
): Promise<SourceItem | null> {
  try {
    const raw = await driveCall<RawItem>(
      fetchImpl,
      accessToken,
      `/files/${encodeURIComponent(item.id)}?supportsAllDrives=true&fields=${ITEM_FIELDS}`,
      init([item], options),
    );
    return raw.id ? toItem(raw) : null;
  } catch (error) {
    if (error instanceof DriveApiError && error.status === 404) return null;
    throw error;
  }
}

/**
 * One page of what a folder holds (not in its bin), up to 1,000 items. An answer Google calls
 * incomplete is refused as an outage: a file it left out would look like one that is not there.
 */
export async function listFolder(
  fetchImpl: Fetch,
  accessToken: string,
  input: { folder: KeyedId; pageToken: string | null; keys?: readonly KeyedId[] },
  options: CallOptions = {},
): Promise<{ items: SourceItem[]; nextPageToken: string | null }> {
  const query = new URLSearchParams({
    q: `'${quote(input.folder.id)}' in parents and trashed = false`,
    pageSize: String(PAGE_SIZE),
    fields: `nextPageToken,incompleteSearch,files(${ITEM_FIELDS})`,
    // A folder may sit in somebody's shared drive.
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
    ...(input.pageToken ? { pageToken: input.pageToken } : {}),
  });
  const answer = await driveCall<{
    files?: RawItem[];
    nextPageToken?: string;
    incompleteSearch?: boolean;
  }>(
    fetchImpl,
    accessToken,
    `/files?${query.toString()}`,
    init([input.folder, ...(input.keys ?? [])], options),
  );
  if (answer.incompleteSearch) {
    throw new DriveApiError("Google listed this folder only in part", 503, "incompleteSearch");
  }
  return {
    items: (answer.files ?? []).filter((raw) => raw.id).map(toItem),
    nextPageToken: answer.nextPageToken ?? null,
  };
}

/** Ids for files and folders MaxOff is about to make, at most 1,000. */
export async function newFileIds(
  fetchImpl: Fetch,
  accessToken: string,
  count: number,
  options: CallOptions = {},
): Promise<string[]> {
  const answer = await driveCall<{ ids?: string[] }>(
    fetchImpl,
    accessToken,
    `/files/generateIds?count=${Math.min(Math.max(Math.trunc(count), 1), IDS_PER_CALL)}&space=drive`,
    init([], options),
  );
  const ids = (answer.ids ?? []).filter((id) => typeof id === "string" && id !== "");
  if (ids.length === 0) throw new DriveApiError("Google gave no file ids", 502);
  return ids;
}

/** Google answered 409: something with the chosen id is there already, made by an earlier try. */
function isTaken(error: unknown): boolean {
  return error instanceof DriveApiError && error.status === 409;
}

/** A folder under the chosen id. Made by an earlier try: the same folder is answered. */
export async function makeCopyFolder(
  fetchImpl: Fetch,
  accessToken: string,
  input: { id: string; name: string; parentId: string; marker: string; description?: string },
  options: CallOptions = {},
): Promise<{ id: string }> {
  try {
    await driveCall(
      fetchImpl,
      accessToken,
      "/files?fields=id",
      init([], options, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: input.id,
          name: input.name,
          mimeType: FOLDER_MIME,
          parents: [input.parentId],
          appProperties: { [COPY_MARKER]: input.marker },
          ...(input.description ? { description: input.description } : {}),
        }),
      }),
    );
  } catch (error) {
    if (!isTaken(error)) throw error;
  }
  return { id: input.id };
}

/** A copy in the studio Drive, as Google reports it. */
export type CopiedFile = FoundFile & { md5: string | null; parents: string[]; trashed: boolean };

function toCopied(raw: {
  id?: string;
  size?: string;
  md5Checksum?: string;
  parents?: string[];
  trashed?: boolean;
}): CopiedFile {
  return {
    id: raw.id ?? "",
    size: raw.size === undefined ? null : Number(raw.size),
    md5: raw.md5Checksum ? raw.md5Checksum.toLowerCase() : null,
    parents: raw.parents ?? [],
    trashed: raw.trashed === true,
  };
}

/**
 * Copies one file on Google's side into a folder of the studio Drive. `"taken"`: an earlier try
 * already made it under the chosen id (the caller reads that one). The folder is always named:
 * without it Google may put the copy beside the original.
 */
export async function copyFile(
  fetchImpl: Fetch,
  accessToken: string,
  input: {
    source: KeyedId;
    /** Keys of the folders the source was found in (the pasted one). */
    keys?: readonly KeyedId[];
    /** The id chosen for the copy; null for a Google document, which takes none. */
    targetId: string | null;
    parentId: string;
    name: string;
    marker: string;
    description?: string;
  },
  options: CallOptions = {},
): Promise<CopiedFile | "taken"> {
  try {
    const raw = await driveCall<Parameters<typeof toCopied>[0]>(
      fetchImpl,
      accessToken,
      `/files/${encodeURIComponent(input.source.id)}/copy?supportsAllDrives=true&fields=${COPY_FIELDS}`,
      init([input.source, ...(input.keys ?? [])], options, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...(input.targetId ? { id: input.targetId } : {}),
          name: input.name,
          parents: [input.parentId],
          appProperties: { [COPY_MARKER]: input.marker },
          ...(input.description ? { description: input.description } : {}),
        }),
      }),
    );
    if (!raw.id) throw new DriveApiError("Google made no copy", 502);
    return toCopied(raw);
  } catch (error) {
    if (input.targetId && isTaken(error)) return "taken";
    throw error;
  }
}

/** A copy by its id, or null when it is not there (never made, or deleted). */
export async function copiedFile(
  fetchImpl: Fetch,
  accessToken: string,
  id: string,
  options: CallOptions = {},
): Promise<CopiedFile | null> {
  try {
    const raw = await driveCall<Parameters<typeof toCopied>[0]>(
      fetchImpl,
      accessToken,
      `/files/${encodeURIComponent(id)}?fields=${COPY_FIELDS}`,
      init([], options),
    );
    return raw.id ? toCopied(raw) : null;
  } catch (error) {
    if (error instanceof DriveApiError && error.status === 404) return null;
    throw error;
  }
}

/** The copies in a folder that carry a marker: what a try that never answered may have left. */
export async function copiesMarked(
  fetchImpl: Fetch,
  accessToken: string,
  input: { parentId: string; marker: string },
  options: CallOptions = {},
): Promise<CopiedFile[]> {
  const query = new URLSearchParams({
    q:
      `'${quote(input.parentId)}' in parents and trashed = false and ` +
      `appProperties has { key='${COPY_MARKER}' and value='${quote(input.marker)}' }`,
    fields: `files(${COPY_FIELDS})`,
    pageSize: "10",
  });
  const answer = await driveCall<{ files?: Parameters<typeof toCopied>[0][] }>(
    fetchImpl,
    accessToken,
    `/files?${query.toString()}`,
    init([], options),
  );
  return (answer.files ?? []).filter((raw) => raw.id).map(toCopied);
}

/**
 * Is a copy whole? A file: the same size and MD5 as the original had when it was listed. A Google
 * document has neither, so being there is all that can be checked.
 */
export function copyProblem(
  copy: CopiedFile | null,
  expected: {
    kind: "file" | "doc";
    sizeBytes: number | null;
    md5: string | null;
    parentId: string;
  },
): "missing" | "wrong_folder" | "mismatch" | null {
  if (!copy || copy.trashed) return "missing";
  if (!copy.parents.includes(expected.parentId)) return "wrong_folder";
  if (expected.kind === "doc") return null;
  if (expected.sizeBytes !== null && copy.size !== expected.sizeBytes) return "mismatch";
  if (expected.md5 && copy.md5 !== expected.md5) return "mismatch";
  return null;
}

/**
 * What a failed Google call means for the copy.
 *
 * - `reconnect`: Google refused the studio's own sign-in: the Owner reconnects.
 * - `slow_down`: a rate limit. **Google does not say which one**: its page gives no error for the
 *   750 GB a day limit, and the same reason stands for "a little slower". The caller tells them apart
 *   by what was copied in the last 24 hours and by a refusal that outlasts the retries.
 * - `daily_limit`: only when Google's words say so.
 * - `no_space`: the studio Drive is full.
 * - `no_access`: the studio's account may not see the item (or it is gone: Google answers the same).
 * - `source_busy`: the original was opened or copied too often today.
 * - `folder_limit`: a folder of the studio Drive can hold no more, or is nested too deep.
 * - `refused`: Google will not do this one; asking again gives the same answer.
 * - `unanswered`: an outage, a time-out or a lost connection. **The work may have been done**, so it is
 *   looked for before it is asked for again.
 */
export type DriveTrouble =
  | "reconnect"
  | "slow_down"
  | "daily_limit"
  | "no_space"
  | "no_access"
  | "source_busy"
  | "folder_limit"
  | "refused"
  | "unanswered";

const BY_REASON: Readonly<Record<string, DriveTrouble>> = {
  userRateLimitExceeded: "slow_down",
  rateLimitExceeded: "slow_down",
  dailyLimitExceeded: "slow_down",
  uploadLimitExceeded: "daily_limit",
  storageQuotaExceeded: "no_space",
  quotaExceeded: "no_space",
  notFound: "no_access",
  insufficientFilePermissions: "no_access",
  appNotAuthorizedToFile: "no_access",
  teamDriveMembershipRequired: "no_access",
  domainPolicy: "no_access",
  downloadQuotaExceeded: "source_busy",
  numChildrenInNonRootLimitExceeded: "folder_limit",
  activeItemCreationLimitExceeded: "folder_limit",
  myDriveHierarchyDepthLimitExceeded: "folder_limit",
  incompleteSearch: "unanswered",
};

export function driveTrouble(error: unknown): DriveTrouble {
  if (error instanceof DriveAuthError) return "reconnect";
  // Not an answer from Google at all: a time-out, an abort, a dropped connection.
  if (!(error instanceof DriveApiError)) return "unanswered";
  const named = error.reason ? BY_REASON[error.reason] : undefined;
  if (named === "slow_down" && /upload limit|daily upload|750 ?GB/i.test(error.message)) {
    return "daily_limit";
  }
  if (named) return named;
  if (error.status === 429) return "slow_down";
  if (error.status === 404) return "no_access";
  if (error.status === 408 || error.status >= 500) return "unanswered";
  return "refused";
}
