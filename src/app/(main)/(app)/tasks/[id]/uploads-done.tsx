import {
  formatSize,
  handedInShort,
  type HandinRead,
  markDoneBlock,
  sameFileKey,
} from "@/modules/handin";

import { DoneLines } from "./uploads-done-lines";
import { filesWords, receivedWords } from "./uploads-words";

/**
 * Mark done's lines about the files (WORKFLOWS §5C, §5D): what goes with it, what it still waits for, how
 * many would stay behind (failed, or stuck; never one that waits for Google's daily limit), which pasted
 * Drive link goes in only in part, and that someone outside is still sending, because marking it done stops
 * their link. Read with the page, so they are there as the window opens and nothing below them moves; what
 * only this device knows is added there (`DoneLines`). The page re-reads after every upload and Leave it out,
 * and Mark done itself refuses while a file is on its way.
 */
export async function UploadsDoneSummary({
  taskId,
  viewerId,
  onBehalfOf,
  read: reading,
}: {
  taskId: string;
  viewerId: string;
  onBehalfOf: string | null;
  read: Promise<HandinRead>;
}) {
  const read = await reading;
  const open = read.versions.find((version) => !version.handedIn) ?? null;
  const inDrive = (open?.files ?? []).filter((file) => file.state === "done" && file.link === null);
  const byLink = read.received?.files ?? open?.link?.files ?? 0;
  const links = (open?.driveLinks ?? []).filter((one) => one.state !== "left_out" && !one.missing);
  const files = inDrive.length + links.reduce((sum, one) => sum + one.filesCopied, 0);
  const behind = (open?.files ?? []).filter(
    (file) =>
      file.link === null && (file.state === "failed" || (file.state === "uploading" && file.stuck)),
  );
  const bytes =
    inDrive.reduce((sum, file) => sum + file.size, 0) +
    links.reduce((sum, one) => sum + one.bytesCopied, 0) +
    (open?.link?.bytes ?? 0);
  return (
    <DoneLines
      whose={{ taskId, version: open?.version ?? read.openVersion, viewerId, onBehalfOf }}
      // The database refuses with the same words, one at a time.
      waits={[markDoneBlock(read.waiting), read.copying].filter((words) => words !== null)}
      copying={read.copying !== null}
      short={handedInShort(links, read.copying !== null)}
      behind={behind.length}
      behindKeys={behind.filter((file) => file.mine).map(sameFileKey)}
      sending={read.received?.more || (read.linkSending ?? 0) > 0}
      count={
        files > 0
          ? `${filesWords(files)}${byLink > 0 ? `, and ${byLink} by link` : ""}`
          : byLink > 0
            ? receivedWords(byLink)
            : null
      }
      // The Crew are told how many came by link, never how big (the owner's "only the number").
      size={bytes > 0 ? formatSize(bytes) : null}
    />
  );
}
