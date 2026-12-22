/**
 * The words of a hand-in (WORKFLOWS §5C): what Approvals and the notices add after a version, Mark
 * done's wait rule, and what a left-out file is still owed in Drive. The files' own rows are `rows.ts`.
 */
import type { WaitingFor } from "./choices";

export type FileState = "uploading" | "done" | "failed" | "left_out" | "missing_in_drive";

/** "1 file", "1,240 files". */
export function filesWord(count: number): string {
  return count === 1 ? "1 file" : `${count.toLocaleString("en-IN")} files`;
}

/** What notifications and Approvals add after a version: "v2 · 14 files", or "" with none. */
export function handInTag(version: number, files: number): string {
  return files === 0 ? "" : `v${version} · ${filesWord(files)}`;
}

/**
 * Mark done waits while a file of the open version is still on its way (`handin_versions` `waiting`): whose
 * files, and what can be done. The database refuses with the same words.
 */
export function markDoneBlock(waiting: readonly WaitingFor[]): string | null {
  const files = waiting.reduce((sum, one) => sum + one.files, 0);
  if (files === 0) return null;
  // "You" first, then the others by name.
  const names = [...waiting]
    .filter((one) => one.files > 0)
    .sort((a, b) => Number(b.mine) - Number(a.mine))
    .map((one) => (one.mine ? "You" : one.name));
  const who =
    names.length > 2
      ? `${names.length} people are`
      : names.length === 2
        ? `${names[0]} and ${names[1]} are`
        : names[0] === "You"
          ? "You're"
          : `${names[0]} is`;
  return files === 1
    ? `${who} still uploading 1 file. Wait for it, or leave it out.`
    : `${who} still uploading ${files} files. Wait for them, or leave them out.`;
}

/** What a left-out file's row says of Drive: what is still owed there, or how the last step ended. */
export function leftOutNote(file: {
  cleanup: "cancel" | "trash" | "untrash" | null;
  cleanupFailed: boolean;
  checkDrive: boolean;
  trashedAt: string | null;
  gone: boolean;
}): string | null {
  const { cleanup, cleanupFailed, checkDrive, trashedAt } = file;
  if (file.gone) return "No longer in Drive, so it stays left out.";
  if (cleanup === "untrash") {
    return cleanupFailed ? "Drive didn't put it back yet." : "Putting it back…";
  }
  if (cleanup === null && cleanupFailed) {
    return checkDrive
      ? "Still left out. Check Drive: MaxOff couldn't find this file there, so it put nothing back."
      : "Drive didn't put it back.";
  }
  if (checkDrive) {
    return "Left out. Check Drive: MaxOff couldn't tell which file it was, so it moved nothing to the trash.";
  }
  if (cleanupFailed) {
    return cleanup === "cancel"
      ? "Drive didn't stop its upload yet."
      : "Drive didn't move it to the trash yet.";
  }
  return trashedAt ? "In Drive's trash, where it can be restored for 30 days." : null;
}
