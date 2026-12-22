/**
 * A pasted Google Drive link in words (v5.5, WORKFLOWS §5D): one quiet word for the calm card, a line for
 * whoever does the work, and in the panel why it waits and what can be done. Pure (ADR-0011).
 *
 * A finished copy says nothing (the owner, 22 Dec 2026: "do nothing"), and trouble is quiet for everyone but
 * the person who can put it right.
 */
import { sizeOfWords, sizeWords } from "@/core/lib/size-words";

import type { DriveLink, NotCopied } from "./drive-links";
import { filesWord, leftOutNote } from "./summary";

/** A link with the words the page chose for it: who pasted it, short ("Rohan"; "You" for their own). */
export type ListedLink = DriveLink & { by: string };

export type LinkStatus =
  | "looking"
  | "counting"
  /** Counted, and nobody has said "copy it" yet. */
  | "not_started"
  | "copying"
  /** The last copies are being checked. */
  | "checking"
  /** Google says not now; it carries on by itself. */
  | "paused"
  /** The studio's Drive isn't connected. */
  | "waits_for_owner"
  | "stuck"
  | "in"
  | "partly"
  | "private"
  | "failed"
  | "stopped"
  | "removed"
  | "left_out";

/** What the viewer can do about it, in the order it is offered. Leaving it out is every row's own ✕. */
export type LinkAct =
  /** Open it where it is counted: the tick, then "Copy 118 files". */
  | "copy"
  /** The words to send to whoever shared it. */
  | "ask"
  /** Look at it now instead of tomorrow. */
  | "check"
  | "again"
  | "reconnect";

export type LinkWords = {
  status: LinkStatus;
  /** Beside the name on the calm card; null once there is nothing to say. */
  word: string | null;
  /** Under the name for whoever does the work. */
  line: string;
  /** The viewer is the one to put it right: the word is amber, for them only. */
  yours: boolean;
  /** In the panel: why, and what happens next. */
  why: string | null;
  acts: LinkAct[];
  bar: { done: number; total: number } | null;
};

/** "1,240". */
const count = (files: number) => files.toLocaleString("en-IN");

/** Its own name; a link nobody can open yet never says what it is. */
export function linkName(link: Pick<DriveLink, "name">): string {
  return link.name ?? "Drive link";
}

export function isFolder(link: Pick<DriveLink, "kind">): boolean {
  return link.kind === "folder" || link.kind === null;
}

/** Not copied, and why it can't be: refused ones have a name, closed ones are only counted. */
export function notCopied(link: Pick<DriveLink, "filesRefused" | "notOpen">): number {
  return link.filesRefused + link.notOpen;
}

/** "118 files · 64.2 GB", or one file's size; null while nothing of it was counted. */
function whole(link: DriveLink): string | null {
  return link.kind === "folder" && link.files > 0
    ? `${filesWord(link.files)} · ${sizeWords(link.bytes)}`
    : size(link);
}

/** "118 files", or one file's size: all a card has room for. */
function size(link: DriveLink): string | null {
  if (link.kind === "folder") return link.files > 0 ? filesWord(link.files) : null;
  return link.bytes > 0 ? sizeWords(link.bytes) : null;
}

/** "34 of 118", for a folder that has begun. */
function part(link: DriveLink): string | null {
  return link.kind === "folder" && link.files > 0
    ? `${count(link.filesCopied)} of ${count(link.files)}`
    : null;
}

const join = (...parts: (string | null)[]) => parts.filter(Boolean).join(" · ");

/** Why a link failed: the short reason on the row, the sentence in the panel, and what helps. */
type Failed = { short: string; why: string; acts: LinkAct[] };
const FAILED: Record<
  Exclude<NonNullable<DriveLink["problem"]>, "busy" | "daily_limit" | "arriving" | "no_room">,
  Failed
> = {
  shortcut: {
    short: "A shortcut, not the folder",
    why: "Leave it out, and paste the link of the folder or file itself.",
    acts: [],
  },
  copy_off: {
    short: "Its owner turned copying off",
    why: "It needs its owner to allow it. MaxOff looks again every day.",
    acts: ["ask", "check"],
  },
  studio_owned: {
    short: "In the studio's Drive already",
    why: "Everything behind this link is in the studio's Drive already, so nothing was copied.",
    acts: [],
  },
  empty: {
    short: "No files in it",
    why: "Ask the sender whether this is the right folder.",
    acts: ["again"],
  },
  too_many: {
    short: "More than 20,000 files",
    why: "Leave it out, and paste its folders one by one.",
    acts: [],
  },
  too_big: {
    short: "Bigger than 750 GB",
    why: "Google copies no file bigger than that. Ask for it in parts.",
    acts: [],
  },
  still_private: {
    short: "Private for 7 days",
    why: "MaxOff has stopped looking. Once the sender opens it, try again.",
    acts: ["ask", "again"],
  },
  account_changed: {
    short: "Stopped",
    why: "The studio's Google account changed. Try again to copy it into the new one.",
    acts: ["again"],
  },
  folder_removed: {
    short: "Stopped",
    why: "The folder it was going into was removed in Drive. Try again to make a new one.",
    acts: ["again"],
  },
  gave_up: {
    short: "Couldn't be copied",
    why: "Google refused it for a whole day.",
    acts: ["again"],
  },
};

function failedWords({ problem, resumesAt }: DriveLink): Failed {
  // Looked at every day for a week, then no more.
  if (problem === "copy_off" && resumesAt === null)
    return {
      ...FAILED.copy_off,
      why: "MaxOff has stopped looking. Once its owner allows it, try again.",
      acts: ["ask", "again"],
    };
  return problem !== null && problem in FAILED
    ? FAILED[problem as keyof typeof FAILED]
    : FAILED.gave_up;
}

type Say = (
  status: LinkStatus,
  word: string | null,
  line: string,
  more?: Partial<LinkWords>,
) => LinkWords;

/** Refused in one plain line (the owner's answer 6): the Owner is told, and makes room. */
function noRoom(link: DriveLink, viewer: LinkViewer, say: Say): LinkWords {
  return say("failed", "No room", join(link.filesCopied > 0 ? part(link) : size(link), "No room"), {
    yours: true,
    why: `The studio's Drive is nearly full. ${roomWords(viewer)}`,
    acts: ["again"],
  });
}

function roomWords(viewer: LinkViewer): string {
  return viewer.owner ? "Free some space, then try again." : "The Owner has been told.";
}

/** What the copy waits for while it carries on by itself, or null: it is just copying. */
const WAITS = {
  daily_limit: {
    status: "paused",
    word: "Paused",
    line: "Paused by Google's daily limit",
    why: "Google's limit for today is reached. It carries on by itself.",
  },
  busy: {
    status: "paused",
    word: "Paused",
    line: "Google is busy",
    why: "Google is busy. It carries on by itself in a few minutes.",
  },
  arriving: {
    status: "copying",
    word: "Copying",
    line: "One is still being added",
    why: "A file in the folder is still changing. It is copied once it has been still for 10 minutes.",
  },
} as const;

export type LinkViewer = {
  /** The Owner: the one who connects Drive and makes room in it. */
  owner: boolean;
  /** The studio's Drive is connected. */
  connected: boolean;
};

export function linkWords(link: DriveLink, viewer: LinkViewer): LinkWords {
  const words = standing(link, viewer);
  // Only what the database lets this viewer do; asking needs the address too.
  const acts = words.acts.filter((act) => {
    if (act === "copy") return link.canStart;
    if (act === "ask") return link.canRetry && link.url !== null;
    if (act === "reconnect") return viewer.owner;
    return link.canRetry;
  });
  // The Owner and the task's Admins may always try again (the owner, 22 Dec 2026), but it isn't theirs to do:
  // amber is for whoever pasted it or marks the task done, and for the Owner where only he can help.
  const theirs = link.canLeaveOut || (viewer.owner && link.problem === "no_room");
  return { ...words, acts, yours: words.yours && theirs };
}

function standing(link: DriveLink, viewer: LinkViewer): LinkWords {
  const some = link.filesCopied > 0 ? part(link) : null;
  const say: Say = (status, word, line, more = {}) => ({
    status,
    word,
    line,
    yours: false,
    why: null,
    acts: [],
    bar: null,
    ...more,
  });
  const bar = link.kind === "folder" ? { done: link.bytesCopied, total: link.bytes } : null;

  if (link.missing) return say("removed", "Removed in Drive", "Removed in Drive");
  switch (link.state) {
    case "left_out":
      return say("left_out", null, whole(link) ?? "");
    case "stopped":
      // Reopened, whoever does the work may have the rest copied after all.
      return say("stopped", "Stopped", join(some && `${some} copied`, "Stopped"), {
        yours: true,
        why: some
          ? "It stopped when the task was cancelled. What was copied stays in Drive."
          : "It stopped when the task was cancelled.",
        acts: ["again"],
      });
    case "private":
      return say("private", "Private", join(some && `${some} copied`, "Private"), {
        yours: true,
        why: [
          "It needs “Anyone with the link”.",
          link.resumesAt === null
            ? null
            : `MaxOff looks again every day${link.started ? ", and copies it once it opens" : ""}.`,
        ]
          .filter(Boolean)
          .join(" "),
        acts: link.started || !link.canStart ? ["ask", "check"] : ["ask", "check", "copy"],
      });
    case "failed": {
      if (link.problem === "no_room") return noRoom(link, viewer, say);
      const { short, why, acts } = failedWords(link);
      return say("failed", "Not copied", join(some && `${some} copied`, short), {
        yours: true,
        why,
        acts,
      });
    }
    case "partly": {
      const missed = notCopied(link);
      return say(
        "partly",
        `${count(missed)} not copied`,
        join(`${filesWord(link.filesCopied)} in Drive`, `${count(missed)} not copied`),
        { yours: true, acts: ["again"], bar: null },
      );
    }
    case "done":
      return say("in", null, join(size(link), "In Drive"));
  }

  // On its way: looked at, counted, copied, checked.
  // Its row only says that it waits: the card itself says that Drive isn't connected, with the Owner's way there.
  if (!viewer.connected)
    return say("waits_for_owner", "Paused", join(some, "Paused"), {
      why: viewer.owner
        ? "MaxOff can't reach the studio's Drive. The copy carries on once you reconnect it."
        : "The Owner has to reconnect Google Drive. The copy then carries on by itself.",
      acts: ["reconnect"],
      bar: some ? bar : null,
    });
  if (link.stuck)
    return say("stuck", "Stuck", join(some, "Stuck"), {
      yours: true,
      why: "Nothing has moved for 30 minutes.",
      acts: ["again"],
      bar: some ? bar : null,
    });
  if (link.state === "checking") return say("looking", "Looking…", "Looking at it…");
  if (link.state === "counting")
    return say(
      "counting",
      "Counting…",
      link.files > 0 ? `${filesWord(link.files)} so far…` : "Counting the files…",
    );
  if (link.state === "ready" && !link.started) {
    if (link.fits === false) return noRoom(link, viewer, say);
    return say("not_started", "Not copied yet", join(size(link), "Not copied yet"), {
      yours: true,
      acts: ["copy"],
    });
  }
  const waits =
    link.problem !== null && link.problem in WAITS
      ? WAITS[link.problem as keyof typeof WAITS]
      : null;
  const soFar = part(link);
  if (waits) return say(waits.status, waits.word, join(soFar, waits.line), { why: waits.why, bar });
  if (link.state === "verifying")
    return say("checking", "Copying", join(soFar && `${soFar} copied`, "Checking"), { bar });
  return say("copying", "Copying", soFar ? `${soFar} copied` : "Copying", { bar });
}

/** Under a link's name in the panel: how much of it, whose it is. */
export function linkFacts(link: ListedLink, words: LinkWords): string {
  const by = link.mine ? "You" : link.by;
  const soFar = part(link);
  if (["copying", "checking", "paused"].includes(words.status) || (words.bar && soFar))
    return join(
      soFar && `${soFar} files`,
      soFar && sizeOfWords(link.bytesCopied, link.bytes),
      soFar ? null : words.line,
      by,
    );
  if (words.status === "in") return join(whole(link), by);
  if (words.status === "not_started") return join(whole(link), "Not copied yet", by);
  return join(words.line, by);
}

/** What the panel adds about a finished link, when there is something to know. */
export function linkNote(link: DriveLink): string | null {
  const said = [
    link.filesLate > 0 ? `${filesWord(link.filesLate)} arrived after Mark done.` : null,
    link.filesOwned > 0 && link.state !== "failed"
      ? `${filesWord(link.filesOwned)} ${link.filesOwned === 1 ? "was" : "were"} in the studio's Drive already.`
      : null,
  ].filter(Boolean);
  return said.length > 0 ? said.join(" ") : null;
}

/** Why one thing in the folder wasn't copied, in the person's own words. */
export const NOT_COPIED: Record<NotCopied["reason"], string> = {
  copy_off: "Its owner turned copying off",
  too_big: "Bigger than 750 GB",
  shortcut: "A shortcut, not a file",
  cannot_list: "A folder only some people can open",
  no_access: "No longer open to anyone with the link",
  gone: "Removed by its owner",
  refused: "Google refused it",
  folder_limit: "Its folder is full",
  changing: "It kept changing while it was copied",
  gave_up: "Google refused it for a whole day",
};

/** Closed files and folders in it: how many, never which. `more`: others are named above. */
export function notOpenWords(notOpen: number, more = false): string | null {
  if (notOpen === 0) return null;
  const what = `${count(notOpen)}${more ? " more" : ""}`;
  return notOpen === 1
    ? `${what} isn't open to anyone with the link.`
    : `${what} aren't open to anyone with the link.`;
}

/** Before the copy: how many of the files it will leave behind, or null. */
export function cantCopyWords(link: Pick<DriveLink, "filesRefused">): string | null {
  return link.filesRefused === 0 ? null : `${count(link.filesRefused)} of them can't be copied.`;
}

/** How soon a page that shows these links reads them again; null: nothing of them moves by itself. */
export function readAgainIn(
  links: readonly DriveLink[],
  { connected }: Pick<LinkViewer, "connected">,
): number | null {
  const every = links.map((link) => {
    if (link.state === "left_out") return link.cleanup && !link.cleanupFailed ? 2_000 : null;
    if (!connected) return null;
    if (link.state === "checking" || link.state === "counting") return link.stuck ? null : 2_000;
    const copies =
      link.state === "copying" ||
      link.state === "verifying" ||
      (link.state === "ready" && link.started);
    if (!copies || link.stuck) return null;
    return link.problem === "daily_limit" || link.problem === "busy" ? 60_000 : 10_000;
  });
  const soonest = Math.min(...every.filter((one) => one !== null));
  return Number.isFinite(soonest) ? soonest : null;
}

/** What Mark done says of a link that goes in half, or not at all: it is handed in as it is now. */
export function handedInShort(links: readonly DriveLink[]): string[] {
  return links.flatMap((link) => {
    if (link.state === "left_out" || link.state === "done") return [];
    // Mark done waits for these, and says so itself.
    if (["checking", "counting", "ready"].includes(link.state) && !link.stuck) return [];
    const name = link.name ?? "the Drive link";
    if (link.filesCopied === 0) return [`Nothing of ${name} is copied, so it isn't handed in.`];
    if (link.state === "partly") {
      const missed = notCopied(link);
      return [
        missed === 1
          ? `1 file of ${name} wasn't copied, so it isn't handed in.`
          : `${count(missed)} files of ${name} weren't copied, so they aren't handed in.`,
      ];
    }
    if (link.state === "copying" || link.state === "verifying")
      return link.stuck
        ? [`${name}: ${part(link)} files are copied. Only those are handed in.`]
        : [];
    return [`${name}: ${part(link)} files are copied. Only those are handed in.`];
  });
}

/** The words that go to whoever shared the link, with its address: what to change in Google Drive. */
export function askTheSender(link: Pick<DriveLink, "problem">, url: string): string {
  return link.problem === "copy_off"
    ? `Hi, Google Drive doesn't let us copy these files. Please allow people with the link to download and copy them: ${url}`
    : `Hi, this Google Drive link is private. Please share it as "Anyone with the link" so we can copy the files: ${url}`;
}

/** A left-out link's line of what Drive did with its copy. */
export function leftOutLinkNote(link: DriveLink): string | null {
  if (link.moved) return "It was moved elsewhere in Drive, so MaxOff left it there.";
  return leftOutNote({ ...link, checkDrive: false });
}

/** How many links a card names; the rest are one tap in. */
export const FIRST_LINKS = 3;

/** The first few, always counting in whatever the viewer has to put right. The order never changes. */
export function firstLinks(
  links: readonly ListedLink[],
  viewer: LinkViewer,
): { shown: ListedLink[]; rest: ListedLink[] } {
  // One row more costs what "1 more" would.
  if (links.length <= FIRST_LINKS + 1) return { shown: [...links], rest: [] };
  const chosen = new Set(
    links
      .filter((link) => linkWords(link, viewer).yours)
      .slice(0, FIRST_LINKS)
      .map((link) => link.id),
  );
  for (const link of links) {
    if (chosen.size >= FIRST_LINKS) break;
    chosen.add(link.id);
  }
  return {
    shown: links.filter((link) => chosen.has(link.id)),
    rest: links.filter((link) => !chosen.has(link.id)),
  };
}

/** What the "4 more Drive links" row adds: how many of them aren't in yet. */
export function restLinkWords(rest: readonly DriveLink[], viewer: LinkViewer): string | null {
  const coming = rest.filter((link) =>
    ["looking", "counting", "copying", "checking", "paused", "waits_for_owner"].includes(
      linkWords(link, viewer).status,
    ),
  ).length;
  return coming > 0 ? `${count(coming)} copying` : null;
}

/** The found link's own lines in the window it was pasted in; its next step says the rest. */
export function foundWords(
  link: DriveLink | null,
  words: LinkWords | null,
  viewer: LinkViewer,
): { title: string | null; line: string | null; more: string | null } {
  if (!link || !words || words.status === "looking")
    return { title: "Looking…", line: null, more: null };
  if (words.status === "private")
    return { title: "This link is private", line: "It needs “Anyone with the link”.", more: null };
  if (words.word === "No room")
    return {
      title: null,
      line: whole(link),
      more: `No room in the studio's Drive. ${roomWords(viewer)}`,
    };
  if (words.status === "failed") {
    // "Copy when it's allowed" says that MaxOff waits for it.
    const more = link.problem === "copy_off" && link.canStart ? null : words.why;
    // A link nobody could name is called by what is wrong with it.
    return link.name === null
      ? { title: words.line, line: null, more }
      : { title: null, line: words.line, more };
  }
  if (words.status !== "not_started") return { title: null, line: words.line, more: words.why };
  return {
    title: null,
    line: whole(link),
    more: link.today === false ? "It may take until tomorrow." : null,
  };
}

export type NextStart = {
  does: "start" | "retry" | "another" | "close";
  words: string;
  /** "All files are in this folder" comes first: a folder, or a link that may be one. */
  tick: boolean;
  /** Not yet: nobody knows what the link is. */
  wait?: true;
};

/** What the window's one solid button does for this link. */
export function startWords(link: DriveLink | null): NextStart {
  const start = (words: string, tick = true): NextStart => ({ does: "start", words, tick });
  const close: NextStart = { does: "close", words: "Done", tick: false };
  const again: NextStart = { does: "retry", words: "Try again", tick: false };
  // Pasted once more after it stopped or left something behind: it goes on from there.
  if (link && (link.stuck || link.state === "partly" || link.state === "stopped"))
    return link.canRetry ? again : close;
  if (!link || link.state === "checking")
    return { ...start("Copy the files", false), ...(link?.started ? {} : { wait: true }) };
  const folder = isFolder(link);
  if (link.started && link.state !== "failed") return close;
  switch (link.state) {
    case "counting":
      return start("Copy the files");
    case "private":
      return start("Copy when it opens");
    case "ready": {
      if (link.fits === false) return again;
      const files = link.files - link.filesRefused;
      return folder
        ? start(files === 1 ? "Copy the file" : `Copy ${filesWord(files)}`)
        : start("Copy the file", false);
    }
    case "failed": {
      if (link.problem === "copy_off" && link.canStart)
        return start("Copy when it's allowed", folder);
      if (link.problem === "no_room" || failedWords(link).acts.includes("again")) return again;
      return link.problem === "copy_off"
        ? close
        : { does: "another", words: "Paste another link", tick: false };
    }
    default:
      return close;
  }
}

/** Said once the copy is started: nothing of it needs this phone. */
export function startedWords(link: DriveLink): string {
  const end = "You can close MaxOff.";
  if (link.state === "private") return `It's copied once it opens. ${end}`;
  if (link.state === "failed") return `It's copied once its owner allows it. ${end}`;
  if (link.state !== "ready") return `It's copied once it's counted. ${end}`;
  const files = link.files - link.filesRefused;
  return isFolder(link) && files !== 1
    ? `Copying ${filesWord(files)}. ${end}`
    : `Copying the file. ${end}`;
}
