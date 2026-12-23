/**
 * What only the panel, the window and Mark done say of a pasted Google Drive link (v5.5, WORKFLOWS §5D): why it
 * waits, what helps, how much is in, and the paste's own next step. Pure (ADR-0011), and apart from `drive-rows.ts`
 * because it is loaded after the page.
 */
import { sizeOfWords } from "@/core/lib/size-words";

import type { DriveLink, NotCopied } from "./drive-links";
import {
  count,
  hasNoRoom,
  isLookedAt,
  join,
  type LinkViewer,
  type LinkWords,
  linkWords,
  type ListedLink,
  notCopied,
  part,
  whole,
} from "./drive-rows";
import { leftOutNote } from "./left-out";
import { filesWord } from "./summary";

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

export type LinkHelp = {
  /** Why it waits or stopped, and what happens next. */
  why: string | null;
  acts: LinkAct[];
};

/** `tip`: what helps, said only to whoever may do it. After Mark done nobody is asked for anything (the owner). */
type Help = LinkHelp & { tip?: string };

const isFolder = (link: DriveLink) => link.kind === "folder" || link.kind === null;

/** What "Copy 115 files" copies: every file but the refused; refused folders never were in the number. */
const toCopy = (link: DriveLink) => link.files - (link.filesRefused - link.foldersRefused);

/** What helps where one failed. */
const FAILED: Record<
  Exclude<NonNullable<DriveLink["problem"]>, "busy" | "daily_limit" | "arriving" | "no_room">,
  Help
> = {
  shortcut: {
    why: null,
    tip: "Leave it out, and paste the link of the folder or file itself.",
    acts: [],
  },
  copy_off: {
    why: "It needs its owner to allow it. MaxOff looks again every day.",
    acts: ["ask", "check"],
  },
  studio_owned: {
    why: "Everything behind this link is in the studio's Drive already, so nothing was copied.",
    acts: [],
  },
  empty: { why: null, tip: "Ask the sender whether this is the right folder.", acts: ["again"] },
  too_many: { why: null, tip: "Leave it out, and paste its folders one by one.", acts: [] },
  too_big: {
    why: "Google copies no file bigger than that.",
    tip: "Ask for it in parts.",
    acts: [],
  },
  still_private: {
    why: "MaxOff has stopped looking.",
    tip: "Once the sender opens it, try again.",
    acts: ["ask", "again"],
  },
  account_changed: {
    why: "The studio's Google account changed.",
    tip: "Try again to copy it into the new one.",
    acts: ["again"],
  },
  folder_removed: {
    why: "The folder it was going into was removed in Drive.",
    tip: "Try again to make a new one.",
    acts: ["again"],
  },
  gave_up: { why: "Google refused it.", acts: ["again"] },
};

function failedHelp({ problem, resumesAt }: DriveLink): Help {
  // Looked at every day for a week, then no more.
  if (problem === "copy_off" && resumesAt === null)
    return {
      why: "MaxOff has stopped looking.",
      tip: "Once its owner allows it, try again.",
      acts: ["ask", "again"],
    };
  return FAILED[problem as keyof typeof FAILED] ?? FAILED.gave_up;
}

const roomWords = (viewer: LinkViewer) =>
  viewer.owner ? "Free some space, then try again." : "The Owner has been told.";

/** Why a link waits or stopped, and what this viewer can do about it. */
export function linkHelp(link: DriveLink, viewer: LinkViewer): LinkHelp {
  const { why, tip = null, acts: all } = helpWith(link, viewer);
  // Only what the database lets this viewer do; asking needs the address too.
  const may = (act: LinkAct) => {
    if (act === "copy") return link.canStart;
    if (act === "ask") return link.canRetry && link.url !== null;
    if (act === "reconnect") return viewer.owner;
    return link.canRetry;
  };
  const acts = all.filter(may);
  const theirs = acts.length > 0 || link.canLeaveOut;
  return { why: [why, theirs ? tip : null].filter(Boolean).join(" ") || null, acts };
}

function helpWith(link: DriveLink, viewer: LinkViewer): Help {
  switch (linkWords(link, viewer).status) {
    case "stopped":
      return {
        why:
          link.filesCopied > 0
            ? "It stopped when the task was cancelled. What was copied stays in Drive."
            : "It stopped when the task was cancelled.",
        acts: ["again"],
      };
    case "private": {
      const looks = `MaxOff looks again every day${link.started ? ", and copies it once it opens" : ""}.`;
      return {
        why: `It needs “Anyone with the link”.${link.resumesAt === null ? "" : ` ${looks}`}`,
        acts: link.started || !link.canStart ? ["ask", "check"] : ["ask", "check", "copy"],
      };
    }
    case "failed":
      return hasNoRoom(link)
        ? { why: "The studio's Drive is nearly full.", tip: roomWords(viewer), acts: ["again"] }
        : failedHelp(link);
    case "partly":
      return { why: null, acts: ["again"] };
    case "waits_for_owner": {
      // A link nobody has asked to copy yet is only looked at.
      const it = link.started ? "The copy" : "It";
      return {
        why: viewer.owner
          ? `MaxOff can't reach the studio's Drive. ${it} carries on once you reconnect it.`
          : `The Owner has to reconnect Google Drive. ${it} then carries on by itself.`,
        acts: ["reconnect"],
      };
    }
    case "stuck":
      return { why: "Nothing has moved for 30 minutes.", acts: ["again"] };
    case "not_started":
      return { why: null, acts: ["copy"] };
    case "paused":
      return {
        why:
          link.problem === "busy"
            ? "Google is busy. It carries on by itself in a few minutes."
            : "Google's limit for today is reached. It carries on by itself.",
        acts: [],
      };
    case "copying":
      return {
        why:
          link.problem === "arriving"
            ? "A file in the folder is still changing. It is copied once it has been still for 10 minutes."
            : null,
        acts: [],
      };
    default:
      return { why: null, acts: [] };
  }
}

/** Under a link's name in the panel: how much of it, whose it is. */
export function linkFacts(link: ListedLink, words: LinkWords): string {
  const by = link.mine ? "You" : link.by;
  const soFar = part(link);
  if (["copying", "checking", "paused"].includes(words.status) || (words.bar && soFar))
    return join(
      soFar && `${soFar} files`,
      soFar && link.bytes > 0 ? sizeOfWords(link.bytesCopied, link.bytes) : null,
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
  gave_up: "It couldn't be copied",
};

const foldersWord = (folders: number) => (folders === 1 ? "1 folder" : `${count(folders)} folders`);

/** Closed files and folders in it: how many, never which. `more`: others are named above. */
export function notOpenWords(notOpen: number, more = false): string | null {
  if (notOpen === 0) return null;
  const what = `${count(notOpen)}${more ? " more" : ""}`;
  return notOpen === 1
    ? `${what} isn't open to anyone with the link.`
    : `${what} aren't open to anyone with the link.`;
}

/** Before the copy: how many of the files, and folders beside them, it will leave behind; or null. */
export function cantCopyWords(
  link: Pick<DriveLink, "filesRefused" | "foldersRefused">,
): string | null {
  const files = link.filesRefused - link.foldersRefused;
  const folders = foldersWord(link.foldersRefused);
  if (files === 0) return link.foldersRefused === 0 ? null : `${folders} in it can't be copied.`;
  return link.foldersRefused === 0
    ? `${count(files)} of them can't be copied.`
    : `${count(files)} of them and ${folders} can't be copied.`;
}

/**
 * What Mark done says of a link that goes in half, or not at all: it is handed in as it is now. `waits`: Mark done
 * waits for the links that still move, and says so itself. It doesn't while Drive isn't connected or the copier has
 * stopped, and then they go in as they are too.
 */
export function handedInShort(links: readonly DriveLink[], waits: boolean): string[] {
  const short = links.filter((link) => {
    if (link.state === "left_out" || link.state === "done") return false;
    const moves = ["checking", "counting", "ready", "copying", "verifying"].includes(link.state);
    return !moves || !waits || link.stuck;
  });
  // Links nobody could open yet have no name to tell them apart.
  const unnamed = short.filter((link) => link.name === null && link.filesCopied === 0).length;
  const said = short.flatMap((link) => {
    const name = link.name ?? "the Drive link";
    if (link.filesCopied === 0)
      return link.name === null ? [] : [`Nothing of ${name} is copied, so it isn't handed in.`];
    if (link.state === "partly")
      return [
        notCopied(link) === 1
          ? `${missedWord(link)} of ${name} wasn't copied, so it isn't handed in.`
          : `${missedWord(link)} of ${name} weren't copied, so they aren't handed in.`,
      ];
    const copied = part(link);
    // One file is in, or it isn't.
    return copied ? [`${name}: ${copied} files are copied. Only those are handed in.`] : [];
  });
  if (unnamed === 1) said.push("Nothing of the Drive link is copied, so it isn't handed in.");
  if (unnamed > 1)
    said.push(`Nothing of ${count(unnamed)} Drive links is copied, so they aren't handed in.`);
  return said;
}

/** What a finished copy left behind, by what it is: of closed things only the number is known. */
function missedWord(link: DriveLink): string {
  const missed = notCopied(link);
  const files = link.filesRefused - link.foldersRefused;
  if (link.notOpen > 0) return missed === 1 ? "1 item" : `${count(missed)} items`;
  if (link.foldersRefused === 0) return filesWord(files);
  const folders = foldersWord(link.foldersRefused);
  return files === 0 ? folders : `${filesWord(files)} and ${folders}`;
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
  // Copies Google is still making are waited for, so this may take a while.
  if (link.cleanup === "trash" && !link.cleanupFailed) return "On its way to Drive's trash…";
  return leftOutNote({ ...link, checkDrive: false });
}

/** The found link's own lines in the window it was pasted in; its next step says the rest. */
export function foundWords(
  link: DriveLink | null,
  viewer: LinkViewer,
): { title: string | null; line: string | null; more: string | null } {
  const words = link ? linkWords(link, viewer) : null;
  if (!link || !words || words.status === "looking")
    return { title: "Looking…", line: null, more: null };
  const { why } = linkHelp(link, viewer);
  if (words.status === "private")
    return { title: "This link is private", line: "It needs “Anyone with the link”.", more: null };
  if (hasNoRoom(link))
    return {
      title: null,
      line: whole(link),
      more: `No room in the studio's Drive. ${roomWords(viewer)}`,
    };
  if (words.status === "failed") {
    // "Copy when it's allowed" says that MaxOff waits for it.
    const more = link.problem === "copy_off" && link.canStart ? null : why;
    // A link nobody could name is called by what is wrong with it.
    return link.name === null
      ? { title: words.line, line: null, more }
      : { title: null, line: words.line, more };
  }
  if (words.status !== "not_started") return { title: null, line: words.line, more: why };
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
  // Asked for already: it goes on by itself.
  if (link?.started && link.state !== "failed") return close;
  if (!link || isLookedAt(link)) return { ...start("Copy the files", false), wait: true };
  const folder = isFolder(link);
  switch (link.state) {
    case "counting":
      return start("Copy the files");
    case "private":
      return start("Copy when it opens");
    case "ready": {
      const files = toCopy(link);
      return folder
        ? start(files === 1 ? "Copy the file" : `Copy ${filesWord(files)}`)
        : start("Copy the file", false);
    }
    case "failed": {
      if (link.problem === "copy_off" && link.canStart)
        return start("Copy when it's allowed", folder);
      if (link.problem === "no_room" || failedHelp(link).acts.includes("again")) return again;
      return link.problem === "copy_off"
        ? close
        : { does: "another", words: "Paste another link", tick: false };
    }
    default:
      return close;
  }
}

/** Said once the copy is started: nothing of it needs this phone. `connected`: the studio's Drive is. */
export function startedWords(link: DriveLink, connected: boolean): string {
  const end = "You can close MaxOff.";
  if (!connected) return `It's copied once Google Drive is connected again. ${end}`;
  if (link.state === "private") return `It's copied once it opens. ${end}`;
  if (link.state === "failed") return `It's copied once its owner allows it. ${end}`;
  if (link.state !== "ready") return `It's copied once it's counted. ${end}`;
  const files = toCopy(link);
  return isFolder(link) && files !== 1
    ? `Copying ${filesWord(files)}. ${end}`
    : `Copying the file. ${end}`;
}
