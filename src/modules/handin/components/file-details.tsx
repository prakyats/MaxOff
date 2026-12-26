"use client";

import type { ReactNode } from "react";

import { DetailRow, RowTile } from "@/core/ui/composites/detail-row";
import { OpenElsewhere, WholeName } from "@/core/ui/composites/quiet-row";
import { StatusBadge } from "@/core/ui/composites/status-badge";
import { Button } from "@/core/ui/primitives/button";

import { typeLabel } from "../domain/files";
import {
  byFolderAndName,
  type ListedFile,
  rowWords,
  type UploadRow,
  uploadRows,
} from "../domain/rows";
import { formatSize } from "../domain/summary";

import { CAREFUL, RowActions, toneOf } from "./file-rows";
import type { Files } from "./use-files";

const LINE = "border-border flex min-w-0 border-t first:border-t-0";
const NONE: ReadonlySet<string> = new Set();

/**
 * A task's files in the Uploads panel, one row each with everything the card leaves out: the name in
 * Drive, the size, who added it and when, what it still waits for, and what can be done with it.
 */
export function FileDetails({
  rows,
  onLeave,
  onAgain,
}: {
  rows: readonly UploadRow[];
  onLeave: (row: UploadRow) => void;
  onAgain: (row: UploadRow) => void;
}) {
  return rows.map((row) => (
    <li key={row.key} className={LINE} data-slot="uploads-file-details">
      <DetailRow
        mark={<RowTile>{typeLabel(row.name)}</RowTile>}
        title={<WholeName name={row.driveName ?? row.name} />}
        line={facts(row)}
        tone={toneOf(row)}
        note={marksOf(row)}
        action={
          <>
            <RowActions row={row} last={!row.href} onLeave={onLeave} onAgain={onAgain} />
            {row.href ? (
              <OpenElsewhere
                href={row.href}
                label={`Open ${row.driveName ?? row.name} in Drive`}
                className="-mr-3"
              />
            ) : null}
          </>
        }
      />
    </li>
  ));
}

/** A version handed in before: its files as they are, nothing to do with them. */
export function EarlierFiles({ files }: { files: readonly ListedFile[] }) {
  return (
    <FileDetails
      rows={uploadRows({ listed: files, sending: [], leaving: NONE, open: false }).map((row) => ({
        ...row,
        canLeaveOut: false,
      }))}
      onLeave={() => undefined}
      onAgain={() => undefined}
    />
  );
}

/** "8.4 MB · Rohan · 5:38 pm", its folder first when it came in one. */
function facts(row: UploadRow): string {
  return [
    row.relativePath,
    formatSize(row.size),
    row.mine ? "You" : row.by,
    row.status === "in" ? row.at : rowWords(row),
    row.why,
    row.note,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** What a reviewer should know about a file, only when there is something. */
function marksOf(row: UploadRow): ReactNode {
  const redo = row.redoneIn !== null ? `Redone in v${row.redoneIn}` : row.redo ? "To redo" : null;
  if (!redo && !row.careful && !row.afterHandin) return null;
  return (
    <span className="mt-0.5 flex flex-wrap gap-1">
      {redo ? (
        <StatusBadge status="redo" tone={row.redoneIn === null ? "info" : "neutral"} label={redo} />
      ) : null}
      {row.afterHandin ? (
        <StatusBadge status="after" tone="neutral" label="Arrived after Mark done" />
      ) : null}
      {row.careful ? <StatusBadge status="risky" tone="neutral" label={CAREFUL} /> : null}
    </span>
  );
}

/** The files left out of the version, with Put back until it is marked done. */
export function LeftOutFiles({
  files,
  actions,
}: {
  files: readonly ListedFile[];
  actions: Pick<Files, "putBack" | "finishCleanup" | "busy">;
}) {
  return [...files].sort(byFolderAndName).map((file) => {
    const name = file.driveName ?? file.name;
    const busy = actions.busy.has(file.id);
    return (
      <li key={file.id} className={LINE} data-slot="uploads-left-out-file">
        <DetailRow
          mark={<RowTile>{typeLabel(file.name)}</RowTile>}
          title={<WholeName name={name} />}
          line={[
            file.relativePath,
            formatSize(file.size),
            file.by,
            file.leftOutBy ? `left out by ${file.leftOutBy}` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
          note={file.note}
          action={
            file.canRetry ? (
              <Button
                variant="secondary"
                className="h-11 md:h-(--button-h)"
                data-slot="uploads-finish-cleanup"
                aria-label={`Try again: ${name}`}
                pending={busy}
                pendingLabel="Trying again…"
                onClick={() => void actions.finishCleanup(file.id, name)}
              >
                Try again
              </Button>
            ) : file.canPutBack ? (
              <Button
                variant="secondary"
                className="h-11 md:h-(--button-h)"
                data-slot="uploads-put-back"
                aria-label={`Put back ${name}`}
                pending={busy}
                pendingLabel="Putting back…"
                onClick={() => void actions.putBack(file.id, name)}
              >
                Put back
              </Button>
            ) : null
          }
        />
      </li>
    );
  });
}
