/**
 * The uploader's page in words (v4.5, WORKFLOWS §5B.2; the approved sample §2, §3, §4): what each
 * file's row says, the overall line, the banners, and how a server answer becomes the engine's.
 * Pure: the page (`components/upload-page.tsx`) and its tests read the same lines. Names are text
 * only (plan D2). Nothing here knows the token or the device key.
 */
import { sizeWords } from "@/core/lib/size-words";
import type { ItemState, OpenedSession, SessionRefusal } from "@/core/upload";

import type { DoneAnswer, StartAnswer, UploaderOwnFile, WaitReason } from "../domain/api";
import { fileTag } from "../domain/card-view";

/** A file the person chose, before and after Upload. */
export type PageFile = {
  key: string;
  name: string;
  relativePath: string;
  size: number;
  /** Not yet handed to the engine: the "ready" list (screen C), where ✕ takes it out. */
  queued: boolean;
  /** The engine's state, once it has the file. */
  engine: ItemState | null;
  /** The server's verdict on a finished file (Done means Google's own answer, F1). */
  verdict: DoneAnswer | null;
  /** Held for space or waiting for a limit: asked again by itself (screens N, O, Q, R). */
  waiting: "no_space" | WaitReason | "retrying" | null;
  /** The link stopped before this file started (screen M). */
  notSent: boolean;
  /** Google has it, but MaxOff has been checking it for minutes (review 1, M4). */
  checkingLong?: boolean;
};

export type RowTone = "neutral" | "info" | "success" | "danger";
export type Row = {
  label: string;
  tone: RowTone;
  /** The line under the name. */
  line: string;
  /** A failed file Retry can carry on. */
  retry: boolean;
  /** Counts as finished for the overall line. */
  finished: boolean;
  /**
   * This file can never be sent as it is (empty, refused, unreadable, refused by Google): it never
   * holds back "All received" (review 1, M2) and can be taken out of the list.
   */
  dead?: boolean;
};

const pct = (sent: number, total: number) =>
  total > 0 ? Math.min(100, Math.floor((sent / total) * 100)) : 100;

/** "410 MB of 980 MB · 42%", or "1.2 of 5.4 GB · 22%" when both share a unit. */
export function progressWords(sent: number, total: number): string {
  const a = sizeWords(sent);
  const b = sizeWords(total);
  const both = a.split(" ")[1] === b.split(" ")[1] ? `${a.split(" ")[0]} of ${b}` : `${a} of ${b}`;
  return `${both} · ${pct(sent, total)}%`;
}

const FAILED_WORDS: Record<string, string> = {
  damaged: "Failed: damaged on the way. Send it again.",
  size_mismatch: "Google received a different size. Send it again.",
  wrong_folder: "It reached the wrong folder. Send it again.",
};

/** Why a file waits, in its row (review 1, S8: each reason in its own words). */
const WAITING_WORDS: Record<Exclude<PageFile["waiting"], null | "no_space">, string> = {
  busy: "waiting its turn, starts by itself",
  too_many: "the link's limit for now, starts by itself",
  daily_limit: "Google's daily limit, starts by itself",
  drive_unavailable: "the studio's Drive is away, starts by itself",
  retrying: "couldn't reach the studio, trying again",
};

/** What a file's row says (sample §2 "Statuses", §3). */
export function rowOf(file: PageFile): Row {
  const size = sizeWords(file.size);
  if (file.notSent) {
    return {
      label: "Not sent",
      tone: "neutral",
      line: `${size} · the link was stopped`,
      retry: false,
      finished: true,
    };
  }
  if (file.verdict?.state === "done") {
    return { label: "Done", tone: "success", line: size, retry: false, finished: true };
  }
  if (file.verdict?.state === "failed") {
    return {
      label: "Failed",
      tone: "danger",
      line: FAILED_WORDS[file.verdict.reason] ?? "Failed. Send it again.",
      retry: true,
      finished: false,
    };
  }
  if (file.waiting === "no_space") {
    return {
      label: "Held",
      tone: "neutral",
      line: `${size} · doesn't fit right now, tried again every minute`,
      retry: false,
      finished: false,
    };
  }
  if (file.waiting) {
    return {
      label: "Waiting",
      tone: "neutral",
      line: `${size} · ${WAITING_WORDS[file.waiting]}`,
      retry: false,
      finished: false,
    };
  }
  const engine = file.engine;
  if (!engine)
    return { label: "Waiting", tone: "neutral", line: size, retry: false, finished: false };
  switch (engine.state) {
    case "waiting":
      return { label: "Waiting", tone: "neutral", line: size, retry: false, finished: false };
    case "uploading": {
      // Bytes on their way count on the row and in the page's total alike (review 3, BS3; v4.5.1
      // G1), so a one-chunk file moves before Google's answer; only the time left stays on
      // confirmed bytes. Every byte sent and Google not answered yet: "Finishing…", not 100 %.
      const going = goingOf(engine);
      if (going >= engine.total && engine.total > 0) {
        return { label: "Finishing…", tone: "info", line: size, retry: false, finished: false };
      }
      return {
        label: "Uploading",
        tone: "info",
        line: progressWords(going, engine.total),
        retry: false,
        finished: false,
      };
    }
    case "paused":
      return {
        label: "Paused",
        tone: "neutral",
        line: `${progressWords(engine.sent, engine.total).split(" · ")[0]} · ${
          engine.why === "offline" ? "waiting for connection" : "paused"
        }`,
        retry: false,
        finished: false,
      };
    case "done":
      // Google has the bytes; MaxOff is checking its answer (F1): finishing (v4.5.1 G1).
      return {
        label: "Finishing…",
        tone: "info",
        line: file.checkingLong
          ? `${size} · still checking… reload this page if this stays`
          : `${size} · checking`,
        retry: false,
        finished: false,
      };
    case "failed": {
      const unreadable = engine.reason.startsWith("unreadable");
      const retry = engine.canRetry && !unreadable;
      return {
        label: retry ? "Failed" : "Can't send",
        tone: retry ? "danger" : "neutral",
        line: unreadable
          ? "Couldn't read this file. It may still be copying from the camera card, or it was moved. Choose it again."
          : retry
            ? "Stopped before the end. We tried several times."
            : "Google refused this file.",
        retry,
        finished: !retry,
        dead: !retry,
      };
    }
    case "refused":
      return refusedRow(engine.refused, size);
  }
}

function refusedRow(refused: SessionRefusal["refused"], size: string): Row {
  switch (refused) {
    case "already_sent":
      return {
        label: "Already sent",
        tone: "neutral",
        line: "Already received from you",
        retry: false,
        finished: true,
      };
    case "stopped":
      return {
        label: "Not sent",
        tone: "neutral",
        line: `${size} · the link was stopped`,
        retry: false,
        finished: true,
      };
    case "empty":
      return {
        label: "Can't send",
        tone: "neutral",
        line: "This file is empty.",
        retry: false,
        finished: true,
        dead: true,
      };
    default:
      return {
        label: "Can't send",
        tone: "neutral",
        line: "This file can't be sent.",
        retry: false,
        finished: true,
        dead: true,
      };
  }
}

/** Rows in progress at the top, then waiting, then the rest (the sample's D). */
export function rowOrder(file: PageFile): number {
  const row = rowOf(file);
  if (row.tone === "info") return 0;
  if (row.tone === "danger" && row.retry) return 1;
  if (row.dead) return 4;
  if (!row.finished) return 2;
  return 3;
}

/** Bytes Google holds for a file, as far as the page knows. */
/** The bytes of a file on their way or confirmed (what its row shows). */
function goingOf(engine: { sent: number; inFlight?: number; total: number }): number {
  return Math.min(engine.total, engine.sent + (engine.inFlight ?? 0));
}

/**
 * A file's bytes as its row shows them, sent or on their way (v4.5.1 G1: the header read "24 of
 * 75.7 MB" beside a row at "43.9 of 75.7 MB"), so the page's total is always the sum of its rows.
 */
export function sentOf(file: PageFile): number {
  if (file.verdict?.state === "done" || rowOf(file).label === "Already sent") return file.size;
  const engine = file.engine;
  if (!engine) return 0;
  if (engine.state === "uploading") return goingOf(engine);
  if (engine.state === "paused") return engine.sent;
  if (engine.state === "done") return file.size;
  return 0;
}

/** Bytes Google confirmed, for the time left only (a chunk on its way can still fail). */
export function confirmedOf(file: PageFile): number {
  const engine = file.engine;
  if (engine?.state === "uploading") return engine.sent;
  return sentOf(file);
}

export type Overall = {
  done: number;
  total: number;
  failed: number;
  /** Files that can never be sent as they are (review 1, M2): never block "All received". */
  unsendable: number;
  /** Bytes sent or on their way: the sum of the rows (G1). */
  sent: number;
  /** Bytes Google confirmed: what the time left is worked out from. */
  confirmed: number;
  bytes: number;
  /** Everything handed over is finished (done, already sent, or not sendable). */
  allFinished: boolean;
  /** Anything is still moving (uploading, waiting, held). */
  moving: boolean;
  /** A file is held for space (H2, owner's walk): no time left can be told while it waits. */
  anyHeld: boolean;
  /** Files skipped as already received (Drive confirmed the copy), and their bytes. */
  skipped: number;
  skippedBytes: number;
};

export function overallOf(files: readonly PageFile[]): Overall {
  const started = files.filter((file) => !file.queued);
  let done = 0;
  let failed = 0;
  let unsendable = 0;
  let moving = false;
  let held = 0;
  let skipped = 0;
  let skippedBytes = 0;
  for (const file of started) {
    const row = rowOf(file);
    if (row.label === "Done" || row.label === "Already sent") done += 1;
    if (row.label === "Already sent") {
      skipped += 1;
      skippedBytes += file.size;
    } else if (row.dead) unsendable += 1;
    else if (row.tone === "danger") failed += 1;
    if (!row.finished && !(row.tone === "danger")) {
      moving = true;
      if (file.waiting === "no_space") held += 1;
    }
  }
  return {
    done,
    total: started.length,
    failed,
    unsendable,
    sent: started.reduce((n, file) => n + sentOf(file), 0),
    confirmed: started.reduce((n, file) => n + confirmedOf(file), 0),
    bytes: started.reduce((n, file) => n + file.size, 0),
    allFinished: started.length > 0 && started.every((file) => rowOf(file).finished),
    moving,
    anyHeld: held > 0,
    skipped,
    skippedBytes,
  };
}

/**
 * The finished screen's title, honest about skips (owner's re-check walk: 215 skipped files read
 * "All 217 files received · 717 MB sent"): "All 9 files received" when every file was sent now,
 * else "2 sent · 215 already received earlier".
 */
export function receivedTitle(overall: Overall): string {
  const files = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;
  const handled = overall.total - overall.unsendable;
  // "All" only for more than one (v4.5.1 G2: "All 1 file received").
  const all = (n: number) => (n === 1 ? files(n) : `All ${files(n)}`);
  if (overall.skipped === 0) return `${all(handled)} received`;
  const sent = handled - overall.skipped;
  if (sent === 0) return `${all(overall.skipped)} already received earlier`;
  return `${sent} sent · ${overall.skipped} already received earlier`;
}

/** "717 MB sent to the studio", or "2.1 MB sent now · 715 MB already there". */
export function receivedSizes(overall: Overall): string {
  if (overall.skipped === 0) return `${sizeWords(overall.bytes)} sent to the studio`;
  const sentBytes = overall.bytes - overall.skippedBytes;
  return `${sizeWords(sentBytes)} sent now · ${sizeWords(overall.skippedBytes)} already with the studio`;
}

/** "8 of 12 done · 1 failed" */
export function overallTitle(overall: Overall): string {
  const failed = overall.failed > 0 ? ` · ${overall.failed} failed` : "";
  const dead = overall.unsendable > 0 ? ` · ${overall.unsendable} can't be sent` : "";
  return `${overall.done} of ${overall.total} done${failed}${dead}`;
}

/** "3.1 GB of 5.4 GB · about 6 min left", "· paused" while offline. */
export function overallLine(
  overall: Overall,
  input: { offline: boolean; secondsLeft: number | null },
): string {
  const a = sizeWords(overall.sent);
  const b = sizeWords(overall.bytes);
  const both = a.split(" ")[1] === b.split(" ")[1] ? `${a.split(" ")[0]} of ${b}` : `${a} of ${b}`;
  if (input.offline) return `${both} · paused`;
  if (!overall.moving) return both;
  // H2 (owner's re-check walk: it grew from 2 h to 14 h): while a file waits for room in the Drive,
  // no time can be told.
  if (overall.anyHeld) return `${both} · waiting for space`;
  return `${both}${etaWords(input.secondsLeft)}`;
}

/** Files under this are "small": per-file overhead, not bytes, sets their pace (walk fix F1). */
export const SMALL_FILE_BYTES = 8 * 1024 * 1024;

/**
 * Seconds left: from the bytes still to send at the recent bytes per second, or, when what is left
 * is mostly small files, from the files still to send at the recent files per second (the owner's
 * 757 small files read "about 2.1 h left" by bytes). Null while the pace isn't known yet.
 */
export function secondsLeft(
  overall: Overall,
  bytesPerSecond: number | null,
  filesPerSecond: number | null,
): number | null {
  const bytesLeft = overall.bytes - overall.confirmed;
  const filesLeft = overall.total - overall.done - overall.failed;
  if (bytesLeft <= 0 || filesLeft <= 0) return null;
  if (bytesLeft / filesLeft < SMALL_FILE_BYTES) {
    return filesPerSecond && filesPerSecond > 0 ? filesLeft / filesPerSecond : null;
  }
  return bytesPerSecond && bytesPerSecond > 0 ? bytesLeft / bytesPerSecond : null;
}

/**
 * " · about 6 min left", or nothing while the time isn't known yet. Coarse on purpose (owner walk,
 * 10 Dec 2026): minutes under 10, then fives, then "about an hour", then whole hours.
 */
export function etaWords(seconds: number | null): string {
  if (seconds === null || seconds <= 0) return "";
  if (seconds < 60) return " · less than a minute left";
  const minutes = Math.round(seconds / 60);
  if (minutes < 10) return ` · about ${minutes} min left`;
  if (minutes < 55) return ` · about ${Math.round(minutes / 5) * 5} min left`;
  if (minutes < 90) return " · about an hour left";
  return ` · about ${Math.round(minutes / 60)} h left`;
}

/** The time-left estimate between samples (walk fix F1; see `etaStep`). */
export type EtaState = {
  /** When the first file had finished (sampling starts there; owner's walk W2), or null. */
  firstAt: number | null;
  /** Files done, and bytes sent, at that moment. */
  firstDone: number;
  firstSent: number;
  lastAt: number | null;
  lastSent: number;
  lastDone: number;
  /** Smoothed rates (an average over about a minute): bytes and files per second. */
  bytesRate: number | null;
  filesRate: number | null;
  /** The seconds left on screen, or null (too early, or not known). */
  shown: number | null;
  /** Since when a far different estimate has held (ms), or null. */
  offSince: number | null;
};

export const ETA_START: EtaState = {
  firstAt: null,
  firstDone: 0,
  firstSent: 0,
  lastAt: null,
  lastSent: 0,
  lastDone: 0,
  bytesRate: null,
  filesRate: null,
  shown: null,
  offSince: null,
};

/**
 * No estimate before this much sampling (or before `ETA_WARMUP_FILES` more files have finished);
 * an average over about this long; a jump held this long.
 */
export const ETA_WARMUP_MS = 15_000;
export const ETA_WARMUP_FILES = 3;
export const ETA_SMOOTH_S = 60;
export const ETA_HOLD_MS = 30_000;

/**
 * One sample (every 2 s) into the estimate (owner walk, 10 Dec 2026: it swung from 32 min to 6.9 h
 * and back). The rates are exponentially weighted over about a minute; nothing is shown for the
 * first 15 s; and an estimate more than twice or less than half the one on screen replaces it only
 * once it has held for 30 s (meanwhile the one on screen counts down).
 *
 * Sampling starts when the first file has finished (owner's walk W2: the seconds before it, the
 * folders being made and the first session opening, seeded a near-zero rate and read "9 min" for a
 * 53 s job): the rates then start from real progress, and nothing is shown before.
 */
export function etaStep(
  state: EtaState,
  sample: { at: number; sent: number; done: number; overall: Overall },
): EtaState {
  if (state.lastAt === null || state.firstAt === null) {
    if (sample.done < 1) return state;
    return {
      ...state,
      firstAt: sample.at,
      firstDone: sample.done,
      firstSent: sample.sent,
      lastAt: sample.at,
      lastSent: sample.sent,
      lastDone: sample.done,
    };
  }
  const dt = (sample.at - state.lastAt) / 1000;
  if (dt <= 0) return state;
  const weight = 1 - Math.exp(-dt / ETA_SMOOTH_S);
  const smooth = (old: number | null, now: number) =>
    old === null ? now : old + weight * (now - old);
  // For the first minute the pace is the plain average since the first file finished (W2: a
  // smoothed rate seeded from one 2 s window leans on that window for a minute); then smoothed.
  const since = (sample.at - state.firstAt) / 1000;
  const early = since < ETA_SMOOTH_S;
  const bytesRate = early
    ? Math.max(0, (sample.sent - state.firstSent) / since)
    : smooth(state.bytesRate, Math.max(0, (sample.sent - state.lastSent) / dt));
  const filesRate = early
    ? Math.max(0, (sample.done - state.firstDone) / since)
    : smooth(state.filesRate, Math.max(0, (sample.done - state.lastDone) / dt));
  const next: EtaState = {
    ...state,
    lastAt: sample.at,
    lastSent: sample.sent,
    lastDone: sample.done,
    bytesRate,
    filesRate,
  };
  const raw = secondsLeft(sample.overall, bytesRate, filesRate);
  const warm =
    sample.at - state.firstAt >= ETA_WARMUP_MS || sample.done - state.firstDone >= ETA_WARMUP_FILES;
  if (!warm) return { ...next, shown: null, offSince: null };
  if (raw === null || state.shown === null) return { ...next, shown: raw, offSince: null };
  const aged = Math.max(1, state.shown - dt);
  const ratio = raw / aged;
  if (ratio >= 0.5 && ratio <= 2) return { ...next, shown: raw, offSince: null };
  const offSince = state.offSince ?? sample.at;
  if (sample.at - offSince >= ETA_HOLD_MS) return { ...next, shown: raw, offSince: null };
  return { ...next, shown: aged, offSince };
}

/**
 * The server's answer to `start`, for the engine: a session, a final refusal, or a wait the page
 * asks again after (it is the engine's `limit` / `no_space` refusal, and the page re-adds the file).
 */
export function engineOpening(
  answer: StartAnswer,
):
  | { session: OpenedSession }
  | { refused: SessionRefusal["refused"]; wait: null }
  | { refused: "no_space" | "limit"; wait: { reason: "no_space" | WaitReason; seconds: number } } {
  switch (answer.kind) {
    case "start":
      return {
        session: { sessionUrl: answer.sessionUrl, fileId: answer.fileId, resumed: answer.resumed },
      };
    case "already_sent":
      return { refused: "already_sent", wait: null };
    case "held":
      return { refused: "no_space", wait: { reason: "no_space", seconds: HELD_RETRY_SECONDS } };
    case "wait":
      return {
        refused: "limit",
        wait: { reason: answer.reason, seconds: Math.max(1, answer.waitSeconds) },
      };
    case "refused":
      return { refused: answer.refused, wait: null };
  }
}

/** A held file asks again after this long, while the page is open (screen N). */
export const HELD_RETRY_SECONDS = 60;

/**
 * The banner a waiting file puts at the top (one at a time, the most important first). A file that
 * waits its turn (`busy`: the link or the person has all their places taken, or Google asks for a
 * moment) says so in its row and starts by itself.
 */
export type Banner =
  "drive_unavailable" | "daily_limit" | "too_many" | "no_space" | "stopped" | null;

export function bannerOf(files: readonly PageFile[], stopped: boolean): Banner {
  if (stopped) return "stopped";
  const reasons = new Set(files.map((file) => file.waiting).filter(Boolean));
  if (reasons.has("drive_unavailable")) return "drive_unavailable";
  if (reasons.has("daily_limit")) return "daily_limit";
  if (reasons.has("too_many")) return "too_many";
  if (reasons.has("no_space")) return "no_space";
  return null;
}

export const BANNER_WORDS: Record<Exclude<Banner, null>, { title: string; text: string }> = {
  drive_unavailable: {
    title: "The studio's Drive can't take files right now.",
    text: "You can still choose your files: they start by themselves as soon as it's back, while this page stays open. Files already received are safe.",
  },
  daily_limit: {
    title: "Paused by Google's daily upload limit.",
    text: "The studio's Drive has reached Google's upload limit for today. Keep this page open: the upload continues by itself when Google allows it. Or come back later.",
  },
  too_many: {
    title: "Slow down a moment.",
    text: "Too many files were started from this network in a short time. Uploads carry on by themselves in about a minute.",
  },
  no_space: {
    title: "The studio's storage is nearly full.",
    text: "Some of your files may not fit. Tell the person who sent you this link; your other files are sent as usual.",
  },
  stopped: {
    title: "The studio has stopped this link.",
    text: "Files that were halfway may still finish; nothing new can start.",
  },
};

/** "Welcome back" (screen J): what this device sent before, and what didn't finish. */
export function welcomeWords(
  files: readonly UploaderOwnFile[],
  batch: readonly string[] | null = null,
): {
  line: string;
  unfinished: UploaderOwnFile[];
} {
  const arrived = files.filter((file) => file.state === "done").length;
  const unfinished = files.filter((file) => file.state !== "done");
  // R1 (walk): the batch this device chose, so files that never started still count.
  const known = new Set(
    files.map((file) => batchKey(file.relativePath, file.name, file.sizeBytes)),
  );
  const notStarted = (batch ?? []).filter((key) => !known.has(key)).length;
  const total = files.length + notStarted;
  const device = "from this device";
  if (total === 0) return { line: "Nothing has arrived from this device yet.", unfinished };
  if (unfinished.length === 0 && notStarted === 0) {
    return {
      line: `${arrived === 1 ? "1 file" : `All ${arrived} files`} arrived ${device}.`,
      unfinished,
    };
  }
  const missing = total - arrived;
  // Plain and specific (walk, 10 Dec 2026): what arrived, then the one thing to do.
  return {
    line: `${arrived} of ${total} files arrived ${device}. Choose the same folder or files again: only the ${missing} not received ${missing === 1 ? "is" : "are"} sent.`,
    unfinished,
  };
}

/** One chosen file in the device's batch record: "Shoot/Day 1/A001.mov|52428800". */
export function batchKey(relativePath: string, name: string, size: number): string {
  return `${relativePath ? `${relativePath}/` : ""}${name}|${size}`;
}

/** The folder path of a file chosen inside a folder (`webkitRelativePath`), without its name. */
export function folderOf(webkitRelativePath: string): string {
  const parts = webkitRelativePath.split("/").filter((part) => part !== "");
  return parts.slice(0, -1).join("/");
}

/** Files grouped by folder for the laptop's list (sample §4); "" is loose files, first. */
export function byFolder<T extends { relativePath: string }>(files: readonly T[]): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const file of files) {
    const list = groups.get(file.relativePath) ?? [];
    list.push(file);
    groups.set(file.relativePath, list);
  }
  return [...groups.entries()].sort(([a], [b]) =>
    a === "" ? -1 : b === "" ? 1 : a.localeCompare(b),
  );
}

/** The short tag in a file's icon ("MOV", "HEIC"), as on the Admin's sheet. */
export const tagOf = fileTag;

/**
 * Hidden this long with no byte confirmed counts as a stall. A chunk is up to 8 MiB and only a
 * confirmed chunk moves the count, so a shorter wait would call a slow line a stall (8 MiB at
 * 2 Mbit/s is about 32 s).
 */
export const HIDDEN_STALL_MS = 60_000;

/**
 * Whether "Carrying on" is true after the page comes back (owner walk, 10 Dec 2026): only after a
 * real interruption while hidden. The browser froze the page (a locked phone; Page Lifecycle
 * `freeze`, or a page restored from the back/forward cache), the connection dropped, or nothing
 * was confirmed for HIDDEN_STALL_MS. A plain tab switch while bytes kept flowing is none of these:
 * a desktop browser keeps uploading in a background tab.
 */
export function interruptedWhileHidden(input: {
  hiddenMs: number;
  sentAtHide: number;
  sentAtShow: number;
  froze: boolean;
  wentOffline: boolean;
}): boolean {
  if (input.froze || input.wentOffline) return true;
  return input.hiddenMs >= HIDDEN_STALL_MS && input.sentAtShow <= input.sentAtHide;
}

/** Folders a footage folder never needs (owner, 10 Dec 2026), in any letter case. */
const SYSTEM_FOLDERS = new Set(["__macosx", "node_modules"]);
/** Files a computer leaves in folders (owner, 10 Dec 2026), in any letter case. */
const SYSTEM_FILES = new Set(["thumbs.db", "desktop.ini"]);

/**
 * Whether a file inside a chosen FOLDER is a hidden or system file the page leaves out by default
 * (owner, 10 Dec 2026): any part of its path starting with "." (.git, .DS_Store, ._clip.mov,
 * .Spotlight-V100…), __MACOSX, node_modules, Thumbs.db or desktop.ini. A file picked on its own
 * (no folder in its path) is never left out. `path` is the folder path and name, "Shoot/.git/HEAD".
 */
export function hiddenInFolder(path: string): boolean {
  const parts = path.split("/").filter((part) => part !== "");
  if (parts.length < 2) return false;
  return parts.some(
    (part, index) =>
      part.startsWith(".") ||
      SYSTEM_FOLDERS.has(part.toLowerCase()) ||
      (index === parts.length - 1 && SYSTEM_FILES.has(part.toLowerCase())),
  );
}
