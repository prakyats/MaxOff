"use client";

import { ChevronDownIcon, ExternalLinkIcon, FileIcon } from "lucide-react";
import { useCallback, useRef, useState } from "react";

import type { Result } from "@/core/errors";
import { getInBackground } from "@/core/http/background";
import { cn } from "@/core/lib/utils";
import { ErrorText } from "@/core/ui/composites/error-text";
import { Button } from "@/core/ui/primitives/button";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import type { HandinRead } from "../data/handin";
import { isRiskyName } from "../domain/files";
import { statusOf } from "../domain/summary";

/** A task's hand-in versions (v5.0), as the task page's Hand-in card reads them. */
const VERSIONS_URL = "/api/handin/versions";
/** More files than this (and one) fold behind "Show all n", so the panel's buttons stay in reach. */
const SHOWN = 5;

/**
 * The hand-ins a review panel shows, by task: one is read when its row is about to be opened, never
 * with the list. `read` asks once; a failed one is asked again by the next call.
 */
export function useHandinReads() {
  const [reads, setReads] = useState<Readonly<Record<string, Result<HandinRead>>>>({});
  const asked = useRef<Set<string>>(new Set());
  const read = useCallback((taskId: string) => {
    if (asked.current.has(taskId)) return;
    asked.current.add(taskId);
    void getInBackground<HandinRead>(VERSIONS_URL, { task: taskId }).then((result) => {
      if (!result.ok) asked.current.delete(taskId);
      setReads((current) => ({ ...current, [taskId]: result }));
    });
  }, []);
  return { reads, read };
}

const FILE_ROW = "flex min-h-11 w-full min-w-0 items-center gap-2.5 px-3 py-1.5 text-left text-sm";
const FILE_FOCUS =
  "focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset";

/**
 * The files a hand-in holds, in the Owner's review panel (owner 18 Dec 2026: the reviewer had to open
 * the task to see them; approved 22 Dec 2026): one line each, by name, opening in Drive. Until they are
 * read the same number of lines stands there, so nothing moves when they arrive.
 */
export function ReviewFiles({
  count,
  submissionId,
  read,
  onRetry,
}: {
  /** How many the list already counted (`countHandinFiles`). */
  count: number;
  submissionId: string;
  read: Result<HandinRead> | undefined;
  onRetry: () => void;
}) {
  const [all, setAll] = useState(false);
  const version = read?.ok
    ? read.data.versions.find((candidate) => candidate.submissionId === submissionId)
    : undefined;
  // What the count counts: in Drive, or removed there since.
  const files = (version?.files ?? []).filter(
    (file) => file.state === "done" || file.state === "missing_in_drive",
  );
  const total = read?.ok ? files.length : count;
  if (total === 0) return null;
  const folds = !all && total > SHOWN + 1;
  return (
    <section data-slot="review-files" className="flex flex-col gap-1.5">
      <div className="flex min-h-11 items-center justify-between gap-3 md:min-h-7">
        <h3 className="font-medium">
          Files <span className="text-muted-foreground font-normal tabular-nums">· {total}</span>
        </h3>
        {version?.folderId ? (
          <a
            href={`https://drive.google.com/drive/folders/${encodeURIComponent(version.folderId)}`}
            target="_blank"
            rel="noreferrer"
            data-slot="review-files-folder"
            className="pressable text-muted-foreground focus-visible:ring-ring -me-1 inline-flex min-h-11 items-center gap-1.5 rounded-md px-1 outline-none focus-visible:ring-2 md:min-h-7"
          >
            Open in Drive
            <ExternalLinkIcon aria-hidden className="size-3.5" />
          </a>
        ) : null}
      </div>
      {read && !read.ok ? (
        <div className="flex min-h-11 items-center justify-between gap-3">
          <ErrorText slot="review-files-error">Couldn&apos;t load the files.</ErrorText>
          <Button variant="secondary" onClick={onRetry} className="shrink-0">
            Try again
          </Button>
        </div>
      ) : (
        <ul className="border-border divide-border divide-y overflow-hidden rounded-lg border">
          {read === undefined
            ? Array.from({ length: folds ? SHOWN : total }, (_, index) => (
                <li key={index} className={FILE_ROW} aria-hidden>
                  <Skeleton className="size-4 shrink-0 rounded" />
                  <Skeleton className="h-3.5 w-44 max-w-full" />
                </li>
              ))
            : null}
          {(folds ? files.slice(0, SHOWN) : files).map((file) => {
            // As on the task page: a file removed in Drive opens nothing, and a program or a web
            // page says to look first.
            const note =
              file.state === "missing_in_drive"
                ? statusOf(file.state).label
                : isRiskyName(file.name)
                  ? "Check before opening"
                  : null;
            const line = (
              <>
                <FileIcon aria-hidden className="text-muted-foreground size-4 shrink-0" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="[overflow-wrap:anywhere]">{file.name}</span>
                  {note ? <span className="text-muted-foreground text-xs">{note}</span> : null}
                </span>
              </>
            );
            return (
              <li key={file.id} data-slot="review-file" data-state={file.state}>
                {file.driveFileId && file.state === "done" ? (
                  <a
                    href={`https://drive.google.com/file/d/${encodeURIComponent(file.driveFileId)}/view`}
                    target="_blank"
                    rel="noreferrer"
                    className={cn("pressable-row", FILE_ROW, FILE_FOCUS)}
                  >
                    {line}
                    <ExternalLinkIcon
                      aria-hidden
                      className="text-muted-foreground size-3.5 shrink-0"
                    />
                  </a>
                ) : (
                  <span className={FILE_ROW}>{line}</span>
                )}
              </li>
            );
          })}
          {folds ? (
            <li>
              <button
                type="button"
                onClick={() => setAll(true)}
                // Before the files are in there is nothing more to show.
                disabled={!read}
                data-slot="review-files-all"
                className={cn(
                  "pressable-row text-muted-foreground justify-between",
                  FILE_ROW,
                  FILE_FOCUS,
                )}
              >
                Show all {total}
                <ChevronDownIcon aria-hidden className="text-faint size-4 shrink-0" />
              </button>
            </li>
          ) : null}
        </ul>
      )}
    </section>
  );
}
