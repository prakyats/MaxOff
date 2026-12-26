/**
 * The files of a task's Uploads as one list (v5.5, WORKFLOWS §5C): what the server lists and what
 * this device is sending are the same files, so each has **one row and one key from the pick to
 * Drive**, whichever side it is known from. Before, the server's row replaced the device's own as the
 * page re-read itself, and a tap on its ✕ at that moment was lost. Pure (ADR-0011).
 */
import { isRiskyName, sameFileKey } from "./files";
import type { FileState } from "./summary";

/** How one picked file is doing on this device (the shared upload engine's states). */
export type SendState =
  | { state: "waiting" }
  | { state: "uploading"; sent: number; total: number; inFlight?: number }
  | { state: "paused"; sent: number; total: number }
  /** Google has all of it, MaxOff hasn't said so yet. */
  | { state: "finishing" }
  | { state: "done" }
  | { state: "failed"; reason: string; canRetry: boolean }
  | { state: "refused"; refused: string };

/** MaxOff looked at it in Drive and didn't take it: its own list says why. */
export const NOT_WHOLE = "not taken by MaxOff";

/** A file this device was given, for as long as MaxOff stays open. */
export type SendingFile = {
  key: string;
  /** The server's id for it, once the server has answered. */
  id: string | null;
  name: string;
  relativePath: string;
  size: number;
  send: SendState;
};

/** A file as the server lists it, its words chosen there (names short, times in IST). */
export type ListedFile = {
  id: string;
  name: string;
  /** Its name in Drive ("v2 - clip.mp4"), once it has one. */
  driveName: string | null;
  relativePath: string;
  size: number;
  state: FileState;
  failedReason: string | null;
  /** Nothing has moved for 15 minutes: whoever sent it went away. */
  stuck: boolean;
  /** Google takes no more today: it waits, and only the device that has it can carry on. */
  atLimit: boolean;
  mine: boolean;
  /** Who added it, for everyone else ("Sneha"). */
  by: string;
  /** When it got in ("5:38 pm"). */
  at: string | null;
  /** Its address in Drive, for the Owner and the task's Admins. */
  href: string | null;
  afterHandin: boolean;
  redo: boolean;
  redoneIn: number | null;
  canLeaveOut: boolean;
  canPutBack: boolean;
  canRetry: boolean;
  /** Left out: by whom ("you", "Kavya"). */
  leftOutBy: string | null;
  /** A program, a web page…: said wherever it can be opened ("Check before opening"). */
  careful: boolean;
  /** Left out: what is still owed in Drive, or how the last step ended. Redone: where it went. */
  note: string | null;
};

export type RowStatus =
  | "in"
  | "uploading"
  | "starting"
  | "waiting"
  | "at_limit"
  | "paused"
  | "finishing"
  | "failed"
  | "not_added"
  | "stuck"
  | "removed"
  | "not_in";

export type UploadRow = {
  /** The same from the pick to Drive. */
  key: string;
  id: string | null;
  name: string;
  driveName: string | null;
  relativePath: string;
  size: number;
  mine: boolean;
  by: string;
  at: string | null;
  href: string | null;
  status: RowStatus;
  /** How far, while this device sends it. */
  percent: number | null;
  /** Why it isn't in, in words. */
  why: string | null;
  /** This device still has the file: it can be sent again from here. */
  sendAgain: boolean;
  canLeaveOut: boolean;
  afterHandin: boolean;
  redo: boolean;
  redoneIn: number | null;
  careful: boolean;
  /** Where Drive has it once it was redone ("Earlier versions"). */
  note: string | null;
};

/** What the server refused a file for, in words. */
const REFUSED: Record<string, string> = {
  no_space: "The studio's Drive is nearly full. The Owner has been told.",
  stopped: "Files can't be added to this task now.",
  empty: "This file is empty.",
  bad_name: "This file's name can't be used.",
  too_big: "This file is too big.",
  type_not_allowed: "This kind of file isn't accepted.",
};
/** These pass: the same file may be taken a moment later. */
const REFUSED_FOR_NOW: ReadonlySet<string> = new Set(["no_space", "stopped"]);

function percentOf(send: { sent: number; total: number; inFlight?: number }): number {
  // Never 100 before Google has said so.
  const share = (send.sent + (send.inFlight ?? 0)) / Math.max(send.total, 1);
  return Math.min(99, Math.floor(share * 100));
}

type Standing = Pick<UploadRow, "status" | "percent" | "why" | "sendAgain">;
const standing = (status: RowStatus, more: Partial<Standing> = {}): Standing => ({
  status,
  percent: null,
  why: null,
  sendAgain: false,
  ...more,
});

function sendStanding(send: SendState): Standing {
  switch (send.state) {
    case "waiting":
      return standing("waiting");
    case "uploading":
      // Before the first byte leaves, the file is read and Google's session is made: seconds.
      return send.sent === 0 && !send.inFlight
        ? standing("starting")
        : standing("uploading", { percent: percentOf(send) });
    case "paused":
      return standing("paused");
    case "finishing":
      return standing("finishing");
    case "done":
      return standing("in");
    case "failed":
      return standing("failed", {
        sendAgain: send.canRetry,
        why: send.canRetry
          ? null
          : send.reason.startsWith("unreadable")
            ? "This device couldn't read it. Add it again."
            : send.reason === NOT_WHOLE
              ? "Add it again."
              : "Google refused it. Add it again.",
      });
    case "refused":
      return standing("not_added", {
        sendAgain: REFUSED_FOR_NOW.has(send.refused),
        why: REFUSED[send.refused] ?? null,
      });
  }
}

function listedStanding(file: ListedFile): Standing {
  switch (file.state) {
    case "done":
      return standing("in");
    case "missing_in_drive":
      return standing("removed");
    case "failed":
      return standing("failed", {
        why: file.mine
          ? file.failedReason === "damaged"
            ? "It was damaged on the way. Add it again."
            : "Add it again."
          : null,
      });
    default:
      if (file.atLimit)
        return standing("at_limit", { why: file.mine ? "Add it again to carry on." : null });
      return file.stuck
        ? standing("stuck", { why: file.mine ? "Add it again to finish it." : null })
        : standing("uploading");
  }
}

/** Left out on this device, or in Drive already: the server's own row says the rest. */
function saysNothing(send: SendState): boolean {
  return (
    send.state === "refused" && (send.refused === "left_out" || send.refused === "already_sent")
  );
}

/**
 * While a file is on its way this device knows best. That it is in Drive, gone from it, or arrived damaged
 * is the server's to say.
 */
function serverKnows(file: ListedFile, send: SendState): boolean {
  if (file.state === "failed")
    return send.state === "done" || (send.state === "failed" && send.reason === NOT_WHOLE);
  return file.state === "done" || file.state === "missing_in_drive";
}

function joined(file: ListedFile | null, sending: SendingFile | null, key: string): UploadRow {
  const facts = (file ?? sending)!;
  const stands =
    file && (!sending || serverKnows(file, sending.send))
      ? listedStanding(file)
      : sendStanding(sending!.send);
  return {
    key,
    id: file?.id ?? sending?.id ?? null,
    name: facts.name,
    driveName: file?.driveName ?? null,
    relativePath: facts.relativePath,
    size: facts.size,
    mine: file ? file.mine : true,
    by: file?.by ?? "",
    at: file?.at ?? null,
    href: file?.href ?? null,
    ...stands,
    canLeaveOut: file ? file.canLeaveOut : true,
    afterHandin: file?.afterHandin ?? false,
    redo: file?.redo ?? false,
    redoneIn: file?.redoneIn ?? null,
    careful: file ? file.careful : isRiskyName(facts.name),
    note: file?.note ?? null,
  };
}

/** The version was handed in without it: said, with nothing left to do about it here. */
function closed(row: UploadRow, listed: boolean): UploadRow {
  if (!["failed", "not_added", "stuck"].includes(row.status)) return row;
  return {
    ...row,
    status: "not_in",
    why: null,
    sendAgain: false,
    canLeaveOut: listed && row.canLeaveOut,
  };
}

const order = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** By folder, then by name as a computer lists them: photo2 before photo10. Every list of a task's files. */
export function byFolderAndName(
  a: { relativePath: string; name: string },
  b: { relativePath: string; name: string },
): number {
  return order.compare(a.relativePath, b.relativePath) || order.compare(a.name, b.name);
}

/**
 * One row a file, by folder and name. `leaving`: ids being left out right now, gone from the tap.
 * A left-out file is not a row (`leftOutOf` has its own list); the same file added
 * again is a new one with a new id. `open`: the version still takes files; once it is handed in, one that
 * never got there says so.
 */
export function uploadRows({
  listed,
  sending,
  leaving,
  open,
}: {
  listed: readonly ListedFile[];
  sending: Iterable<SendingFile>;
  leaving: ReadonlySet<string>;
  open: boolean;
}): UploadRow[] {
  const alive = listed.filter((file) => file.state !== "left_out" && !leaving.has(file.id));
  const over = new Set(listed.filter((file) => file.state === "left_out").map((file) => file.id));
  const byId = new Map(alive.map((file) => [file.id, file]));
  // An unfinished try of the viewer's own is carried on when they pick the same file again.
  const unfinished = new Map(
    alive
      .filter((file) => file.mine && (file.state === "uploading" || file.state === "failed"))
      .map((file) => [sameFileKey(file), file]),
  );
  const rows: UploadRow[] = [];
  const push = (file: ListedFile | null, one: SendingFile | null, key: string) => {
    const row = joined(file, one, key);
    rows.push(open ? row : closed(row, file !== null));
  };
  const paired = new Set<string>();
  const keys = new Set<string>();

  for (const one of sending) {
    if (saysNothing(one.send)) continue;
    if (one.id !== null && (over.has(one.id) || leaving.has(one.id))) continue;
    const file = (one.id === null ? unfinished.get(one.key) : byId.get(one.id)) ?? null;
    if (file) paired.add(file.id);
    keys.add(one.key);
    push(file, one, one.key);
  }
  // The viewer's own first, so the plain key is theirs when a colleague sent a file just like it.
  for (const file of [...alive].sort((a, b) => Number(b.mine) - Number(a.mine))) {
    if (paired.has(file.id)) continue;
    const plain = sameFileKey(file);
    const key = keys.has(plain) ? `${plain}\u0000${file.id}` : plain;
    keys.add(key);
    push(file, null, key);
  }
  return rows.sort((a, b) => byFolderAndName(a, b) || (a.key < b.key ? -1 : 1));
}

/**
 * The left-out files, and how many. One that a tap leaves out is among them as its row goes, so the card's
 * number never waits for the page's next read; what can be done with it comes with that read. `count` also has
 * those the page hasn't listed at all yet.
 */
export function leftOutOf(
  listed: readonly ListedFile[],
  leaving: ReadonlySet<string>,
): { files: ListedFile[]; count: number } {
  const files = listed.flatMap((file): ListedFile[] => {
    if (file.state === "left_out") return [file];
    if (!leaving.has(file.id)) return [];
    return [{ ...file, state: "left_out", leftOutBy: "you", canPutBack: false, canRetry: false }];
  });
  const known = new Set(listed.map((file) => file.id));
  return { files, count: files.length + [...leaving].filter((id) => !known.has(id)).length };
}

/** On its way, from here or from someone else's device. */
export function isComing(row: Pick<UploadRow, "status">): boolean {
  return ["uploading", "starting", "waiting", "at_limit", "paused", "finishing"].includes(
    row.status,
  );
}

/** The viewer is the one who can put it right. */
export function needsViewer(row: Pick<UploadRow, "status" | "mine">): boolean {
  return row.mine && ["failed", "not_added", "stuck"].includes(row.status);
}

/** How many files a card names; the rest are one tap in. */
export const FIRST_ROWS = 5;

/**
 * The rows a card shows: the first five, always counting in whatever the viewer has to put right and
 * the few files they have just added. The order never changes, so nothing moves under a thumb.
 */
export function firstRows(
  rows: readonly UploadRow[],
  recent: ReadonlySet<string>,
): { shown: UploadRow[]; rest: UploadRow[] } {
  // One row more costs what "1 more" would.
  if (rows.length <= FIRST_ROWS + 1) return { shown: [...rows], rest: [] };
  const few = recent.size <= FIRST_ROWS;
  const first = rows
    .filter((row) => needsViewer(row) || (few && recent.has(row.key)))
    .slice(0, FIRST_ROWS);
  const chosen = new Set(first.map((row) => row.key));
  for (const row of rows) {
    if (chosen.size >= FIRST_ROWS) break;
    chosen.add(row.key);
  }
  return {
    shown: rows.filter((row) => chosen.has(row.key)),
    rest: rows.filter((row) => !chosen.has(row.key)),
  };
}

/** What the "35 more files" row adds: what is still coming, or what went wrong, among them. */
export function restWords(rest: readonly UploadRow[]): { words: string; wrong: boolean } | null {
  const wrong = rest.filter(needsViewer).length;
  if (wrong > 0) return { words: `${wrong} didn't upload`, wrong: true };
  const coming = rest.filter(isComing).length;
  return coming > 0 ? { words: `${coming} uploading`, wrong: false } : null;
}

const STATUS_WORDS: Record<RowStatus, string> = {
  in: "In Drive",
  uploading: "Uploading",
  starting: "Starting…",
  waiting: "Waiting",
  at_limit: "Waiting for Google",
  paused: "Waiting for a connection",
  finishing: "Finishing…",
  failed: "Failed",
  not_added: "Not added",
  stuck: "Stuck",
  removed: "Removed in Drive",
  not_in: "Not handed in",
};

export function rowWords(
  row: Pick<UploadRow, "status" | "percent"> & { afterHandin?: boolean },
): string {
  if (row.status === "uploading" && row.percent !== null) return `Uploading ${row.percent}%`;
  // In Drive, but not in the version it was sent for.
  if (row.status === "in" && row.afterHandin) return "Arrived after Mark done";
  return STATUS_WORDS[row.status];
}

/**
 * This device's files that aren't in and that MaxOff has no row for, so its own count leaves them out: refused
 * before one was made (Drive nearly full), or never answered for. `counted`: the keys of those it counts.
 */
export function onlyHere(
  sending: Iterable<SendingFile>,
  counted: ReadonlySet<string>,
): SendingFile[] {
  return [...sending].filter(
    ({ key, id, send }) =>
      !counted.has(key) &&
      ((send.state === "refused" && !saysNothing(send)) ||
        (send.state === "failed" && id === null)),
  );
}

/** How far this visit's own files are, in files and in bytes. */
export type SoFar = { done: number; total: number; bytesDone: number; bytesTotal: number };

/** This visit's own files: how many are in, of how many (the refused and the left out don't count). */
export function sentSoFar(sending: Iterable<SendingFile>): SoFar {
  const sum: SoFar = { done: 0, total: 0, bytesDone: 0, bytesTotal: 0 };
  for (const { send, size } of sending) {
    if (send.state === "refused") continue;
    sum.total += 1;
    sum.bytesTotal += size;
    if (send.state === "done") {
      sum.done += 1;
      sum.bytesDone += size;
    } else if (send.state === "finishing") sum.bytesDone += size;
    else if (send.state === "uploading" || send.state === "paused") sum.bytesDone += send.sent;
  }
  return sum;
}

/** This device is still sending, or MaxOff doesn't know yet that a file is in: it has to stay open. */
export function isSending(sending: Iterable<SendingFile>): boolean {
  for (const { send } of sending) {
    if (["uploading", "waiting", "paused", "finishing"].includes(send.state)) return true;
  }
  return false;
}
