"use client";

import { FileIcon, FilesIcon, XIcon } from "lucide-react";

import { sizeWords } from "@/core/lib/size-words";
import {
  CutName,
  QuietRow,
  type RowTone,
  WholeName,
  WorkingRow,
} from "@/core/ui/composites/quiet-row";
import { Button } from "@/core/ui/primitives/button";

import { isRiskyName } from "../domain/files";
import {
  firstRows,
  isComing,
  needsViewer,
  restWords,
  rowWords,
  type UploadRow,
} from "../domain/rows";

/**
 * A task's files on its calm Uploads card (v5.5), at most a few by name; the rest are one tap in.
 * `full`: whoever does the work reads each file's size and where it is, with ✕ on what they may leave
 * out. Everyone else reads a name, and a quiet word only while it isn't in; `naming` adds whose it is (an Admin waits
 * for people, the Owner for files).
 */
export function FileRows({
  rows,
  recent,
  full,
  naming,
  onOpen,
  onLeave,
  onAgain,
}: {
  rows: readonly UploadRow[];
  /** The files picked on this visit. */
  recent: ReadonlySet<string>;
  full: boolean;
  naming: boolean;
  onOpen: () => void;
  onLeave: (row: UploadRow) => void;
  onAgain: (row: UploadRow) => void;
}) {
  const { shown, rest } = firstRows(rows, recent);
  const more = restWords(rest);
  return (
    <>
      {shown.map((row) =>
        full ? (
          <FullRow key={row.key} row={row} onLeave={onLeave} onAgain={onAgain} />
        ) : (
          <QuietRow
            key={row.key}
            slot="uploads-file"
            mark={<FileIcon className="size-4" />}
            // A name to be careful with is never cut.
            name={
              isRiskyName(row.name) ? (
                <span className="py-1 font-medium [overflow-wrap:anywhere]">
                  <WholeName name={row.name} />
                </span>
              ) : (
                <CutName name={row.name} />
              )
            }
            label={row.name}
            state={quietWord(row, naming)}
            tone={toneOf(row)}
            href={row.href}
            onOpen={onOpen}
          />
        ),
      )}
      {rest.length > 0 ? (
        <QuietRow
          slot="uploads-more"
          mark={<FilesIcon className="size-4" />}
          name={<span className="text-muted-foreground">{rest.length} more files</span>}
          label={`${rest.length} more files`}
          state={more?.words ?? null}
          tone={more?.wrong ? "danger" : "quiet"}
          onOpen={onOpen}
        />
      ) : null}
    </>
  );
}

/** Red only where the viewer has to act: their own file that isn't in. */
export function toneOf(row: UploadRow): RowTone {
  return needsViewer(row) ? "danger" : "quiet";
}

/** A word only while a file isn't in, or when it came too late to count. */
function quietWord(row: UploadRow, naming: boolean): string | null {
  if (row.status === "in") return row.afterHandin ? "Arrived after Mark done" : null;
  if (row.status === "removed") return rowWords(row);
  return naming && !row.mine ? `${row.by} · ${rowWords(row)}` : rowWords(row);
}

function FullRow({
  row,
  onLeave,
  onAgain,
}: {
  row: UploadRow;
  onLeave: (row: UploadRow) => void;
  onAgain: (row: UploadRow) => void;
}) {
  const line = [row.mine ? sizeWords(row.size) : row.by, rowWords(row), row.why]
    .filter(Boolean)
    .join(" · ");
  return (
    <WorkingRow
      slot="uploads-file"
      data={{ "data-state": row.status, "data-known": row.id === null ? undefined : "" }}
      mark={<FileIcon className="size-4" />}
      name={<WholeName name={row.name} />}
      line={line}
      tone={toneOf(row)}
      action={<RowActions row={row} onLeave={onLeave} onAgain={onAgain} />}
    />
  );
}

/** Try again, and ✕ to leave it out: the same buttons on the card and in the panel. */
export function RowActions({
  row,
  onLeave,
  onAgain,
}: {
  row: UploadRow;
  onLeave: (row: UploadRow) => void;
  onAgain: (row: UploadRow) => void;
}) {
  const again = row.sendAgain && !isComing(row);
  if (!again && !row.canLeaveOut) return null;
  return (
    <span className="flex shrink-0 items-center">
      {again ? (
        <Button
          variant="secondary"
          className="h-11 md:h-8"
          data-slot="uploads-again"
          aria-label={`Try again: ${row.name}`}
          onClick={() => onAgain(row)}
        >
          Try again
        </Button>
      ) : null}
      {row.canLeaveOut ? (
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Leave out ${row.name}`}
          data-slot="uploads-leave-out"
          onClick={() => onLeave(row)}
          className="text-muted-foreground -my-1.5 size-11 shrink-0 max-md:-mr-2.5 md:my-0 md:size-8"
        >
          <XIcon aria-hidden />
        </Button>
      ) : null}
    </span>
  );
}
