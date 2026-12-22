import "server-only";

import { createServerSupabase } from "@/core/db/server";
import { readDriveEnv } from "@/core/drive/env";
import { driveItemUrl } from "@/core/drive/pasted-link";
import { decryptToken, encryptToken } from "@/core/drive/token-crypto";
import { AppError } from "@/core/errors";

import type { DriveLink, NotCopied } from "../domain/drive-links";

/**
 * Pasted Google Drive links (v5.5, WORKFLOWS §5D): what a member's tap does, each through its function in the
 * database (`drive_link_*`), and a link as `handin_versions` gives it. A link's resource key is sealed: with the
 * item's id it opens somebody's file, so neither is ever logged, and only those who may see the link get it.
 */

/** One pasted link of a version, as `app.drive_links_read` writes it. */
export type RawDriveLink = {
  id: string;
  name: string | null;
  drive_name: string | null;
  kind: DriveLink["kind"];
  state: DriveLink["state"];
  problem: DriveLink["problem"];
  state_before: DriveLink["stateBefore"];
  pasted_by: string;
  on_behalf_of: string | null;
  pasted_at: string;
  mine: boolean;
  started: boolean;
  done_at: string | null;
  stuck: boolean;
  resumes_at: string | null;
  files: number;
  folders: number;
  bytes: number;
  files_copied: number;
  bytes_copied: number;
  files_refused: number;
  folders_refused: number;
  can_list_not_copied: boolean;
  files_owned: number;
  not_open: number;
  files_late: number;
  bytes_late: number;
  fits: boolean | null;
  today: boolean | null;
  left_out_at: string | null;
  left_out_by: string | null;
  trashed_at: string | null;
  cleanup: DriveLink["cleanup"];
  cleanup_failed: boolean;
  gone: boolean;
  moved: boolean;
  missing: boolean;
  handed_in: boolean;
  redo: boolean;
  redone_in: number | null;
  moved_earlier: boolean;
  can_start: boolean;
  can_leave_out: boolean;
  can_put_back: boolean;
  can_retry: boolean;
  source_id: string | null;
  source_key: string | null;
  drive_id: string | null;
};

export async function toDriveLink(raw: RawDriveLink): Promise<DriveLink> {
  return {
    id: raw.id,
    name: raw.name,
    driveName: raw.drive_name,
    kind: raw.kind,
    state: raw.state,
    problem: raw.problem,
    stateBefore: raw.state_before,
    pastedBy: raw.pasted_by,
    onBehalfOf: raw.on_behalf_of,
    pastedAt: raw.pasted_at,
    mine: raw.mine,
    started: raw.started,
    doneAt: raw.done_at,
    stuck: raw.stuck,
    resumesAt: raw.resumes_at,
    files: raw.files,
    folders: raw.folders,
    bytes: Number(raw.bytes),
    filesCopied: raw.files_copied,
    bytesCopied: Number(raw.bytes_copied),
    filesRefused: raw.files_refused,
    foldersRefused: raw.folders_refused,
    canListNotCopied: raw.can_list_not_copied,
    filesOwned: raw.files_owned,
    notOpen: raw.not_open,
    filesLate: raw.files_late,
    bytesLate: Number(raw.bytes_late),
    fits: raw.fits,
    today: raw.today,
    leftOutAt: raw.left_out_at,
    leftOutBy: raw.left_out_by,
    trashedAt: raw.trashed_at,
    cleanup: raw.cleanup,
    cleanupFailed: raw.cleanup_failed,
    gone: raw.gone,
    moved: raw.moved,
    missing: raw.missing,
    handedIn: raw.handed_in,
    redo: raw.redo,
    redoneIn: raw.redone_in,
    movedEarlier: raw.moved_earlier,
    canStart: raw.can_start,
    canLeaveOut: raw.can_leave_out,
    canPutBack: raw.can_put_back,
    canRetry: raw.can_retry,
    url: raw.source_id
      ? driveItemUrl({
          id: raw.source_id,
          folder: raw.kind && raw.kind === "folder",
          resourceKey: await openKey(raw.source_key),
        })
      : null,
    driveId: raw.drive_id,
  };
}

/** Null too when it was sealed with another key: the link still opens for whoever may see it. */
async function openKey(sealed: string | null): Promise<string | null> {
  const env = readDriveEnv();
  if (!sealed || env.mode === "off") return null;
  return decryptToken(sealed, env.tokenKey).catch(() => null);
}

/** Pastes a link into the task's open version. Returns its row's id; it is looked at next. */
export async function pasteDriveLink(input: {
  taskId: string;
  item: { id: string; resourceKey: string | null };
  onBehalfOf: string | null;
}): Promise<string> {
  const env = readDriveEnv();
  // The database's words for the same: without the key nobody is offered to paste.
  if (env.mode === "off" || !env.apiKey) {
    throw new AppError(
      "INVALID_STATE",
      "Drive links can't be copied until the Owner reconnects Google Drive.",
    );
  }
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("drive_link_paste", {
    p_task_id: input.taskId,
    p_source_id: input.item.id,
    ...(input.item.resourceKey
      ? { p_source_key_sealed: await encryptToken(input.item.resourceKey, env.tokenKey) }
      : {}),
    ...(input.onBehalfOf ? { p_on_behalf_of: input.onBehalfOf } : {}),
  });
  if (error) throw error;
  return data;
}

/** What a tap on a link may do; each is refused by the database to anyone it isn't for. */
export type DriveLinkTap = "start" | "retry" | "left_out" | "put_back";

export async function tapDriveLink(
  tap: DriveLinkTap,
  {
    linkId,
    onBehalfOf,
    unstarted,
  }: { linkId: string; onBehalfOf: string | null; unstarted: boolean },
): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc(`drive_link_${tap}`, {
    p_link_id: linkId,
    ...(onBehalfOf ? { p_on_behalf_of: onBehalfOf } : {}),
    ...(tap === "left_out" && unstarted ? { p_unstarted: true } : {}),
  });
  if (error) throw error;
}

/** What of a link wasn't copied, the first 200, for whoever pasted it, the primary owner and the task's Admins. */
export async function readNotCopied(linkId: string): Promise<NotCopied[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("drive_link_not_copied", { p_link_id: linkId });
  if (error) throw error;
  return (data ?? []) as NotCopied[];
}
