/**
 * The upload link on a task's Uploads card, in words (v4.5, WORKFLOWS §5B.3; one Uploads place since
 * v5.5). Pure: the screens and their tests read the same lines. It is loaded with the task page, so what
 * only the panel and a sender's sheet say is in `panel-view.ts`.
 */
import type { UploadCard, UploadCardUploader } from "./card";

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
export function receivableOf(u: UploadCardUploader): number {
  return Math.max(filesOf(u) - u.filesRemoved, 0);
}

/** Files the page declared that have not reached the server yet. */
export function notStartedOf(u: UploadCardUploader): number {
  return Math.max(0, (u.declaredFiles ?? 0) - knownOf(u));
}

/** Nothing has moved from this sender for this long: they went away (the database's own rule). */
const GONE_MS = 15 * 60_000;

/** What of a sender's batch is not in: on its way, stopped, or never started. */
export function missingOf(u: UploadCardUploader): number {
  return u.filesUploading + u.filesNotFinished + notStartedOf(u);
}

export type SenderWord = {
  word: string;
  /** `held` waits for room in the studio's Drive: only the Owner can make some. */
  kind: "coming" | "stuck" | "held" | "failed" | "missing";
};

/**
 * One sender on the task's calm Uploads card (v5.5): a word only while something of theirs isn't in,
 * null once it all is. Their counts and times are one tap in (`senderFacts`).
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

/**
 * Who sends for the version in view: whoever is on the link that works (`onLink`), everyone the version
 * names, and whoever no version names because nothing of theirs is in yet, when they last sent after the
 * last hand-in. Their link may have been stopped and another made since: their row is the only way to what
 * they are still sending, and to what MaxOff knows of them.
 */
export function sendersInView(
  uploaders: readonly UploadCardUploader[],
  onLink: boolean,
  named: readonly string[],
  before: readonly { handedInAt: string | null; senders: readonly string[] }[],
): UploadCardUploader[] {
  // A version not handed in, before the one in view: the task was cancelled, and they sent for that one.
  const closed = before.some((version) => version.handedInAt === null);
  const since = Math.max(0, ...before.map((version) => Date.parse(version.handedInAt ?? "") || 0));
  return uploaders.filter((sender) => {
    if (sender.currentLink && onLink) return true;
    if (named.includes(sender.id)) return true;
    return (
      !sender.currentLink &&
      !closed &&
      before.every((version) => !version.senders.includes(sender.id)) &&
      Date.parse(sender.lastActivityAt) > since
    );
  });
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

/** "Alex", "Sam and Alex", "Sam, Alex and Jordan", "4 people". */
function namesWords(names: readonly string[]): string {
  if (names.length > 3) return `${names.length} people`;
  return names.length < 2
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/**
 * What the question before Stop link says of files on their way: "1 file is still uploading from Alex.
 * If it finishes, it's kept." Null when nothing is.
 */
export function stillUploadingWords(senders: readonly UploadCardUploader[]): string | null {
  const uploading = senders.filter((u) => u.currentLink && u.filesUploading > 0);
  const files = uploading.reduce((sum, u) => sum + u.filesUploading, 0);
  if (files === 0) return null;
  const from = namesWords(uploading.map((u) => u.name));
  return files === 1
    ? `1 file is still uploading from ${from}. If it finishes, it's kept.`
    : `${files} files are still uploading from ${from}. If they finish, they're kept.`;
}

/** Nobody stopped the link, and it opens for nobody: its seal is missing, or of an older key. */
export function madeWithOldKey(card: Pick<UploadCard, "state" | "link"> | null): boolean {
  return (
    (card?.state === "active" || card?.state === "looks_finished") && card.link?.sealed === false
  );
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

/** The card re-reads itself only while something is uploading (WORKFLOWS §5B.3, §10a exception). */
export function cardIsMoving(card: UploadCard): boolean {
  return card.uploading > 0 || card.uploaders.some((u) => u.filesUploading > 0);
}

/** How often the card re-reads itself while something moves. */
export const CARD_POLL_MS = 5000;
