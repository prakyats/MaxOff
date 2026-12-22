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
