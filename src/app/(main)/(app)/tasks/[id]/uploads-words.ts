import type { HandinFile, UploadChoice, UploadChoices } from "@/modules/handin";

/**
 * The words of a task's Uploads card that depend on who looks and what they may do (the owner's table,
 * 22 Dec 2026). Pure. The rest of the card's words are its modules' own (`handin/domain/rows`,
 * `uploads/domain/card-view`).
 */

/** The ways the viewer may add files now. Pasted Drive links join them in a later release. */
export type UploadWays = { files: boolean; link: boolean };

export type DriveState = "connected" | "needs_reconnect" | "disconnected" | "never";

/**
 * None while Google Drive isn't connected: a line says so in the button's place (the owner's table). A link
 * could be made while it only waits to be reconnected, but nobody could send with it.
 */
export function waysOf(choices: UploadChoices, drive: DriveState): UploadWays {
  const on = drive === "connected";
  return { files: on && choices.files.shown, link: on && choices.link.shown };
}

/** The empty card's one line: the choice, or what is so when the one button says the rest. */
export function emptyWords(ways: UploadWays): string {
  return ways.files && ways.link ? "Upload files, or send someone a link." : "No files yet.";
}

export type Held = {
  words: string;
  href: string | null;
  link: string | null;
  /** What can be done all the same. */
  more: string | null;
};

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
  drive: DriveState;
}): Held | null {
  // A way of theirs, if only Drive were connected.
  const waits = Object.values<UploadChoice>(choices).some(
    (choice) => choice.shown || choice.reason === "drive_off",
  );
  if (drive !== "connected" && waits) {
    // Whoever does the work isn't kept waiting by it.
    const more = working && !toDecide ? "You can still mark the task done." : null;
    if (!managesDrive)
      return {
        words:
          drive === "needs_reconnect"
            ? "Uploads start again once the Owner reconnects Google Drive."
            : "Uploads start once the Owner connects Google Drive.",
        href: null,
        link: null,
        more,
      };
    return {
      words:
        drive === "needs_reconnect"
          ? "Google Drive needs reconnecting."
          : "Google Drive isn't connected.",
      href: "/settings/drive",
      link: drive === "needs_reconnect" ? "Reconnect" : "Connect",
      more,
    };
  }
  if (choices.files.reason === "too_many")
    return {
      words: "This task holds as many files as it can.",
      href: null,
      link: null,
      more: null,
    };
  // After Mark done: only for whoever would look for the button. Reviewers have Request changes itself.
  if (choices.files.reason === "task_closed" && working && toDecide)
    return { words: "To add more, ask for changes.", href: null, link: null, more: null };
  return null;
}

/** A version nobody added a file to: what it was handed in with. Who and when stands beside it, quietly. */
export function withoutFiles(note: string | null | undefined): string {
  return note?.trim() ? "Handed in with a note only." : "Handed in without files.";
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
 * The line of whoever's own device is sending. With several files it also says how many are in and how
 * much; while Google takes no more it says so, and that they carry on by themselves. A file waiting for its
 * turn is nothing to say: its row says Waiting.
 */
export function keepOpenWords(
  hold: "daily_limit" | "busy" | "six_at_once" | null,
  { done, total, amount }: { done: number; total: number; amount: string | null },
): { lead: string; text: string; soFar: string | null } {
  // One file's own row says how far it is.
  const soFar = total === 1 ? null : `${done} of ${total} so far${amount ? ` · ${amount}` : ""}.`;
  if (hold === "daily_limit")
    return {
      lead: "Google's daily limit is reached.",
      text: `Keep MaxOff open: the files carry on by themselves. Or add them again later.`,
      soFar,
    };
  if (hold === "busy")
    return {
      lead: "Google is busy.",
      text: `Keep MaxOff open: the files carry on in a moment.`,
      soFar,
    };
  return {
    lead: "Keep MaxOff open",
    text: total === 1 ? "until it's in." : "until they're in.",
    soFar,
  };
}

/**
 * A handed-in file in Request changes' list: its name in Drive, or for one that came by link the name it gets
 * there once it is redone, "Sam - C0001.MP4"; and the folder it came in, so two cameras' files are told apart.
 */
export function redoChoice(
  file: Pick<HandinFile, "id" | "name" | "driveName" | "relativePath" | "link">,
): { id: string; name: string; folder: string | null } {
  if (!file.link)
    return { id: file.id, name: file.driveName ?? file.name, folder: file.relativePath || null };
  // Its path starts with the sender's own folder.
  const folder = file.relativePath.split("/").slice(1).join("/");
  return { id: file.id, name: `${file.link.sender} - ${file.name}`, folder: folder || null };
}
