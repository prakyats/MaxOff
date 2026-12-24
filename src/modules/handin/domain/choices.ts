/**
 * v5.5 "One Uploads place" (WORKFLOWS §5C.1; the owner's table, 22 Dec 2026): the ways a person may add
 * files to a task, one answer a way. The database decides (`app.upload_way`): the read and the writes
 * ask the same rule, so a screen never offers what would be refused.
 */
export type UploadWay = "files" | "link" | "drive";

export type UploadChoice = {
  /** Draw it. A way that can't be used is never drawn greyed. */
  shown: boolean;
  /**
   * Theirs, but not now (so `shown` is false): the task was marked done (`task_closed`), Google Drive isn't
   * connected (`drive_off`), or the version holds as many files as it can (`too_many`). Null while it
   * is shown, and for a way that isn't theirs at all: say nothing.
   */
  reason: "task_closed" | "drive_off" | "too_many" | null;
};

/** `link` is making the task's upload link, or copying the one it has. `drive` comes with pasted links. */
export type UploadChoices = Record<UploadWay, UploadChoice>;

export const NO_CHOICE: UploadChoice = { shown: false, reason: null };

/**
 * All the Crew are told of the upload link (owner, 22 Dec 2026: "only the number"): how many files came by
 * it for the version in view (removed ones not counted), and whether more are coming right now.
 */
export type ReceivedByLink = { files: number; more: boolean };

/** Whose uploads Mark done still waits for: files of the open version that moved in the last 15 minutes. */
export type WaitingFor = { memberId: string; name: string; files: number; mine: boolean };
