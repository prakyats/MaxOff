import { formatSize, handedInShort, type HandinRead, markDoneBlock } from "@/modules/handin";

import { filesWords, receivedWords } from "./uploads-words";

/**
 * Mark done's lines about the files (WORKFLOWS §5C, §5D): what goes with it, what it still waits for, how
 * many would stay behind (failed, or stuck; never one that waits for Google's daily limit), which pasted
 * Drive link goes in only in part, and that someone outside is still sending, because marking it done stops
 * their link. Drawn on the server from the page's own read, so they are there as the window opens and nothing
 * below them moves. The page re-reads after every upload and Leave it out, and Mark done itself refuses
 * while a file is on its way.
 */
export async function UploadsDoneSummary({ read: reading }: { read: Promise<HandinRead> }) {
  const read = await reading;
  const open = read.versions.find((version) => !version.handedIn) ?? null;
  const inDrive = (open?.files ?? []).filter((file) => file.state === "done" && file.link === null);
  const byLink = read.received?.files ?? open?.link?.files ?? 0;
  const links = (open?.driveLinks ?? []).filter((one) => one.state !== "left_out" && !one.missing);
  const files = inDrive.length + links.reduce((sum, one) => sum + one.filesCopied, 0);
  // The database refuses with the same words, one at a time.
  const waits = [markDoneBlock(read.waiting), read.copying].filter((words) => words !== null);
  const behind = (open?.files ?? []).filter(
    (file) =>
      file.link === null && (file.state === "failed" || (file.state === "uploading" && file.stuck)),
  ).length;
  const short = handedInShort(links, read.copying !== null);
  const sending = read.received?.more || (read.linkSending ?? 0) > 0;
  if (
    files === 0 &&
    byLink === 0 &&
    waits.length === 0 &&
    behind === 0 &&
    short.length === 0 &&
    !sending
  )
    return null;
  const bytes =
    inDrive.reduce((sum, file) => sum + file.size, 0) +
    links.reduce((sum, one) => sum + one.bytesCopied, 0) +
    (open?.link?.bytes ?? 0);
  return (
    <div className="flex min-w-0 flex-col gap-2" data-slot="uploads-done">
      {waits.map((wait) => (
        <p key={wait} className="bg-info-soft rounded-md px-3 py-2 text-sm" role="status">
          <span className="text-info font-medium">{wait}</span>
        </p>
      ))}
      {behind > 0 ? (
        <p
          className="bg-attention-soft rounded-md px-3 py-2 text-sm"
          data-slot="uploads-done-behind"
        >
          {behind === 1
            ? "1 file isn't in and won't be handed in."
            : `${behind} files aren't in and won't be handed in.`}
        </p>
      ) : null}
      {short.map((words, index) => (
        <p
          // Two links may have the same name.
          key={index}
          className="bg-attention-soft rounded-md px-3 py-2 text-sm [overflow-wrap:anywhere]"
          data-slot="uploads-done-short"
        >
          {words}
        </p>
      ))}
      {sending ? (
        <p className="bg-attention-soft rounded-md px-3 py-2 text-sm" data-slot="uploads-done-link">
          Someone is still sending files by the upload link. Marking it done stops the link.
        </p>
      ) : null}
      {/* While it waits, only that. */}
      {waits.length === 0 && (files > 0 || byLink > 0) ? (
        <p className="border-border flex min-w-0 items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm">
          <span className="font-medium">
            {files === 0
              ? receivedWords(byLink)
              : `${filesWords(files)}${byLink > 0 ? `, and ${byLink} by link` : ""}`}
          </span>
          {/* The Crew are told how many came by link, never how big (the owner's "only the number"). */}
          <span className="text-muted-foreground shrink-0 tabular-nums">
            {[
              bytes > 0 ? formatSize(bytes) : null,
              behind > 0 || short.length > 0 || sending ? null : "all in Drive",
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </p>
      ) : null}
    </div>
  );
}
