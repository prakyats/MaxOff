/**
 * A pasted Google Drive link in words, as a task's calm card shows it (v5.5, WORKFLOWS §5D): one quiet word, or a
 * line for whoever does the work, and whose it is to put right. Pure (ADR-0011). It is loaded with the page, so what
 * only the panel and the window say is in `drive-details.ts`.
 *
 * A finished copy says nothing (the owner, 22 Dec 2026: "do nothing"), and trouble is quiet for everyone but
 * the person who can put it right.
 */
import { sizeWords } from "@/core/lib/size-words";

import type { DriveLink } from "./drive-links";
import { filesWord } from "./summary";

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

export type LinkWords = {
  status: LinkStatus;
  /** Beside the name on the calm card; null once there is nothing to say. */
  word: string | null;
  /** Under the name for whoever does the work. */
  line: string;
  /** The viewer is the one to put it right: the word is amber, for them only. */
  yours: boolean;
  bar: { done: number; total: number } | null;
};

export type LinkViewer = {
  /** The Owner: the one who connects Drive and makes room in it. */
  owner: boolean;
  /** The studio's Drive is connected. */
  connected: boolean;
};

/** "1,240". */
export const count = (files: number) => files.toLocaleString("en-IN");

export const join = (...parts: (string | null)[]) => parts.filter(Boolean).join(" · ");

/** Its own name; a link nobody can open yet never says what it is. */
export function linkName(link: Pick<DriveLink, "name">): string {
  return link.name ?? "Drive link";
}

/** Not copied, and why it can't be: refused ones have a name, closed ones are only counted. */
export function notCopied(link: Pick<DriveLink, "filesRefused" | "notOpen">): number {
  return link.filesRefused + link.notOpen;
}

/** "118 files", or one file's size: all a card has room for; null while nothing of it was counted. */
function size(link: DriveLink): string | null {
  if (link.kind === "folder") return link.files > 0 ? filesWord(link.files) : null;
  return link.bytes > 0 ? sizeWords(link.bytes) : null;
}

/** "118 files · 64.2 GB", or one file's size. Google's own documents have no size. */
export function whole(link: DriveLink): string | null {
  const counted = size(link);
  return link.kind === "folder" && counted && link.bytes > 0
    ? `${counted} · ${sizeWords(link.bytes)}`
    : counted;
}

/** "34 of 118", for a folder that has begun. */
export function part(link: DriveLink): string | null {
  return link.kind === "folder" && link.files > 0
    ? `${count(link.filesCopied)} of ${count(link.files)}`
    : null;
}

/**
 * Refused in one plain line (the owner's answer 6), when it was counted or half way: the Owner has been told by
 * then. One that has lost its room since it was counted (`fits`) is still offered: the copy looks again, and
 * refuses it as any other.
 */
export function hasNoRoom(link: DriveLink): boolean {
  return link.state === "failed" && link.problem === "no_room";
}

/** Why it failed, in the few words a row has. */
const FAILED: Record<
  Exclude<NonNullable<DriveLink["problem"]>, "busy" | "daily_limit" | "arriving" | "no_room">,
  string
> = {
  shortcut: "A shortcut, not the folder",
  copy_off: "Its owner turned copying off",
  studio_owned: "In the studio's Drive already",
  empty: "No files in it",
  too_many: "More than 20,000 files",
  too_big: "Bigger than 750 GB",
  still_private: "Private for 7 days",
  account_changed: "Stopped",
  folder_removed: "Stopped",
  gave_up: "Couldn't be copied",
};

/** MaxOff looks at the link itself: nobody knows yet what it is, or whether one file fits. */
export const isLookedAt = (link: DriveLink) =>
  link.state === "checking" || (link.state === "counting" && link.kind !== "folder");

/**
 * What the page's own parts hang on (Mark done, the folder in Drive): which links there are, and where each one
 * stands. One on its way stands in one place, whether it is looked at, counted or copied.
 */
export function standings(links: readonly DriveLink[]): string {
  return links
    .map(({ id, state, problem, started, stuck, missing, cleanup }) => {
      const moves = ["checking", "counting", "copying", "verifying"].includes(state);
      return [id, started, stuck, missing, cleanup, moves ? "moves" : `${state} ${problem}`].join();
    })
    .join(";");
}

export function linkWords(link: DriveLink, viewer: LinkViewer): LinkWords {
  const words = standing(link, viewer);
  // The Owner and the task's Admins may always try again (the owner, 22 Dec 2026), but it isn't theirs to do:
  // amber is for whoever pasted it or marks the task done, and for the Owner where only they can help. After
  // Mark done it is for nobody.
  const theirs = link.canLeaveOut || (viewer.owner && link.canRetry && link.problem === "no_room");
  return { ...words, yours: words.yours && theirs };
}

function standing(link: DriveLink, viewer: LinkViewer): LinkWords {
  const soFar = part(link);
  const some = link.filesCopied > 0 ? soFar : null;
  // By size, or by number where nothing has a size (Google's own documents).
  const bar =
    link.kind !== "folder"
      ? null
      : link.bytes > 0
        ? { done: link.bytesCopied, total: link.bytes }
        : { done: link.filesCopied, total: link.files };
  const say = (
    status: LinkStatus,
    word: string | null,
    line: string,
    more: { yours?: boolean; bar?: LinkWords["bar"] } = {},
  ): LinkWords => ({ status, word, line, yours: false, bar: null, ...more });
  const theirs = { yours: true };

  if (link.missing) return say("removed", "Removed in Drive", "Removed in Drive");
  if (hasNoRoom(link)) return say("failed", "No room", join(some ?? size(link), "No room"), theirs);
  switch (link.state) {
    case "left_out":
      return say("left_out", null, whole(link) ?? "");
    case "stopped":
      // Reopened, whoever does the work may have the rest copied after all.
      return say("stopped", "Stopped", join(some && `${some} copied`, "Stopped"), theirs);
    case "private":
      return say("private", "Private", join(some && `${some} copied`, "Private"), theirs);
    case "failed": {
      const short = FAILED[link.problem as keyof typeof FAILED] ?? FAILED.gave_up;
      return say("failed", "Not copied", join(some && `${some} copied`, short), theirs);
    }
    case "partly": {
      const missed = `${count(notCopied(link))} not copied`;
      return say("partly", missed, `${filesWord(link.filesCopied)} in Drive · ${missed}`, theirs);
    }
    case "done":
      return say("in", null, join(size(link), "In Drive"));
    case "ready":
      if (!link.started)
        return say("not_started", "Not copied yet", join(size(link), "Not copied yet"), theirs);
  }

  // On its way: looked at, counted, copied, checked.
  // Its row only says that it waits: the card itself says that Drive isn't connected, with the Owner's way there.
  if (!viewer.connected)
    return say("waits_for_owner", "Paused", join(some, "Paused"), { bar: some ? bar : null });
  if (link.stuck)
    return say("stuck", "Stuck", join(some, "Stuck"), { ...theirs, bar: some ? bar : null });
  // Once it is asked for, a folder is looked at and counted again before it is copied: its row stays the copy it
  // is, with what was counted before. Where nothing could be copied, only that look can tell.
  const recounted =
    link.started && soFar !== null && link.bytes > 0 && link.filesRefused < link.files;
  if (isLookedAt(link) && !recounted) return say("looking", "Looking…", "Looking at it…");
  if (link.state === "counting" && !recounted)
    return say(
      "counting",
      "Counting…",
      link.files > 0 ? `${filesWord(link.files)} so far…` : "Counting the files…",
    );
  // What it waits for while it carries on by itself.
  if (link.problem === "daily_limit")
    return say("paused", "Paused", join(soFar, "Paused by Google's daily limit"), { bar });
  if (link.problem === "busy")
    return say("paused", "Paused", join(soFar, "Google is busy"), { bar });
  if (link.problem === "arriving")
    return say("copying", "Copying", join(soFar, "One is still being added"), { bar });
  if (link.state === "verifying")
    return say("checking", "Copying", join(soFar && `${soFar} copied`, "Checking"), { bar });
  return say("copying", "Copying", soFar ? `${soFar} copied` : "Copying", { bar });
}

/** How soon a page that shows these links reads them again; null: nothing of them moves by itself. */
export function readAgainIn(
  links: readonly DriveLink[],
  { connected }: Pick<LinkViewer, "connected">,
): number | null {
  // Nothing of any of them moves then.
  if (!connected) return null;
  const every = links.map((link) => {
    // Its copy goes to Drive's trash, or out of it. The tap itself follows the first seconds.
    if (link.state === "left_out") return link.cleanup && !link.cleanupFailed ? 10_000 : null;
    const looked = link.state === "checking" || link.state === "counting";
    const copied =
      link.state === "copying" ||
      link.state === "verifying" ||
      (link.state === "ready" && link.started);
    if (link.stuck || (!looked && !copied)) return null;
    // Google has said not now.
    if (link.problem === "daily_limit" || link.problem === "busy") return 60_000;
    return looked ? 2_000 : 10_000;
  });
  const soonest = Math.min(...every.filter((one) => one !== null));
  return Number.isFinite(soonest) ? soonest : null;
}

/** How many links a card names; the rest are one tap in. */
export const FIRST_LINKS = 3;

/** The first few, and every one the viewer has to put right, however many. The order never changes. */
export function firstLinks(
  links: readonly ListedLink[],
  viewer: LinkViewer,
): { shown: ListedLink[]; rest: ListedLink[] } {
  // One row more costs what "1 more" would.
  if (links.length <= FIRST_LINKS + 1) return { shown: [...links], rest: [] };
  const chosen = new Set(
    links.filter((link) => linkWords(link, viewer).yours).map((link) => link.id),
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
  return coming > 0 ? `${count(coming)} not in yet` : null;
}
