"use client";

import { FileIcon, FilesIcon, XIcon } from "lucide-react";

import { cn } from "@/core/lib/utils";
import {
  CutName,
  OpenElsewhere,
  QuietRow,
  type RowTone,
  WholeName,
  WorkingRow,
} from "@/core/ui/composites/quiet-row";
import { Button } from "@/core/ui/primitives/button";

import {
  firstRows,
  isComing,
  needsViewer,
  restWords,
  rowWords,
  type UploadRow,
} from "../domain/rows";
import { formatSize } from "../domain/summary";

/**
 * A task's files on its calm Uploads card (v5.5), at most a few by name; the rest are one tap in, and so
 * is everything about each (`onOpen`: the panel), whoever looks. `full`: whoever does the work reads each
 * file's size and where it is, with ✕ on what they may leave out. Everyone else reads a name, and a quiet
 * word only while it isn't in, or to be careful with it; `naming` adds whose it is (an Admin waits for
 * people, the Owner for files). ↗ is there for whoever may open it in Drive.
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
          <FullRow key={row.key} row={row} onOpen={onOpen} onLeave={onLeave} onAgain={onAgain} />
        ) : (
          <QuietRow
            key={row.key}
            slot="uploads-file"
            mark={<FileIcon className="size-4" />}
            // A name to be careful with is never cut.
            name={
              row.careful ? (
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

/** Said on a file that can be opened from the row, when it is one to be careful with. */
export const CAREFUL = "Check before opening";

/** A word only while a file isn't in, when it came too late to count, or before it is opened. */
function quietWord(row: UploadRow, naming: boolean): string | null {
  if (row.status === "in") {
    const said = [row.afterHandin ? rowWords(row) : null, row.careful ? CAREFUL : null];
    return said.filter(Boolean).join(" · ") || null;
  }
  if (row.status === "removed") return rowWords(row);
  return naming && !row.mine ? `${row.by} · ${rowWords(row)}` : rowWords(row);
}

function FullRow({
  row,
  onOpen,
  onLeave,
  onAgain,
}: {
  row: UploadRow;
  onOpen: () => void;
  onLeave: (row: UploadRow) => void;
  onAgain: (row: UploadRow) => void;
}) {
  const line = [
    row.mine ? formatSize(row.size) : row.by,
    rowWords(row),
    row.why,
    row.href !== null && row.careful ? CAREFUL : null,
  ]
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
      opens={{ label: `${row.name}, ${line}`, onOpen }}
      action={
        <>
          <RowActions row={row} last={!row.href} onLeave={onLeave} onAgain={onAgain} />
          {row.href ? (
            <OpenElsewhere
              href={row.href}
              label={`Open ${row.name} in Drive`}
              className="-my-1.5 max-md:-mr-2.5 md:my-0 md:size-(--button-h)"
            />
          ) : null}
        </>
      }
    />
  );
}

/** Try again, and ✕ to leave it out: the same buttons on the card and in the panel. */
export function RowActions({
  row,
  last,
  onLeave,
  onAgain,
}: {
  row: UploadRow;
  /** Nothing follows, so ✕ may reach past the row's edge; before ↗ each keeps its own 44 px. */
  last: boolean;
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
          className="h-11 md:h-(--button-h)"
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
          className={cn(
            "text-muted-foreground -my-1.5 size-11 shrink-0 md:my-0 md:size-(--button-h)",
            last && "max-md:-mr-2.5",
          )}
        >
          <XIcon aria-hidden />
        </Button>
      ) : null}
    </span>
  );
}
