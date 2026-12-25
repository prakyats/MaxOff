"use client";

import type { Whose } from "@/modules/handin/components/adding";
import { useOnlyHere } from "@/modules/handin/components/use-only-here";

/**
 * The lines of `UploadsDoneSummary`, with the files only this device knows of: refused before MaxOff made a
 * row for them (the studio's Drive nearly full), they are on the card in red and stay behind as well.
 */
export function DoneLines({
  whose,
  waits,
  copying,
  short,
  behind: known,
  behindKeys,
  sending,
  count,
  size,
}: {
  /** Whose files the card holds, for the version being handed in. */
  whose: Whose;
  /** What Mark done still waits for: files on their way, a pasted link being copied. */
  waits: readonly string[];
  /** One of those is a pasted link: its files aren't counted yet, so nothing is counted. */
  copying: boolean;
  /** Which pasted Drive links go in only in part. */
  short: readonly string[];
  /** How many MaxOff knows won't go with it, and which of those are the viewer's own. */
  behind: number;
  behindKeys: readonly string[];
  /** Someone is still sending by the upload link. */
  sending: boolean;
  /** "2 files, and 6 by link"; null when nothing is in. */
  count: string | null;
  size: string | null;
}) {
  const behind = known + useOnlyHere(whose, behindKeys);
  if (count === null && waits.length === 0 && short.length === 0 && !sending && behind === 0)
    return null;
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
      {count !== null && !copying ? (
        <p className="border-border flex min-w-0 items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm">
          <span className="font-medium">{count}</span>
          <span className="text-muted-foreground shrink-0 tabular-nums">
            {[
              size,
              waits.length > 0 || behind > 0 || short.length > 0 || sending ? null : "all in Drive",
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </p>
      ) : null}
    </div>
  );
}
