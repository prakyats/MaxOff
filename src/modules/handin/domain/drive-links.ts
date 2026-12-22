/**
 * A pasted Google Drive link as the task page reads it (v5.5, WORKFLOWS §5D, DATA-MODEL §8c): what is behind it,
 * how far its copy is, and what the viewer may do with it now. The database decides every one of these.
 */
export type DriveLinkState =
  /** Being looked at, then counted. */
  | "checking"
  | "counting"
  /** Counted: waits for "The upload is finished, copy it". */
  | "ready"
  /** Being copied; the last copies being checked. */
  | "copying"
  | "verifying"
  /** Everything behind it is in; or everything but what can't be copied. */
  | "done"
  | "partly"
  /** Nobody can open it yet: looked at again every day for a week. */
  | "private"
  | "failed"
  /** The task was cancelled. */
  | "stopped"
  | "left_out";

/** Why it failed, or what it waits for (`busy`, `daily_limit`: Google; `arriving`: a file still changing). */
export type DriveLinkProblem =
  | "shortcut"
  | "copy_off"
  | "studio_owned"
  | "empty"
  | "too_many"
  | "too_big"
  | "no_room"
  | "still_private"
  | "account_changed"
  | "folder_removed"
  | "gave_up"
  | "busy"
  | "daily_limit"
  | "arriving";

export type DriveLink = {
  id: string;
  /** Its own name; null until a stranger could read it, so a closed link never says what it is. */
  name: string | null;
  /** Its name in the studio's Drive ("v2 - Day 1"), once the copy has a place. */
  driveName: string | null;
  kind: "folder" | "file" | "doc" | null;
  state: DriveLinkState;
  problem: DriveLinkProblem | null;
  /** What it was when it was left out. */
  stateBefore: DriveLinkState | null;
  pastedBy: string;
  onBehalfOf: string | null;
  pastedAt: string;
  mine: boolean;
  /** Somebody said the upload is finished: it is copied as soon as it can be. */
  started: boolean;
  doneAt: string | null;
  /** Nothing has moved for 30 minutes and nobody knows why: Mark done no longer waits for it. */
  stuck: boolean;
  /** When it carries on by itself. */
  resumesAt: string | null;
  /** What is behind it, files the studio owns already not counted; how much of that is in. While counting: found so far. */
  files: number;
  folders: number;
  bytes: number;
  filesCopied: number;
  bytesCopied: number;
  /** Not copied, each with a name and a reason (`driveLinkNotCopied`): files, and folders that aren't open. */
  filesRefused: number;
  /** How many of those are folders: they aren't in `files`, so what can be copied is `files - (filesRefused - foldersRefused)`. */
  foldersRefused: number;
  /** May the viewer ask which (`driveLinkNotCopied`)? Also after Mark done. */
  canListNotCopied: boolean;
  /** In the studio's Drive already. */
  filesOwned: number;
  /** Items in it that aren't open to anyone with the link: counted, never named. */
  notOpen: number;
  /** Copied after the version was handed in, and their size (part of `filesCopied` and `bytesCopied`). */
  filesLate: number;
  bytesLate: number;
  /** While `ready`: does what will be copied fit in the studio's Drive, and may Google copy it all today? Else null. */
  fits: boolean | null;
  today: boolean | null;
  leftOutAt: string | null;
  leftOutBy: string | null;
  trashedAt: string | null;
  /** A step in Drive owed after Leave out or Put back, and whether Drive refused it (Try again). */
  cleanup: "trash" | "untrash" | null;
  cleanupFailed: boolean;
  /** Left out, and no longer in Drive's trash: nothing to put back. */
  gone: boolean;
  /** Left out, but somebody had moved the copy elsewhere in Drive: MaxOff left it there. */
  moved: boolean;
  /** Its copy was removed in Drive. */
  missing: boolean;
  /** Part of what its version handed in, and there: only then can it be ticked to redo, as a file. */
  handedIn: boolean;
  /** Ticked for redo when changes were requested; the version it was redone in; moved yet. */
  redo: boolean;
  redoneIn: number | null;
  movedEarlier: boolean;
  /** Also while it is still counted, still private or its owner has copying off: it then starts by itself once it can. */
  canStart: boolean;
  canLeaveOut: boolean;
  canPutBack: boolean;
  /**
   * On one that is closed, stopped, failed, in part or stuck: also the Owner's and the task's Admins', always (owner,
   * 22 Dec 2026). After Mark done only a left-out copy Drive hasn't put in its trash yet.
   */
  canRetry: boolean;
  /** The pasted link again, for whoever pasted it, the Owner and the task's Admins; null for others. */
  url: string | null;
  /** The copy in the studio's Drive, for the Owner and the task's Admins only. */
  driveId: string | null;
};

/**
 * Would Mark done be late now? With a pasted link in the version it is judged by when the version was all there
 * (`HandinRead.judgedAt`), never by how long Google took to copy it; otherwise by the clock.
 */
export function lateNow(task: { dueAt: string; judgedAt: string | null }, now: Date): boolean {
  const at = task.judgedAt ? Math.min(Date.parse(task.judgedAt), now.getTime()) : now.getTime();
  return at > Date.parse(task.dueAt);
}

/** A file or folder behind a link that wasn't copied, and why. */
export type NotCopied = {
  name: string;
  /** The folders it is in, inside the pasted one ("" at its top). */
  path: string;
  kind: "folder" | "file" | "doc" | "shortcut";
  reason:
    | "copy_off"
    | "too_big"
    | "shortcut"
    | "cannot_list"
    | "no_access"
    | "gone"
    | "refused"
    | "folder_limit"
    | "changing"
    | "gave_up";
};
