/**
 * The upload link on a task's Uploads card, in its panel and on a sender's sheet, in words (v4.5,
 * WORKFLOWS §5B.3, §5B.5; one Uploads place since v5.5). Pure: the screens and their tests read the
 * same lines. Names are text only (plan D2): nothing here builds markup.
 */
import { splitName } from "@/core/lib/name-parts";
import { sizeWords } from "@/core/lib/size-words";
import { clockWords, dayClockWords, dayKeyWords } from "@/core/time/clock-words";
import { spanWords } from "@/core/time/span";

import type {
  StopReason,
  UploadCard,
  UploadCardUploader,
  UploaderSheet,
  UploaderSheetFile,
} from "./card";

/** The tones a chip may take (DESIGN §4): never red for anything but a real problem. */
export type ChipTone = "info" | "success" | "attention" | "danger" | "neutral";
export type Chip = { label: string; tone: ChipTone };

/** "5.4 GB"; "3.1 of 5.4 GB" when both share a unit, else "640 MB of 1.2 GB". */
export function bytesOf(done: number, total: number): string {
  const a = sizeWords(done);
  const b = sizeWords(total);
  const unitA = a.split(" ")[1];
  const unitB = b.split(" ")[1];
  return unitA === unitB ? `${a.split(" ")[0]} of ${b}` : `${a} of ${b}`;
}

/** "just now", "18 min ago", then the time today ("2:14 pm"), else "18 Nov, 2:14 pm". */
export function activityWords(at: string, now: Date): string {
  const ms = now.getTime() - Date.parse(at);
  if (!Number.isFinite(ms) || ms < 60_000) return "just now";
  if (ms < 60 * 60_000) return `${spanWords(ms)} ago`;
  return whenWords(at, now);
}

/** The time today ("2:14 pm"), else the day and time ("18 Nov, 2:14 pm"), in IST. */
export function whenWords(at: string, now: Date): string {
  const when = new Date(at);
  return dayKeyWords(when) === dayKeyWords(now) ? clockWords(when) : dayClockWords(when);
}

/** "118 removed in Drive", or null for none (v4.5.1 F2). */
function removedWords(n: number): string | null {
  return n > 0 ? `${n} removed in Drive` : null;
}

/** The files the server knows of. */
function knownOf(u: UploadCardUploader): number {
  return (
    u.filesDone +
    u.filesUploading +
    u.filesNotFinished +
    u.filesHeld +
    u.filesFailed +
    u.filesRemoved
  );
}

/** The uploader's whole batch: the files known, or more when the page declared more (F2). */
function filesOf(u: UploadCardUploader): number {
  return Math.max(knownOf(u), u.declaredFiles ?? 0);
}

/**
 * The batch without the files removed in Drive (v4.5.1 F2): those are not received and not to
 * come, so "118 of 118 done · 118 removed in Drive", never "236 of 236".
 */
function receivableOf(u: UploadCardUploader): number {
  return Math.max(filesOf(u) - u.filesRemoved, 0);
}

/** Files the page declared that have not reached the server yet. */
function notStartedOf(u: UploadCardUploader): number {
  return Math.max(0, (u.declaredFiles ?? 0) - knownOf(u));
}

/**
 * The row's bytes and its bar (owner's walk W3). While some of the batch has not started, the
 * server knows only the started files' sizes, so "769 KB of 2.1 MB" next to "3 of 41 done" would
 * read nearly finished: the line says what has arrived ("769 KB so far") and the bar follows the
 * files. Once every file has started: "1.8 of 2.1 MB", the bar by bytes.
 */
export function uploaderProgress(
  u: UploadCardUploader,
  linkOpen = true,
): { line: string; done: number; total: number } {
  // Some of the batch never reached the server (still to send, or never sent on a closed link):
  // its sizes are unknown, so bytes say what arrived and the bar follows the files (W3).
  if (notStartedOf(u) > 0) {
    return {
      line: `${sizeWords(u.bytesDone)} ${linkOpen ? "so far" : "received"}`,
      done: u.filesDone,
      total: Math.max(receivableOf(u), 1),
    };
  }
  return {
    line: bytesOf(u.bytesDone, u.bytesTotal),
    done: u.bytesDone,
    total: Math.max(u.bytesTotal, 1),
  };
}

/** Nothing has moved from this sender for this long: they went away (the database's own rule). */
const GONE_MS = 15 * 60_000;

/** What of a sender's batch is not in: on its way, stopped, or never started. */
function missingOf(u: UploadCardUploader): number {
  return u.filesUploading + u.filesNotFinished + notStartedOf(u);
}

export type SenderWord = {
  word: string;
  /** `held` waits for room in the studio's Drive: only the Owner can make some. */
  kind: "coming" | "stuck" | "held" | "failed" | "missing";
};

/**
 * One sender on the task's calm Uploads card (v5.5): a word only while something of theirs isn't in,
 * null once it all is. Their counts and times are one tap in (`uploaderFilesLine`).
 */
export function senderWord(u: UploadCardUploader, now: Date, linkOpen: boolean): SenderWord | null {
  const missing = missingOf(u);
  if (!linkOpen) return missing > 0 ? { word: `${missing} not sent`, kind: "missing" } : null;
  if (u.filesHeld > 0) return { word: "Waiting for space", kind: "held" };
  const quiet = now.getTime() - Date.parse(u.lastActivityAt) >= GONE_MS;
  if (u.stuckSince || (missing > 0 && u.filesUploading === 0 && quiet))
    return { word: "Stuck", kind: "stuck" };
  if (missing > 0) return { word: "Uploading", kind: "coming" };
  return u.filesFailed > 0 ? { word: `${u.filesFailed} failed`, kind: "failed" } : null;
}

/** How many senders a card names; the rest are one tap in. */
export const FIRST_SENDERS = 5;

/**
 * The senders a card names: the first five, always counting in whoever has something wrong. Their order
 * never changes, so nothing moves under a thumb. `rest` says what is so among the others.
 */
export function firstSenders(
  senders: readonly UploadCardUploader[],
  now: Date,
  linkOpen: boolean,
): {
  shown: UploadCardUploader[];
  rest: { people: number; words: string | null; wrong: boolean } | null;
} {
  // One row more costs what "1 more" would.
  if (senders.length <= FIRST_SENDERS + 1) return { shown: [...senders], rest: null };
  const kindOf = (u: UploadCardUploader) => senderWord(u, now, linkOpen && u.currentLink)?.kind;
  const isWrong = (u: UploadCardUploader) => kindOf(u) === "stuck" || kindOf(u) === "failed";
  const chosen = new Set(senders.filter(isWrong).slice(0, FIRST_SENDERS));
  for (const sender of senders) {
    if (chosen.size >= FIRST_SENDERS) break;
    chosen.add(sender);
  }
  const others = senders.filter((sender) => !chosen.has(sender));
  const wrong = others.filter(isWrong).length;
  const coming = others.filter((sender) => kindOf(sender) === "coming").length;
  return {
    shown: senders.filter((sender) => chosen.has(sender)),
    rest: {
      people: others.length,
      words: wrong > 0 ? `${wrong} didn't finish` : coming > 0 ? `${coming} uploading` : null,
      wrong: wrong > 0,
    },
  };
}

/**
 * A sender in full, in one line of the panel: "6 of 9 files · 12.8 of 19.2 GB · 5 min ago", and
 * "24 files · 38.6 GB · said \"I'm done\" 4:49 pm" once everything is in. What is wrong, or left out,
 * comes before the time.
 */
export function senderFacts(u: UploadCardUploader, now: Date, linkOpen: boolean): string {
  const total = receivableOf(u);
  const missing = missingOf(u);
  const word = senderWord(u, now, linkOpen);
  const parts: string[] = [];
  if (total > 0 && u.filesDone >= total) {
    parts.push(u.filesDone === 1 ? "1 file" : `${u.filesDone} files`, sizeWords(u.bytesDone));
  } else if (total > 0) {
    parts.push(`${u.filesDone} of ${total} files`, uploaderProgress(u, linkOpen).line);
  }
  if (!linkOpen && missing > 0) parts.push(`${missing} not sent`);
  if (u.filesHeld > 0) parts.push(`${u.filesHeld} waiting for space`);
  if (u.filesFailed > 0) parts.push(`${u.filesFailed} failed`);
  const removed = removedWords(u.filesRemoved);
  if (removed) parts.push(removed);
  if (u.hiddenSkipped > 0) {
    parts.push(`${u.hiddenSkipped} hidden ${u.hiddenSkipped === 1 ? "file" : "files"} skipped`);
  }
  if (word?.kind === "stuck") {
    parts.push(`stuck ${spanWords(now.getTime() - Date.parse(u.stuckSince ?? u.lastActivityAt))}`);
  } else if (u.saidDoneAt && missing === 0) {
    parts.push(`said "I'm done" ${activityWords(u.saidDoneAt, now)}`);
  } else {
    parts.push(activityWords(u.lastActivityAt, now));
  }
  return parts.join(" · ");
}

/** Every sender on the open link has finished: said so, or gone quiet with everything in. */
export function everyoneSent(card: UploadCard): boolean {
  if (card.state !== "active" && card.state !== "looks_finished") return false;
  const senders = card.uploaders.filter((u) => u.currentLink);
  return (
    senders.some((u) => u.filesDone > 0) &&
    senders.every(
      (u) => (u.saidDoneAt !== null || u.looksFinished) && missingOf(u) === 0 && u.filesHeld === 0,
    )
  );
}

const STOP_WORDS: Record<StopReason, string> = {
  stopped: "Stopped",
  files_received: "Closed",
  task_done: "Stopped when the task was marked done",
  task_cancelled: "Stopped when the task was cancelled",
  renewed: "Replaced by a new link",
};

/** "Closed by Asha, 18 Nov, 5:40 pm. The link no longer works." */
export function stoppedLine(card: UploadCard, viewerName: string | null): string | null {
  const link = card.link;
  if (!link || !link.stoppedAt) return null;
  const reason = link.stopReason ?? "stopped";
  const by = link.stopReason === "files_received" ? link.filesReceivedByName : link.stoppedByName;
  const who =
    reason === "task_done" || reason === "task_cancelled" || !by
      ? ""
      : ` by ${viewerName !== null && by === viewerName ? "you" : by}`;
  return `${STOP_WORDS[reason]}${who}, ${dayClockWords(new Date(link.stoppedAt))}. The link no longer works.`;
}

/** A Drive file, opened in Google's own pages (plan D1: MaxOff never serves a file). */
export function driveFileUrl(fileId: string): string {
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view`;
}

/** Plan D3 (Q13): programs and web pages, by their last extension. */
const RISKY = new Set(
  [
    "exe msi bat cmd com scr ps1 vbs js jar apk dmg pkg lnk html htm svg xhtml hta",
    // Archives can hide any of the above (owner walk, 10 Dec 2026).
    "zip rar 7z tar gz tgz bz2 xz cab iso",
  ]
    .join(" ")
    .split(" "),
);
/** Ordinary media and document endings: one of these before another ending is a double name. */
const COMMON = new Set(
  "mp4 mov m4v avi mkv mts mxf jpg jpeg png heic heif gif webp tif tiff raw cr2 cr3 nef arw dng wav mp3 aac m4a pdf doc docx xls xlsx ppt pptx txt".split(
    " ",
  ),
);

/**
 * "Check before opening" (grey): a program, a web page or an archive, or a double name like
 * `.mp4.exe`.
 */
export function checkBeforeOpening(name: string): boolean {
  const parts = name.toLowerCase().split(".");
  if (parts.length < 2) return false;
  const last = parts[parts.length - 1] ?? "";
  if (RISKY.has(last)) return true;
  const before = parts.length >= 3 ? (parts[parts.length - 2] ?? "") : "";
  return before !== "" && COMMON.has(before) && before !== last;
}

/** The short tag in a file's icon: its last extension, up to four letters ("MOV", "HEIC"). */
export function fileTag(name: string): string {
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1) : "";
  return ext.length > 0 && ext.length <= 4 ? ext.toUpperCase() : "FILE";
}

const FAILED_WORDS: Record<string, string> = {
  damaged: "Damaged on the way",
  size_mismatch: "The size in Drive didn't match",
  wrong_folder: "Arrived in the wrong folder",
  unreadable: "The uploader's device couldn't read it",
};

/** A file's chip on the sheet (WORKFLOWS §5B.2 "In MaxOff a file row is…"). */
export function fileChip(file: UploaderSheetFile): Chip {
  switch (file.state) {
    case "done":
      return { label: "Done", tone: "success" };
    case "missing_in_drive":
      return { label: "Removed in Drive", tone: "neutral" };
    case "uploading":
      return { label: "Uploading", tone: "info" };
    case "held":
      return { label: "Held", tone: "neutral" };
    case "failed":
      return { label: "Failed", tone: "danger" };
  }
}

/** The line under a file's name: its size and time, or how far it got. */
const NO_BREAK_SPACE = String.fromCharCode(160);

/** "7:15 am" never splits across two lines on a phone (release review, 26 Nov). */
function keepTimeTogether(text: string): string {
  return text.replace(/ (am|pm)\b/g, `${NO_BREAK_SPACE}$1`);
}

export function fileLine(file: UploaderSheetFile, now: Date): string {
  switch (file.state) {
    case "done":
    case "missing_in_drive":
      return file.doneAt
        ? `${sizeWords(file.sizeBytes)} · ${keepTimeTogether(whenWords(file.doneAt, now))}`
        : sizeWords(file.sizeBytes);
    case "uploading": {
      const sent = Math.max(file.bytesAtGoogle, file.bytesReported);
      return bytesOf(sent, file.sizeBytes);
    }
    case "held":
      return `${sizeWords(file.sizeBytes)} · waiting for space in the studio's Drive`;
    case "failed": {
      const words = file.failedReason ? FAILED_WORDS[file.failedReason] : undefined;
      const sent = Math.max(file.bytesAtGoogle, file.bytesReported);
      return words ?? (sent > 0 ? `Failed at ${sizeWords(sent)}` : "Failed before it started");
    }
  }
}

/** The quieter notes a file may carry, each one line. */
export function fileNotes(file: UploaderSheetFile): string[] {
  const notes: string[] = [];
  if (file.afterStop) notes.push("Arrived after the link stopped");
  if (file.state === "done" && file.checkKind === "size_only") notes.push("Checked by size only");
  if (!file.inCurrentAccount && file.driveFileId)
    notes.push("In the studio's previous Google account");
  return notes;
}

/** "First file 1:02 pm · phone · Android. Name typed by the uploader, not checked." */
export function uploaderLine(sheet: UploaderSheet, now: Date): string {
  const u = sheet.uploader;
  const first = u.firstFileAt ? `First file ${whenWords(u.firstFileAt, now)}` : "No file yet";
  const device = u.deviceLabel ? ` · ${u.deviceLabel}` : "";
  return `${first}${device}. Name typed by the uploader, not checked.`;
}

/** The card re-reads itself only while something is uploading (WORKFLOWS §5B.3, §10a exception). */
export function cardIsMoving(card: UploadCard): boolean {
  return card.uploading > 0 || card.uploaders.some((u) => u.filesUploading > 0);
}

/** How often the card re-reads itself while something moves. */
export const CARD_POLL_MS = 5000;

/**
 * A file name split for one line (`splitName`; walk, 10 Dec 2026: long names broke mid-word, "…25f /
 * ps.mp4"). Null for a short name and for one "Check before opening" flags, which is never cut (plan
 * D2, D3) and wraps instead.
 */
export function nameParts(name: string, tail = 12): { head: string; tail: string } | null {
  return checkBeforeOpening(name) ? null : splitName(name, tail);
}

const BROWSERS: ReadonlyArray<[RegExp, string]> = [
  [/\bEdg(?:e|A|iOS)?\//, "Edge"],
  [/\bOPR\/|\bOpera\b/, "Opera"],
  [/\bSamsungBrowser\//, "Samsung Internet"],
  [/\bFirefox\/|\bFxiOS\//, "Firefox"],
  [/\bCriOS\/|\bChrome\//, "Chrome"],
  [/\bSafari\//, "Safari"],
];
const SYSTEMS: ReadonlyArray<[RegExp, string]> = [
  [/\biPhone\b/, "iPhone"],
  [/\biPad\b/, "iPad"],
  [/\bAndroid\b/, "Android"],
  [/\bWindows\b/, "Windows"],
  [/\bCrOS\b/, "ChromeOS"],
  [/\bMac OS X\b|\bMacintosh\b/, "Mac"],
  [/\bLinux\b/, "Linux"],
];

/** A browser's own description, in words (walk, 10 Dec 2026): "Chrome on Windows", "Safari on iPhone". */
export function browserWords(userAgent: string): string {
  const browser = BROWSERS.find(([pattern]) => pattern.test(userAgent))?.[1];
  const system = SYSTEMS.find(([pattern]) => pattern.test(userAgent))?.[1];
  if (browser && system) return `${browser} on ${system}`;
  return browser ?? system ?? "Unknown browser";
}

/**
 * The sheet's rows (v4.5.1 G3): the files Drive still has (or that are still coming) first, and
 * the ones removed in Drive apart, behind "118 removed in Drive", so a folder sent again after a
 * bin does not read as 236 rows for 118 files. Their history stays; only the order changes.
 */
export function sheetGroups<T extends { state: string }>(
  files: readonly T[],
): { current: T[]; removed: T[] } {
  const current: T[] = [];
  const removed: T[] = [];
  for (const file of files) (file.state === "missing_in_drive" ? removed : current).push(file);
  return { current, removed };
}

/** The removed group's toggle: "118 removed in Drive". */
export function removedGroupWords(n: number): string {
  return `${n} removed in Drive`;
}
