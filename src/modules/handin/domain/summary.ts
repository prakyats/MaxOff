/**
 * The words of a hand-in (WORKFLOWS §5C): what Approvals and the notices add after a version, Mark
 * done's wait rule, and what a left-out file is still owed in Drive. The files' own rows are `rows.ts`.
 */
import type { WaitingFor } from "./choices";

export type FileState = "uploading" | "done" | "failed" | "left_out" | "missing_in_drive";

const UNITS = ["B", "KB", "MB", "GB", "TB"] as const;

/** 1024-based, one decimal from MB up: "940 MB", "5.4 GB" (Drive's own way of counting). */
export function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  if (unit <= 1) return `${Math.round(value)} ${UNITS[unit]}`;
  return `${Number(value.toFixed(1))} ${UNITS[unit]}`;
}

/** "3.1 of 5.4 GB" when both share a unit, else "640 MB of 1.2 GB". */
export function sizeOf(done: number, total: number): string {
  const [number, unit] = formatSize(done).split(" ");
  const whole = formatSize(total);
  return unit === whole.split(" ")[1] ? `${number} of ${whole}` : `${number} ${unit} of ${whole}`;
}

/** "1 file", "1,240 files". */
export function filesWord(count: number): string {
  return count === 1 ? "1 file" : `${count.toLocaleString("en-IN")} files`;
}

/** What `versionSummary` says of a version nobody added a file to. */
export const NO_FILES = "no files";

/** "14 files · 6.1 GB"; "no files" for a version handed in without any. */
export function versionSummary(files: number, bytes: number): string {
  return files === 0 ? NO_FILES : `${filesWord(files)} · ${formatSize(bytes)}`;
}

/**
 * "14 files · 5.4 GB": what a version handed in, also what Drive no longer has; one that came after Mark done
 * is listed, never counted. Null for the Crew when none was added or pasted on the task: they aren't told
 * whether some came by the upload link, so "no files" may be wrong.
 */
export function handedInSummary(
  version: {
    files: readonly { link: unknown; handedIn: boolean; size: number }[];
    link: { files: number; bytes: number } | null;
    /** Its pasted Drive links: what was copied of them until Mark done counts. */
    driveLinks: readonly {
      state: string;
      filesCopied: number;
      filesLate: number;
      bytesCopied: number;
      bytesLate: number;
    }[];
  },
  reviewer: boolean,
): string | null {
  const added = version.files.filter((file) => file.link === null && file.handedIn);
  const pasted = version.driveLinks.filter((one) => one.state !== "left_out");
  if (!reviewer && added.length + pasted.length === 0) return null;
  return versionSummary(
    added.length +
      (version.link?.files ?? 0) +
      pasted.reduce((sum, one) => sum + one.filesCopied - one.filesLate, 0),
    added.reduce((sum, file) => sum + file.size, version.link?.bytes ?? 0) +
      pasted.reduce((sum, one) => sum + one.bytesCopied - one.bytesLate, 0),
  );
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
