import type { UploadChoice, UploadChoices } from "@/modules/handin";

/**
 * The words of a task's Uploads card that depend on who looks and what they may do (the owner's table,
 * 22 Dec 2026). Pure. The rest of the card's words are its modules' own (`handin/domain/rows`,
 * `uploads/domain/card-view`).
 */

/** The ways the viewer may add files now. Pasted Drive links join them in a later release. */
export type UploadWays = { files: boolean; link: boolean };

export function waysOf(choices: UploadChoices): UploadWays {
  return { files: choices.files.shown, link: choices.link.shown };
}

/** The empty card's one line: only the ways the viewer has. */
export function emptyWords(ways: UploadWays): string {
  if (ways.files && ways.link) return "Upload files, or send someone a link.";
  return ways.files ? "Upload your files." : "No files yet.";
}

export type Held = { words: string; href: string | null; link: string | null };

/**
 * One quiet line where the button would be, when the viewer's ways are theirs but not now. Never a
 * greyed button (the owner's table).
 */
export function heldWords({
  choices,
  managesDrive,
  working,
  toDecide,
  drive,
}: {
  choices: UploadChoices;
  /** The viewer connects Google Drive (the Owner). */
  managesDrive: boolean;
  /** The viewer does the task's work. */
  working: boolean;
  /** Marked done, and waiting for a reviewer. */
  toDecide: boolean;
  drive: "connected" | "needs_reconnect" | "disconnected" | "never";
}): Held | null {
  const reasons = Object.values<UploadChoice>(choices).map((choice) => choice.reason);
  if (reasons.includes("drive_off")) {
    if (!managesDrive)
      return {
        words:
          drive === "needs_reconnect"
            ? "Uploads start again once the Owner reconnects Google Drive."
            : "Uploads start once the Owner connects Google Drive.",
        href: null,
        link: null,
      };
    return {
      words:
        drive === "needs_reconnect"
          ? "Google Drive needs reconnecting."
          : "Google Drive isn't connected.",
      href: "/settings/drive",
      link: drive === "needs_reconnect" ? "Reconnect" : "Connect",
    };
  }
  if (choices.files.reason === "too_many")
    return { words: "This task holds as many files as it can.", href: null, link: null };
  // After Mark done: only for whoever would look for the button. Reviewers have Request changes itself.
  if (choices.files.reason === "task_closed" && working && toDecide)
    return { words: "To add more, ask for changes.", href: null, link: null };
  return null;
}

/** All the Crew are told of the upload link (owner: "only the number"). */
export function receivedWords(files: number): string {
  return `${files === 1 ? "1 file" : `${files} files`} received by link`;
}

/** "66 files". */
export function filesWords(files: number): string {
  return files === 1 ? "1 file" : `${files} files`;
}

/**
 * The line of whoever's own device is sending. With several files it also says how many are in; while
 * Google takes no more it says so, and that they carry on by themselves.
 */
export function keepOpenWords(
  hold: "daily_limit" | "busy" | null,
  { done, total }: { done: number; total: number },
): { lead: string; text: string } {
  if (hold === "daily_limit")
    return {
      lead: "Google's daily limit is reached.",
      text: "Keep MaxOff open: the files carry on by themselves. Or add them again later.",
    };
  if (hold === "busy")
    return {
      lead: "Google is busy.",
      text: "Keep MaxOff open: the files carry on in a moment.",
    };
  return total === 1
    ? { lead: "Keep MaxOff open", text: "until it's in." }
    : { lead: "Keep MaxOff open", text: `until they're in. ${done} of ${total} so far.` };
}
