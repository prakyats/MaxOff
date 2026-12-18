import { formatDateTime } from "@/core/time";
import { formatSize, type HandinRead, markDoneBlock } from "@/modules/handin";

import { HandinView, type HandinViewProps } from "./handin-view";

/**
 * v5.0 hand-in files on the task's Work view (WORKFLOWS §5C), streamed in its own Suspense
 * boundary: the task's first byte never waits on it, and its skeleton (`HandinCardSkeleton`)
 * holds the card's place. The page starts the read beside the task's own reads (`read`), so the
 * card's answer is not one database round trip behind the rest of the page. A task with nothing to show and nothing to add renders nothing. Times
 * are formatted here, so the card's client code carries no date library.
 */
export async function HandinFiles({
  read: reading,
  ...props
}: Omit<HandinViewProps, "read" | "handedInAt"> & { read: Promise<HandinRead> }) {
  const read = await reading;
  const handedInAt = Object.fromEntries(
    read.versions.flatMap((version) =>
      version.submittedAt ? [[version.version, formatDateTime(version.submittedAt)]] : [],
    ),
  );
  return <HandinView {...props} read={read} handedInAt={handedInAt} />;
}

/**
 * v5.0: Mark done's line (the approved sample §2), "Hand-in v2 · 14 files · 5.4 GB · all in
 * Drive", or the wait while files are still uploading. Drawn on the server from the page's own
 * hand-in read, so it is in the sheet the moment it opens and nothing below it moves (owner's walk,
 * 18 Dec 2026: read on open, it arrived a second later and pushed the buttons down). The page
 * re-reads after every upload and every Leave out, so the line follows them; Mark done itself
 * refuses while a file is uploading, whatever the line last said (`task_submit_done`).
 */
export async function HandinDoneSummary({ read: reading }: { read: Promise<HandinRead> }) {
  const read = await reading;
  const open = read.versions.find((version) => !version.handedIn) ?? null;
  if (!open) return null;
  const inDrive = open.files.filter((file) => file.state === "done");
  const uploading = open.files.filter((file) => file.state === "uploading").length;
  const block = markDoneBlock(uploading);
  if (inDrive.length === 0 && !block) return null;
  const bytes = inDrive.reduce((sum, file) => sum + file.size, 0);
  return (
    <div className="flex min-w-0 flex-col gap-2" data-slot="handin-done-line">
      {block ? (
        <p className="bg-info-soft rounded-md px-3 py-2 text-sm" role="status">
          <span className="text-info font-medium">{block}</span>
        </p>
      ) : null}
      <p className="border-border flex min-w-0 items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm">
        <span className="font-medium">
          Hand-in v{open.version} · {inDrive.length === 1 ? "1 file" : `${inDrive.length} files`}
        </span>
        <span className="text-muted-foreground tabular-nums">
          {formatSize(bytes)}
          {block ? "" : " · all in Drive"}
        </span>
      </p>
    </div>
  );
}
