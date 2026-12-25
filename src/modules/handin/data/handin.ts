import "server-only";

import { headers } from "next/headers";

import { createServerSupabase } from "@/core/db/server";
import { createServiceSupabase } from "@/core/db/service";
import { canPasteDriveLinks } from "@/core/drive/env";
import { DriveApiError } from "@/core/drive/google";
import { uploadRefusal } from "@/core/drive/refusals";
import {
  type FileSeen,
  finishedFileProblem,
  type SubfolderStore,
  UploadPolicyError,
} from "@/core/drive/resumable";
import { DriveBusyError, refreshDriveQuota } from "@/core/drive/server";
import {
  driveFilesSeen,
  driveFinishedFile,
  driveLeftOutInFolder,
  driveMoveToEarlier,
  driveSetTrashed,
  driveSettleLeftOut,
  earlierName,
  NotTheRecordedFileError,
  openUploadSession,
  unsealSession,
} from "@/core/drive/upload-session";
import { captureException } from "@/core/observability/capture";
import { AppError } from "@/core/errors";
import { resolveAppOrigin } from "@/core/lib/app-url";
import { systemClock, todayIST } from "@/core/time";

import {
  NO_CHOICE,
  type ReceivedByLink,
  type UploadChoice,
  type UploadChoices,
  type WaitingFor,
} from "../domain/choices";
import type { DriveLink } from "../domain/drive-links";
import { cleanFileName, cleanRelativePath, handinFolderPath, sameFileKey } from "../domain/files";
import type { FileState } from "../domain/summary";
import { type RawDriveLink, toDriveLink } from "./drive-links";

/**
 * v5.0 hand-in, the data layer (DATA-MODEL §8b): the member functions run as the caller
 * (`createServerSupabase`, so the database checks who they are and what they may do); the
 * Worker's half (folders, the Google session, the finished-file check) runs as the service role
 * only after the caller's own function said yes, through `core/drive` (ADR-0010 amendment).
 */

/**
 * How the description of every file added on a task begins, in Drive. It tells MaxOff's own file from
 * one somebody put in the same folder by hand (`filesNamed`).
 */
const HANDED_IN = "Handed in on MaxOff: ";

export type HandinFile = {
  id: string;
  name: string;
  relativePath: string;
  size: number;
  state: FileState;
  failedReason: string | null;
  bytes: number;
  /** Null for a file that came by the upload link: `link` says who sent it. */
  addedBy: string | null;
  onBehalfOf: string | null;
  mine: boolean;
  doneAt: string | null;
  leftOutAt: string | null;
  leftOutBy: string | null;
  checkKind: "md5" | "size_only" | null;
  afterHandin: boolean;
  /** Part of what its version handed in: only these can be ticked to redo. */
  handedIn: boolean;
  /** Only for the Owner and the task's Admins (Q6); null for everyone else. */
  driveFileId: string | null;
  /** Owner 18 Dec 2026: its name in Drive ("v2 - clip.mp4"), once its session opened. */
  driveName: string | null;
  /** Left out and moved to Drive's trash (Put back restores it until Mark done). */
  trashedAt: string | null;
  /** A Drive step owed after Leave out or Put back, and whether Drive refused it or it was cut off (Try again). */
  cleanup: "cancel" | "trash" | "untrash" | null;
  cleanupFailed: boolean;
  /** Left out while uploading, and MaxOff could not match it to exactly one file in Drive. */
  checkDrive: boolean;
  /** Left out, and Drive no longer has it: nothing to put back (22 Dec 2026). */
  gone: boolean;
  /** Ticked for redo when changes were requested; the version it was redone in; moved yet. */
  redo: boolean;
  redoneIn: number | null;
  movedEarlier: boolean;
  /**
   * Came by the upload link (v5.5): who sent it, by the name they gave; `relativePath` then starts with
   * their folder. In the read of the Owner and the task's Admins only, never in the Crew's.
   */
  link: { sender: string } | null;
  /** Uploading, and nothing has moved for 15 minutes: Mark done no longer waits for it. */
  stuck: boolean;
  /** Uploading, and Google takes no new file today: never stuck, and Mark done waits for it. */
  atLimit: boolean;
  /** What the viewer may do with it now; the database refuses anything else. */
  canLeaveOut: boolean;
  canPutBack: boolean;
  canRetry: boolean;
};

/** What came by the upload link for one version, and from whom. */
export type LinkFiles = {
  files: number;
  bytes: number;
  senders: { id: string; name: string; files: number; bytes: number }[];
};

export type HandinVersion = {
  version: number;
  handedIn: boolean;
  submissionId: string | null;
  submittedAt: string | null;
  submittedBy: string | null;
  onBehalfOf: string | null;
  folderId: string | null;
  /**
   * Files added on the task and, for the Owner and the task's Admins, those that came by the upload
   * link (at most the first 200 of those: `link` has their whole count).
   */
  files: HandinFile[];
  /** The upload link's share of it; null for the Crew, and when nothing came by link. */
  link: LinkFiles | null;
  /** The Google Drive links pasted into it (v5.5), each one line whatever is behind it. */
  driveLinks: DriveLink[];
  /**
   * How many came by the upload link, for whoever is on the task but not one of its Admins, once the version
   * isn't in view any more (in view: `HandinRead.received`); null for anyone else, and when nothing came.
   */
  received: number | null;
};

export type HandinRead = {
  openVersion: number;
  taskOpen: boolean;
  canAdd: boolean;
  drive: "connected" | "needs_reconnect" | "disconnected" | "never";
  /** The Owner or one of the task's Admins: Open in Drive, and the upload link's own card. */
  reviewer: boolean;
  /** The ways the viewer may add files to this task now (v5.5). */
  choices: UploadChoices;
  /** For whoever is on the task but not one of its Admins; null for anyone else, and when nothing came by link. */
  received: ReceivedByLink | null;
  /** For the Owner and the task's Admins: how many people outside are sending right now; else null. */
  linkSending: number | null;
  /** Whose uploads Mark done waits for. */
  waiting: WaitingFor[];
  /** What Mark done waits for among the pasted links, in the words it refuses with; null: nothing. */
  copying: string | null;
  /**
   * With a pasted link in the open version: when the version was all there. Mark done is late only when this
   * is past the deadline (`isLateNow`), however long Google takes. Null: judged at the tap.
   */
  judgedAt: string | null;
  versions: HandinVersion[];
};

type RawFile = {
  id: string;
  name: string;
  relative_path: string;
  size: number;
  state: FileState;
  failed_reason: string | null;
  bytes: number;
  added_by: string | null;
  on_behalf_of: string | null;
  mine: boolean;
  done_at: string | null;
  left_out_at: string | null;
  left_out_by: string | null;
  check_kind: "md5" | "size_only" | null;
  after_handin: boolean;
  handed_in?: boolean;
  drive_file_id: string | null;
  drive_name?: string | null;
  trashed_at?: string | null;
  cleanup?: HandinFile["cleanup"];
  cleanup_failed?: boolean;
  check_drive?: boolean;
  redo?: boolean;
  redone_in?: number | null;
  moved_earlier?: boolean;
  sender?: string | null;
  sender_id?: string;
  stuck?: boolean;
  at_limit?: boolean;
  can_leave_out?: boolean;
  can_put_back?: boolean;
  can_retry?: boolean;
};

type RawVersion = {
  version: number;
  handed_in: boolean;
  submission_id: string | null;
  submitted_at: string | null;
  submitted_by: string | null;
  on_behalf_of: string | null;
  folder_id: string | null;
  files: RawFile[];
  link?: (LinkFiles & { rows: RawFile[] }) | null;
  drive_links?: RawDriveLink[];
  received?: number;
};

type RawRead = {
  open_version: number;
  task_open: boolean;
  can_add: boolean;
  drive: HandinRead["drive"];
  reviewer: boolean;
  choices?: Partial<Record<keyof UploadChoices, UploadChoice>>;
  received?: ReceivedByLink | null;
  link_sending?: number | null;
  waiting?: { member_id: string; name: string; files: number; mine: boolean }[];
  copying?: string | null;
  judged_at?: string | null;
  versions: RawVersion[];
};

function toFile(raw: RawFile): HandinFile {
  return {
    id: raw.id,
    name: raw.name,
    relativePath: raw.relative_path,
    size: Number(raw.size),
    state: raw.state,
    failedReason: raw.failed_reason,
    bytes: Number(raw.bytes),
    addedBy: raw.added_by,
    onBehalfOf: raw.on_behalf_of,
    mine: raw.mine,
    doneAt: raw.done_at,
    leftOutAt: raw.left_out_at,
    leftOutBy: raw.left_out_by,
    checkKind: raw.check_kind,
    afterHandin: raw.after_handin,
    handedIn: raw.handed_in ?? false,
    driveFileId: raw.drive_file_id,
    driveName: raw.drive_name ?? null,
    trashedAt: raw.trashed_at ?? null,
    cleanup: raw.cleanup ?? null,
    cleanupFailed: raw.cleanup_failed ?? false,
    checkDrive: raw.check_drive ?? false,
    // The step ended without an owed one and without a place in the trash (`handin_cleanup_done`).
    gone:
      raw.state === "left_out" && !raw.cleanup && (raw.cleanup_failed ?? false) && !raw.trashed_at,
    redo: raw.redo ?? false,
    redoneIn: raw.redone_in ?? null,
    movedEarlier: raw.moved_earlier ?? false,
    link: raw.sender ? { sender: raw.sender } : null,
    stuck: raw.stuck ?? false,
    atLimit: raw.at_limit ?? false,
    canLeaveOut: raw.can_leave_out ?? false,
    canPutBack: raw.can_put_back ?? false,
    canRetry: raw.can_retry ?? false,
  };
}

async function readRaw(taskId: string): Promise<RawRead> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("handin_versions", { p_task_id: taskId });
  if (error) throw error;
  return data as unknown as RawRead;
}

export async function readHandin(taskId: string): Promise<HandinRead> {
  const raw = await readRaw(taskId);
  return {
    openVersion: raw.open_version,
    taskOpen: raw.task_open,
    canAdd: raw.can_add,
    drive: raw.drive,
    reviewer: raw.reviewer,
    choices: {
      files: raw.choices?.files ?? NO_CHOICE,
      link: raw.choices?.link ?? NO_CHOICE,
      // Without the key a link is looked at with, nobody is offered to paste one.
      drive: (canPasteDriveLinks() && raw.choices?.drive) || NO_CHOICE,
    },
    received: raw.received ?? null,
    linkSending: raw.link_sending ?? null,
    waiting: (raw.waiting ?? []).map((w) => ({
      memberId: w.member_id,
      name: w.name,
      files: w.files,
      mine: w.mine,
    })),
    copying: raw.copying ?? null,
    judgedAt: raw.judged_at ?? null,
    versions: await Promise.all(raw.versions.map(toVersion)),
  };
}

async function toVersion(v: RawVersion): Promise<HandinVersion> {
  return {
    version: v.version,
    handedIn: v.handed_in,
    submissionId: v.submission_id,
    submittedAt: v.submitted_at,
    submittedBy: v.submitted_by,
    onBehalfOf: v.on_behalf_of,
    folderId: v.folder_id,
    files: [...v.files, ...(v.link?.rows ?? [])].map(toFile),
    link: v.link
      ? { files: v.link.files, bytes: Number(v.link.bytes), senders: v.link.senders }
      : null,
    received: v.received ?? null,
    driveLinks: await Promise.all((v.drive_links ?? []).map(toDriveLink)),
  };
}

/**
 * What starting one file gives the browser: a session (new, or the caller's own earlier one,
 * `resumed`), a refusal the row shows, "already added" (the same file is in Drive for this
 * version), or `wait`: Google takes no new file for now, so the page asks again by itself. The shape
 * follows the shared engine's contract (`core/upload/types.ts`).
 */
export type StartAnswer =
  | { kind: "open"; fileId: string; sessionUrl: string; resumed: boolean; version: number }
  | { kind: "wait"; fileId: string; reason: "daily_limit" | "busy"; version: number }
  | { kind: "already_added"; fileId: string; version: number }
  | {
      kind: "refused";
      refused:
        | "limit"
        | "no_space"
        | "empty"
        | "bad_name"
        | "too_big"
        | "type_not_allowed"
        /** Left out by someone while this device was sending it: it isn't started again. */
        | "left_out";
    };

type RawStart = {
  outcome: "already_added" | "resume" | "wait" | "space_full" | "start";
  /** Too big by a count of the space that is too old to refuse anybody on. */
  count_is_old?: boolean;
  file_id?: string;
  version: number;
  seconds?: number;
  has_session?: boolean;
  name?: string;
  relative_path?: string;
  size?: number;
};

/** The task's folder facts the Worker needs (service role: the caller's function already said yes). */
async function taskForFolder(taskId: string) {
  const service = createServiceSupabase();
  const { data, error } = await service
    .from("tasks")
    .select("id, org_id, title, client_id, clients(id, name)")
    .eq("id", taskId)
    .single();
  if (error) throw error;
  const client = Array.isArray(data.clients) ? data.clients[0] : data.clients;
  return {
    orgId: data.org_id,
    folder: {
      client: client ? { id: client.id, name: client.name } : null,
      // A task already filed stays where it is (v4.0 Q2); the month and the day prefix of a new
      // task folder come from today in IST (v4.5).
      today: todayIST(systemClock),
      task: { id: data.id, title: data.title },
    },
  };
}

function versionFolders(taskId: string, version: number, accountId: string): SubfolderStore {
  const service = createServiceSupabase();
  return {
    async find(relativePath) {
      const { data, error } = await service.rpc("handin_folder_find", {
        p_task_id: taskId,
        p_version: version,
        p_account_sub: accountId,
        p_relative_path: relativePath,
      });
      if (error) throw error;
      return data ?? null;
    },
    async put(relativePath, driveFolderId) {
      const { data, error } = await service.rpc("handin_folder_put", {
        p_task_id: taskId,
        p_version: version,
        p_account_sub: accountId,
        p_relative_path: relativePath,
        p_drive_folder_id: driveFolderId,
      });
      if (error) throw error;
      if (!data) throw new Error("handin_folder_put returned no folder");
      return data;
    },
    // A cached folder found binned or deleted in Drive points at the one made again (v4.5 R3).
    async replace(relativePath, driveFolderId) {
      const { data, error } = await service.rpc("handin_folder_replace", {
        p_task_id: taskId,
        p_version: version,
        p_account_sub: accountId,
        p_relative_path: relativePath,
        p_drive_folder_id: driveFolderId,
      });
      if (error) throw error;
      if (!data) throw new Error("handin_folder_replace returned no folder");
      return data;
    },
  };
}

async function appOrigin(): Promise<string> {
  const head = await headers();
  return resolveAppOrigin(
    process.env.NEXT_PUBLIC_APP_URL,
    head.get("host"),
    head.get("x-forwarded-proto"),
    process.env.NEXT_PUBLIC_APP_ENV,
  );
}

/**
 * One file added to the open version: the caller's own `handin_file_start` decides (who, the
 * task's state, Drive, limits); then, for a new file, the Worker makes the folders and opens the
 * session; for a resumed one it hands the stored session back.
 */
export async function startFile(input: {
  taskId: string;
  name: string;
  relativePath: string;
  size: number;
  mimeType: string | null;
  onBehalfOf: string | null;
  /** Google answered 404/410/499 for the stored session: open a new one, never that one again. */
  sessionGone?: boolean | undefined;
  /** The file this page is carrying on with, once it knows it. */
  fileId?: string | undefined;
  /** Asked before for the same pick, by whom and how long ago, without an answer: it may have a row by now. */
  askedBefore?: { memberId: string; msAgo: number } | undefined;
}): Promise<StartAnswer> {
  // Left out from elsewhere while this page was sending it, or waiting to: sent on as a new file, that would
  // be undone (v5.5). Whoever wants it after all picks it again.
  if (input.fileId && (await isLeftOut(input.taskId, input.fileId)))
    return { kind: "refused", refused: "left_out" };
  if (input.askedBefore && (await leftOutUnheard(input, input.askedBefore)))
    return { kind: "refused", refused: "left_out" };
  const service = createServiceSupabase();
  let raw = await askToStart(input);
  if (raw.count_is_old) {
    const { orgId } = await taskForFolder(input.taskId);
    await refreshDriveQuota({ service, orgId, fetchImpl: fetch, now: systemClock() });
    raw = await askToStart(input);
  }
  if (raw.outcome === "wait") return { kind: "refused", refused: "limit" };
  if (raw.outcome === "space_full") return { kind: "refused", refused: "no_space" };
  const fileId = raw.file_id;
  if (!fileId) throw new AppError("INTERNAL");
  if (raw.outcome === "already_added")
    return { kind: "already_added", fileId, version: raw.version };

  const { data: rows, error: readError } = await service.rpc("handin_session_get", {
    p_file_id: fileId,
  });
  if (readError) throw readError;
  const file = rows?.[0];
  if (!file) throw new AppError("NOT_FOUND");
  // Owner 18 Dec 2026: its name in Drive, "v‹n› - ‹name›" (" (2)" on a clash), decided once.
  const { data: driveRows, error: driveError } = await service.rpc("handin_file_drive", {
    p_file_id: fileId,
  });
  if (driveError) throw driveError;
  const driveName = driveRows?.[0]?.drive_name ?? file.name;
  if (raw.outcome === "resume" && file.session_uri_encrypted && !input.sessionGone) {
    return {
      kind: "open",
      fileId,
      version: raw.version,
      sessionUrl: await unsealSession(file.session_uri_encrypted),
      resumed: true,
    };
  }

  const task = await taskForFolder(input.taskId);
  const origin = await appOrigin();
  let opened;
  try {
    opened = await openUploadSession({
      service,
      orgId: task.orgId,
      accountId: file.account_sub,
      task: task.folder,
      // One task folder (owner 18 Dec 2026): no version folder; a picked folder's top takes the prefix.
      top: null,
      relativePath: handinFolderPath(file.version, file.relative_path),
      subfolders: versionFolders(input.taskId, file.version, file.account_sub),
      file: {
        name: driveName,
        size: Number(file.size_bytes),
        mimeType: input.mimeType ?? "",
        description: `${HANDED_IN}${origin}/tasks/${input.taskId} (v${file.version})`,
      },
      // Q4 (autopilot 25 Nov): any type, any size.
      policy: {},
      origin,
      fetchImpl: fetch,
      now: systemClock(),
    });
  } catch (error) {
    if (error instanceof UploadPolicyError) {
      await markFailed(fileId, "unreadable");
      return { kind: "refused", refused: error.reason };
    }
    // Google takes no new file for now (§5C): the file stays on its way, and the page asks again.
    const refusal = error instanceof DriveApiError ? uploadRefusal(error) : null;
    if (refusal === "daily_limit" || refusal === "busy") {
      if (refusal === "daily_limit") {
        // Told apart from a page that was closed: Mark done waits for this one, however long it takes.
        const { error: limitError } = await service.rpc("handin_file_at_limit", {
          p_file_id: fileId,
        });
        if (limitError) captureException(limitError);
      }
      return { kind: "wait", fileId, reason: refusal, version: raw.version };
    }
    if (error instanceof DriveBusyError) {
      return { kind: "wait", fileId, reason: "busy", version: raw.version };
    }
    if (refusal === "full") {
      // Google's own count is newer than ours.
      const { error: fullError } = await service.rpc("handin_file_no_room", { p_file_id: fileId });
      if (fullError) throw fullError;
      return { kind: "refused", refused: "no_space" };
    }
    // Not on its way until it is asked for again: it must not hold Mark done meanwhile.
    await markFailed(fileId, "gave_up").catch(captureException);
    throw error;
  }
  const { error: setError } = await service.rpc("handin_session_set", {
    p_file_id: fileId,
    p_account_sub: opened.accountId,
    p_drive_parent_id: opened.parentId,
    p_session_uri_encrypted: opened.sealedSession,
  });
  if (setError) throw setError;
  return {
    kind: "open",
    fileId,
    version: raw.version,
    sessionUrl: opened.sessionUrl,
    resumed: false,
  };
}

/** The caller's own question to the database: may this file go now, and as which row? */
async function askToStart(input: {
  taskId: string;
  name: string;
  relativePath: string;
  size: number;
  mimeType: string | null;
  onBehalfOf: string | null;
}): Promise<RawStart> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("handin_file_start", {
    p_task_id: input.taskId,
    p_name: input.name,
    p_relative_path: input.relativePath,
    p_size_bytes: input.size,
    ...(input.mimeType ? { p_mime_hint: input.mimeType } : {}),
    ...(input.onBehalfOf ? { p_on_behalf_of: input.onBehalfOf } : {}),
  });
  if (error) throw error;
  return data as unknown as RawStart;
}

/**
 * Copies of a file that arrived damaged go to Drive's trash: **only once the good one is in**, or the file was
 * left out. One that somebody removed, renamed or moved since stays as it is; one in another Google account
 * than the connected one stays on the row, untouched. Throws when Drive doesn't answer: what is left stays on
 * the row, for Try again or the daily check.
 */
async function putDamagedAway(
  service: ReturnType<typeof createServiceSupabase>,
  file: {
    id: string;
    org_id: string;
    size_bytes: number;
    account_sub: string;
    drive_name: string | null;
    drive_parent_id: string | null;
    damaged_copies: readonly string[];
  },
): Promise<void> {
  for (const driveFileId of file.damaged_copies) {
    let trashed = true;
    try {
      await driveSetTrashed({
        service,
        orgId: file.org_id,
        driveFileId,
        accountId: file.account_sub,
        recorded: {
          name: file.drive_name,
          sizeBytes: Number(file.size_bytes),
          parentId: file.drive_parent_id,
        },
        trashed: true,
        fetchImpl: fetch,
        now: systemClock(),
      });
    } catch (error) {
      if (!(error instanceof NotTheRecordedFileError)) throw error;
      if (error.otherAccount) continue;
      trashed = false;
    }
    const { error } = await service.rpc("handin_damaged_put_away", {
      p_file_id: file.id,
      p_drive_file_id: driveFileId,
      p_trashed: trashed,
    });
    if (error) throw error;
  }
}

/** What `putDamagedAway` needs of a row. */
const DAMAGED_COPIES =
  "id, org_id, size_bytes, account_sub, drive_name, drive_parent_id, damaged_copies";

async function isLeftOut(taskId: string, fileId: string): Promise<boolean> {
  const { data, error } = await createServiceSupabase()
    .from("handin_files")
    .select("state")
    .eq("id", fileId)
    .eq("task_id", taskId)
    .maybeSingle();
  if (error) throw error;
  return data?.state === "left_out";
}

/** A first ask may have been this long on its way (one call is given up after 20 seconds), and a clock a little off. */
const ON_THE_WAY_MS = 30_000;
const SAME_MOMENT_MS = 5_000;

/**
 * Whether this pick got a row that was left out from elsewhere before the page heard of it. The newest row of that
 * file counts: one that is on its way is carried on with, and one left out before this pick says nothing of it.
 */
async function leftOutUnheard(
  file: {
    taskId: string;
    name: string;
    relativePath: string;
    size: number;
    onBehalfOf: string | null;
  },
  { memberId, msAgo }: { memberId: string; msAgo: number },
): Promise<boolean> {
  const asked = systemClock().getTime() - msAgo;
  const { data, error } = await createServiceSupabase()
    .from("handin_files")
    .select("name, relative_path, on_behalf_of, state, left_out_at")
    .eq("task_id", file.taskId)
    .eq("added_by", memberId)
    .eq("size_bytes", file.size)
    .gte("created_at", new Date(asked - ON_THE_WAY_MS).toISOString())
    .order("created_at", { ascending: false });
  if (error) throw error;
  const key = storedKey(file);
  const newest = data.find(
    (one) =>
      one.on_behalf_of === file.onBehalfOf &&
      storedKey({ name: one.name, relativePath: one.relative_path, size: file.size }) === key,
  );
  return (
    newest?.state === "left_out" &&
    newest.left_out_at !== null &&
    Date.parse(newest.left_out_at) >= asked - SAME_MOMENT_MS
  );
}

/** Both sides tidied alike: the browser sends a name as the device has it, and the row holds it as it is kept. */
function storedKey(file: { name: string; relativePath: string; size: number }): string {
  const folders = cleanRelativePath(file.relativePath);
  return sameFileKey({
    name: cleanFileName(file.name) ?? file.name,
    relativePath: folders.ok ? folders.path : file.relativePath,
    size: file.size,
  });
}

export async function reportProgress(fileId: string, bytes: number): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("handin_progress", { p_file_id: fileId, p_bytes: bytes });
  if (error) throw error;
}

export async function markFailed(
  fileId: string,
  reason: "damaged" | "gave_up" | "unreadable",
): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("handin_file_failed", {
    p_file_id: fileId,
    p_reason: reason,
  });
  if (error) throw error;
}

/**
 * The browser says Google finished a file (the engine's `done` report: Google's id for it and the
 * engine's own MD5 of the bytes Google confirmed). Only the file's adder may say so (their own
 * `handin_progress` refuses anyone else: FORBIDDEN / NOT_FOUND). The Worker then asks Google
 * itself which file the upload made (`driveFinishedFile`) and records Google's answer, checked against
 * the size and folder the session was opened with (v4.5 F1); a checksum that differs fails the file as
 * damaged.
 */
export async function finishFile(input: {
  fileId: string;
  driveFileId: string;
  localMd5: string | null;
}): Promise<"done" | "failed"> {
  const supabase = await createServerSupabase();
  const { error: ownError } = await supabase.rpc("handin_progress", {
    p_file_id: input.fileId,
    p_bytes: 0,
  });
  if (ownError) throw ownError;

  const service = createServiceSupabase();
  const { data: rows, error } = await service.rpc("handin_session_get", {
    p_file_id: input.fileId,
  });
  if (error) throw error;
  const file = rows?.[0];
  if (!file) throw new AppError("NOT_FOUND");
  if (file.state === "done") return "done";
  const [
    { data: task, error: taskError },
    { data: driveRows, error: driveError },
    { data: before, error: beforeError },
  ] = await Promise.all([
    service.from("tasks").select("org_id").eq("id", file.task_id).single(),
    service.rpc("handin_file_drive", { p_file_id: input.fileId }),
    service.from("handin_files").select(DAMAGED_COPIES).eq("id", input.fileId).single(),
  ]);
  if (taskError) throw taskError;
  if (driveError) throw driveError;
  if (beforeError) throw beforeError;
  const sizeBytes = Number(file.size_bytes);
  if (file.state === "left_out") {
    // It is never part of the version; if it did reach Drive, it goes to the trash.
    await settleLeftOutAgain(input.fileId, {
      orgId: task.org_id,
      size: sizeBytes,
      parentId: file.drive_parent_id,
    });
    return "failed";
  }
  const facts = await driveFinishedFile({
    service,
    orgId: task.org_id,
    sealedSession: file.session_uri_encrypted,
    recorded: {
      name: driveRows?.[0]?.drive_name ?? null,
      sizeBytes,
      parentId: file.drive_parent_id,
    },
    browserDriveFileId: input.driveFileId,
    fetchImpl: fetch,
    now: systemClock(),
  });
  const parentId = file.drive_parent_id ?? "";
  const problem = finishedFileProblem(facts, { sizeBytes, parentId });
  if (problem === "missing" || !facts) {
    // Google holds no such file: the browser's claim is wrong; the file can be retried.
    await markFailed(input.fileId, "unreadable");
    return "failed";
  }
  // The database repeats the checks (size, folder, MD5) and records the failure reason itself.
  const { data: outcome, error: doneError } = await service.rpc("handin_file_done", {
    p_file_id: input.fileId,
    p_drive_file_id: facts.id,
    p_size: facts.sizeBytes,
    p_md5_drive: facts.md5 ?? "",
    p_parent_id: facts.parents.includes(parentId) ? parentId : (facts.parents[0] ?? ""),
    ...(input.localMd5 ? { p_md5_page: input.localMd5 } : {}),
  });
  if (doneError) throw doneError;
  if (outcome !== "done") return "failed";
  // The good one is in, whatever happens to the copy it replaces: that is looked at again every morning.
  await putDamagedAway(service, before).catch(captureException);
  return "done";
}

/**
 * A finish call for a file already left out (the owner's re-walk, 19 Dec 2026): its last chunk was
 * answering meanwhile, so it may be in Drive after all, and the Leave out then owes a trash. The
 * call only means "look again"; which file it is, Google says: the session when the Leave out still
 * owes that step, otherwise the file's own folder. Not there, or not certain: nothing is moved.
 */
async function settleLeftOutAgain(
  fileId: string,
  file: { orgId: string; size: number; parentId: string | null },
): Promise<void> {
  // Left out before a session was opened (no folder yet): nothing of it can be in Drive.
  if (!file.parentId) return;
  const service = createServiceSupabase();
  const { data: rows, error } = await service.rpc("handin_file_drive", { p_file_id: fileId });
  if (error) throw error;
  const drive = rows?.[0];
  if (drive?.cleanup === "cancel") {
    await runCleanup(fileId);
    return;
  }
  // Its trash or its Put back is owed or done already.
  if (!drive || drive.cleanup || drive.trashed_at) return;
  const found = await driveLeftOutInFolder({
    service,
    orgId: file.orgId,
    size: file.size,
    parentId: file.parentId,
    name: drive.drive_name ?? "",
    elsewhere: idsElsewhere(service, fileId),
    mark: HANDED_IN,
    fetchImpl: fetch,
    now: systemClock(),
  });
  if (!("finished" in found)) return;
  const { data: owed, error: owedError } = await service.rpc("handin_left_out_finished", {
    p_file_id: fileId,
    p_drive_file_id: found.finished,
  });
  if (owedError) throw owedError;
  if (owed) await runCleanup(fileId);
}

/** Leave out never takes a file MaxOff recorded for something else (v5.5): the database says which. */
const idsElsewhere =
  (service: ReturnType<typeof createServiceSupabase>, fileId: string) =>
  async (ids: string[]): Promise<string[]> => {
    const { data, error } = await service.rpc("drive_ids_elsewhere", {
      p_file_id: fileId,
      p_ids: ids,
    });
    if (error) throw error;
    return data ?? [];
  };

/** What a Leave out, a Put back or a Try again did in Drive (owner 18 Dec 2026). */
export type CleanupOutcome =
  | { step: "none" }
  | {
      step: "cancel" | "trash" | "untrash";
      ok: boolean;
      /** A left-out upload MaxOff could not match to exactly one file: nothing trashed; check Drive. */
      checkDrive?: true;
      /** Drive no longer has the file: nothing to trash or to put back. */
      gone?: true;
    };

/**
 * Why nothing was moved: MaxOff could not tell which file in Drive it is (advisor's guard, 19 Dec
 * 2026: never on a guess), or Drive no longer has it. Recorded, and the person is told so.
 */
async function recordNotMoved(
  service: ReturnType<typeof createServiceSupabase>,
  fileId: string,
  why: "check_drive" | "gone",
): Promise<void> {
  const { error } = await service.rpc("handin_cleanup_done", {
    p_file_id: fileId,
    p_ok: false,
    p_error: why,
  });
  if (error) throw error;
}

/**
 * The Drive step a file is owed after Leave out or Put back (owner 18 Dec 2026), done by the Worker
 * once the member's own call has decided: cancel a session still open, trash a file in Drive, or
 * untrash it. The outcome is recorded either way; a failure keeps the step for Try again.
 */
async function runCleanup(fileId: string): Promise<CleanupOutcome> {
  const service = createServiceSupabase();
  const { data: rows, error } = await service.rpc("handin_file_drive", { p_file_id: fileId });
  if (error) throw error;
  const file = rows?.[0];
  const step = file?.cleanup;
  if (!file || (step !== "cancel" && step !== "trash" && step !== "untrash"))
    return { step: "none" };
  const { data: orgRow, error: orgError } = await service
    .from("handin_files")
    .select(DAMAGED_COPIES)
    .eq("id", fileId)
    .single();
  if (orgError) throw orgError;
  let ok = true;
  let problem: string | null = null;
  let done: "cancel" | "trash" | "untrash" = step;
  let driveFileId = file.drive_file_id;
  try {
    // Copies that arrived damaged before first: its folder then holds at most the one file this step is about.
    if (step !== "untrash") await putDamagedAway(service, orgRow);
    if (step === "cancel" && file.cancel_session_encrypted) {
      // The owner's re-walk (19 Dec 2026): a file still marked as uploading may have finished at
      // Google; a finished one is trashed (never "nothing kept"), an open session is cancelled.
      const settled = await driveSettleLeftOut({
        service,
        orgId: orgRow.org_id,
        sealedSession: file.cancel_session_encrypted,
        size: Number(orgRow.size_bytes),
        parentId: file.drive_parent_id,
        name: file.drive_name ?? "",
        elsewhere: idsElsewhere(service, fileId),
        mark: HANDED_IN,
        fetchImpl: fetch,
        now: systemClock(),
      });
      if ("checkDrive" in settled) {
        await recordNotMoved(service, fileId, "check_drive");
        return { step: "cancel", ok: false, checkDrive: true };
      }
      if ("finished" in settled) {
        const { data: owed, error: owedError } = await service.rpc("handin_left_out_finished", {
          p_file_id: fileId,
          p_drive_file_id: settled.finished,
        });
        if (owedError) throw owedError;
        // Another run (a late finish call) already owes or did the trash: it reports itself.
        if (!owed) return { step: "trash", ok: true };
        done = "trash";
        driveFileId = settled.finished;
      }
    }
    if (done !== "cancel" && driveFileId) {
      await driveSetTrashed({
        service,
        orgId: orgRow.org_id,
        driveFileId,
        recorded: {
          name: file.drive_name,
          sizeBytes: Number(orgRow.size_bytes),
          parentId: file.drive_parent_id,
        },
        accountId: file.account_sub,
        trashed: done === "trash",
        fetchImpl: fetch,
        now: systemClock(),
      });
    }
  } catch (caught) {
    if (caught instanceof NotTheRecordedFileError) {
      // Only the row's own file is ever put away or brought back.
      await recordNotMoved(service, fileId, caught.gone ? "gone" : "check_drive");
      return { step: done, ok: false, ...(caught.gone ? { gone: true } : { checkDrive: true }) };
    }
    ok = false;
    problem = caught instanceof Error ? caught.message.slice(0, 200) : "Drive did not answer.";
    captureException(caught);
  }
  const { error: doneError } = await service.rpc("handin_cleanup_done", {
    p_file_id: fileId,
    p_ok: ok,
    ...(problem ? { p_error: problem } : {}),
  });
  if (doneError) throw doneError;
  return { step: done, ok };
}

/**
 * Leave out (owner 18 Dec 2026: it frees the space): the member's call decides and records it; then
 * a file still uploading has its session cancelled and a file in Drive goes to Drive's trash.
 */
export async function leaveOut(fileId: string, onBehalfOf: string | null): Promise<CleanupOutcome> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("handin_file_left_out", {
    p_file_id: fileId,
    ...(onBehalfOf ? { p_on_behalf_of: onBehalfOf } : {}),
  });
  if (error) throw error;
  return runCleanup(fileId);
}

/** Put back a file moved to Drive's trash, until Mark done (owner 18 Dec 2026). */
export async function putBack(fileId: string, onBehalfOf: string | null): Promise<CleanupOutcome> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("handin_file_put_back", {
    p_file_id: fileId,
    ...(onBehalfOf ? { p_on_behalf_of: onBehalfOf } : {}),
  });
  if (error) throw error;
  return runCleanup(fileId);
}

/** Try again on a Drive step that failed (owner 18 Dec 2026). */
export async function retryCleanup(
  fileId: string,
  onBehalfOf: string | null,
): Promise<CleanupOutcome> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("handin_cleanup_retry", {
    p_file_id: fileId,
    ...(onBehalfOf ? { p_on_behalf_of: onBehalfOf } : {}),
  });
  if (error) throw error;
  return runCleanup(fileId);
}

/**
 * "Earlier versions" (owner 18 Dec 2026): the files ticked for redo whose next version is handed in
 * move out of the task folder's top into its "Earlier versions" subfolder. The Worker, by service
 * role; every outcome recorded (a failure stays due for the next look). Returns how many moved.
 */
export async function moveRedoneFiles(taskId: string): Promise<number> {
  const service = createServiceSupabase();
  const { data: due, error } = await service.rpc("handin_redo_claim", { p_task_id: taskId });
  if (error) throw error;
  if (!due || due.length === 0) return 0;
  const accountSub = due[0]!.account_sub;
  const [{ data: folder, error: folderError }, { data: moved, error: movedError }] =
    await Promise.all([
      service
        .from("drive_folders")
        .select("org_id, drive_folder_id")
        .eq("kind", "task")
        .eq("task_id", taskId)
        .eq("account_sub", accountSub)
        .maybeSingle(),
      service
        .from("handin_redo")
        .select(
          "handin_files(name, drive_name, relative_path, version), upload_files(name, upload_uploaders(folder_name)), drive_links(drive_name)",
        )
        .eq("task_id", taskId)
        .not("moved_at", "is", null),
    ]);
  if (folderError) throw folderError;
  if (movedError) throw movedError;
  if (!folder) return 0;
  const nameIn = (f: {
    name: string;
    drive_name: string | null;
    relative_path: string;
    version: number;
  }) => (f.relative_path === "" ? (f.drive_name ?? f.name) : `v${f.version} - ${f.name}`);
  // The names already there. One that came by the upload link has its sender's before it, as
  // `handin_redo_claim` gives it ("Sam - clip.mp4").
  const taken = new Set<string>();
  for (const row of moved ?? []) {
    if (row.handin_files) taken.add(nameIn(row.handin_files));
    if (row.upload_files) {
      taken.add(`${row.upload_files.upload_uploaders.folder_name} - ${row.upload_files.name}`);
    }
    if (row.drive_links?.drive_name) taken.add(row.drive_links.drive_name);
  }
  const files = due
    .filter((row) => row.account_sub === accountSub && row.drive_file_id && row.drive_parent_id)
    .map((row) => {
      const name = earlierName(
        nameIn({
          name: row.name,
          drive_name: row.drive_name,
          relative_path: "",
          version: row.version,
        }),
        taken,
      );
      taken.add(name);
      return {
        key: row.redo_id,
        driveFileId: row.drive_file_id,
        fromFolderId: row.drive_parent_id,
        name,
      };
    });
  let count = 0;
  await driveMoveToEarlier({
    service,
    orgId: folder.org_id,
    taskFolderId: folder.drive_folder_id,
    earlier: {
      async find() {
        const { data, error: findError } = await service.rpc("handin_earlier_folder_find", {
          p_task_id: taskId,
          p_account_sub: accountSub,
        });
        if (findError) throw findError;
        return data ?? null;
      },
      async put(id, replace) {
        const { data, error: putError } = await service.rpc("handin_earlier_folder_put", {
          p_task_id: taskId,
          p_account_sub: accountSub,
          p_folder_id: id,
          p_replace: replace,
        });
        if (putError) throw putError;
        return data ?? id;
      },
    },
    files,
    async moved(key, outcome) {
      if (outcome.ok) count += 1;
      const { error: movedErr } = await service.rpc("handin_redo_moved", {
        p_redo_id: key,
        p_ok: outcome.ok,
        ...(outcome.ok ? {} : { p_error: outcome.error }),
      });
      if (movedErr) throw movedErr;
    },
    fetchImpl: fetch,
    now: systemClock(),
  });
  return count;
}

/** Approvals' "v2 · 14 files": per handed-in version id, its files in Drive (tasks the caller sees). */
export async function countHandinFiles(
  submissionIds: readonly string[],
): Promise<Record<string, number>> {
  if (submissionIds.length === 0) return {};
  const supabase = await createServerSupabase();
  const counts: Record<string, number> = {};
  for (let i = 0; i < submissionIds.length; i += 500) {
    const { data, error } = await supabase.rpc("handin_counts", {
      p_submission_ids: submissionIds.slice(i, i + 500),
    });
    if (error) throw error;
    for (const row of data ?? []) counts[row.submission_id] = row.files;
  }
  return counts;
}

/**
 * "Removed in Drive" (WORKFLOWS §5C, as §5B): for a reviewer with the card on screen, the
 * handed-in files of this task, the copies of its pasted links, and what came by its upload link (v5.5),
 * not checked in the last 10 minutes are claimed (one Drive read for two reviewers opening at once), then asked of Google by
 * metadata only. Only 404 or the bin counts as removed; any other answer records nothing. Never on the
 * page's first render. Returns how many files Google answered for (the card re-reads when any were).
 */
export async function checkHandinFiles(taskId: string): Promise<number> {
  const read = await readRaw(taskId);
  if (!read.reviewer) throw new AppError("FORBIDDEN");
  const ids = read.versions
    .filter((version) => version.handed_in)
    .flatMap((version) => version.files)
    .filter((file) => file.state === "done" || file.state === "missing_in_drive")
    .map((file) => file.id);
  const pasted = read.versions
    .filter((version) => version.handed_in)
    .flatMap((version) => version.drive_links ?? [])
    .filter((link) => link.drive_id)
    .map((link) => link.id);
  const sent = new Map<string, string[]>();
  for (const row of read.versions.flatMap((version) => version.link?.rows ?? [])) {
    if (row.state !== "done" || !row.sender_id) continue;
    sent.set(row.sender_id, [...(sent.get(row.sender_id) ?? []), row.id]);
  }
  const service = createServiceSupabase();
  const now = systemClock();
  const claimed = (
    await Promise.all([
      ids.length === 0 ? [] : claimAdded(service, ids),
      pasted.length === 0 ? [] : claimPasted(service, pasted),
      ...[...sent].map(([senderId, fileIds]) => claimSent(service, senderId, fileIds, now)),
    ])
  ).flat();
  if (claimed.length === 0) return 0;
  const { data: task, error: taskError } = await service
    .from("tasks")
    .select("org_id")
    .eq("id", taskId)
    .single();
  if (taskError) throw taskError;
  const { checked } = await recordSeen(service, task.org_id, claimed, now);
  return checked;
}

/** A file due for a look in Drive, and how it came, which says where the answer is recorded. */
type DueCheck = {
  fileId: string;
  driveFileId: string | null;
  /** Added on the task, sent by the upload link, or the copy of a pasted link (its one top item). */
  came: "added" | "sent" | "pasted";
};

async function claimAdded(
  service: ReturnType<typeof createServiceSupabase>,
  fileIds: string[],
): Promise<DueCheck[]> {
  const { data, error } = await service.rpc("handin_drive_check_claim", { p_file_ids: fileIds });
  if (error) throw error;
  return (data ?? []).map((file) => ({
    fileId: file.file_id,
    driveFileId: file.drive_file_id,
    came: "added",
  }));
}

async function claimPasted(
  service: ReturnType<typeof createServiceSupabase>,
  linkIds: string[],
): Promise<DueCheck[]> {
  const { data, error } = await service.rpc("drive_links_check_claim", { p_link_ids: linkIds });
  if (error) throw error;
  return (data ?? []).map((link) => ({
    fileId: link.link_id,
    driveFileId: link.drive_id,
    came: "pasted",
  }));
}

async function claimSent(
  service: ReturnType<typeof createServiceSupabase>,
  senderId: string,
  fileIds: string[],
  now: Date,
): Promise<DueCheck[]> {
  const { data, error } = await service.rpc("upload_drive_check_claim", {
    p_uploader_id: senderId,
    p_file_ids: fileIds,
    p_now: now.toISOString(),
  });
  if (error) throw error;
  return (data ?? []).map((file) => ({
    fileId: file.file_id,
    driveFileId: file.drive_file_id,
    came: "sent",
  }));
}

async function recordAnswer(
  service: ReturnType<typeof createServiceSupabase>,
  file: DueCheck,
  seen: FileSeen,
  now: Date,
): Promise<{ error: unknown }> {
  switch (file.came) {
    case "added":
      return service.rpc("handin_drive_seen", { p_file_id: file.fileId, p_seen: seen });
    case "sent":
      return service.rpc("upload_drive_seen", {
        p_file_id: file.fileId,
        p_outcome: seen,
        p_at: now.toISOString(),
      });
    case "pasted":
      return service.rpc("drive_link_seen", { p_link_id: file.fileId, p_seen: seen });
  }
}

/**
 * Asks Drive about the claimed files in one connection (`driveFilesSeen`: one token, metadata
 * only) and records each answer. Only 404 or the bin marks a file removed; a file whose check
 * failed, or every file when there is no usable connection, records nothing and counts as skipped.
 */
async function recordSeen(
  service: ReturnType<typeof createServiceSupabase>,
  orgId: string,
  files: readonly DueCheck[],
  now: Date,
): Promise<{ checked: number; skipped: number }> {
  const withIds = files.filter(
    (file): file is DueCheck & { driveFileId: string } => file.driveFileId !== null,
  );
  let seen: Map<string, FileSeen>;
  try {
    seen = await driveFilesSeen({
      service,
      orgId,
      driveFileIds: withIds.map((file) => file.driveFileId),
      fetchImpl: fetch,
      now,
    });
  } catch {
    return { checked: 0, skipped: withIds.length }; // Reconnect needed, an outage: nothing recorded.
  }
  let checked = 0;
  for (const file of withIds) {
    const answer = seen.get(file.driveFileId);
    if (!answer) continue;
    const { error } = await recordAnswer(service, file, answer, now);
    if (error) throw error;
    checked += 1;
  }
  return { checked, skipped: withIds.length - checked };
}

export type HandinDailyReport = { checked: number; skipped: number; moved?: number };

/**
 * The daily "Removed in Drive" pass (WORKFLOWS §5C), run after `drive_space_check`: handed-in
 * files of the last 30 days, each at most every 10 minutes, claimed by the database so two runs
 * never read Drive twice. Metadata only; only 404 or the bin marks a file removed, and a file
 * restored from the bin comes back. Anything else (a reconnect needed, an outage) records nothing.
 */
export async function runHandinDailyCheck(now: Date): Promise<HandinDailyReport> {
  const service = createServiceSupabase();
  const [files, links] = await Promise.all([
    service.rpc("handin_drive_check_daily", { p_now: now.toISOString() }),
    service.rpc("drive_links_check_daily", { p_now: now.toISOString() }),
  ]);
  if (files.error) throw files.error;
  if (links.error) throw links.error;
  const report: HandinDailyReport = { checked: 0, skipped: 0 };
  const byOrg = new Map<string, DueCheck[]>();
  const add = (orgId: string, check: DueCheck) =>
    byOrg.set(orgId, [...(byOrg.get(orgId) ?? []), check]);
  for (const file of files.data ?? []) {
    add(file.org_id, { fileId: file.file_id, driveFileId: file.drive_file_id, came: "added" });
  }
  for (const link of links.data ?? []) {
    add(link.org_id, { fileId: link.link_id, driveFileId: link.drive_id, came: "pasted" });
  }
  for (const [orgId, checks] of byOrg) {
    const part = await recordSeen(service, orgId, checks, now);
    report.checked += part.checked;
    report.skipped += part.skipped;
  }
  // Owner 18 Dec 2026: files ticked for redo still waiting to move into "Earlier versions" (a move
  // that failed on the task page) are moved again here; one task's failure never stops the rest.
  const { data: redo, error: redoError } = await service.rpc("handin_redo_due", { p_limit: 50 });
  if (redoError) throw redoError;
  for (const row of redo ?? []) {
    try {
      report.moved = (report.moved ?? 0) + (await moveRedoneFiles(row.task_id));
    } catch (caught) {
      captureException(caught);
    }
  }
  await putDueDamagedAway(service);
  return report;
}

/**
 * Damaged copies Drive didn't take to its trash when the good file came in, or when the file was left out.
 * Only the connected account's: the others can't be reached, and must not take their place.
 */
async function putDueDamagedAway(service: ReturnType<typeof createServiceSupabase>): Promise<void> {
  const { data: accounts, error: accountsError } = await service
    .from("drive_account")
    .select("google_sub")
    .eq("state", "connected");
  if (accountsError) throw accountsError;
  const { data: due, error } = await service
    .from("handin_files")
    .select(`${DAMAGED_COPIES}, cleanup`)
    .in("state", ["done", "left_out"])
    .in(
      "account_sub",
      (accounts ?? []).map((account) => account.google_sub),
    )
    .not("damaged_copies", "eq", "{}")
    .limit(50);
  if (error) throw error;
  for (const file of due ?? []) {
    try {
      await putDamagedAway(service, file);
      // Left out, and its own step is still owed: these copies went first, now the rest of it.
      if (file.cleanup === "cancel" || file.cleanup === "trash") await runCleanup(file.id);
    } catch (caught) {
      captureException(caught);
    }
  }
}
