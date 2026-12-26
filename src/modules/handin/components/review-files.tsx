"use client";

import { ChevronDownIcon, ExternalLinkIcon, FileIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import type { Result } from "@/core/errors";
import { getInBackground, postInBackground } from "@/core/http/background";
import { cn } from "@/core/lib/utils";
import { ErrorText } from "@/core/ui/composites/error-text";
import { Button } from "@/core/ui/primitives/button";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import type { HandinRead } from "../data/handin";
import { linkName, notCopied } from "../domain/drive-rows";
import { isRiskyName } from "../domain/files";

import { copyHref, LinkMark } from "./drive-link-rows";

/** A task's hand-in versions (v5.0), as the task page's Hand-in card reads them. */
const VERSIONS_URL = "/api/handin/versions";
/** Are they still in Drive: asked when a reviewer opens the files (WORKFLOWS §5C). */
const CHECK_URL = "/api/handin/check";
/** More files than this (and one) fold behind "Show all n", so the panel's buttons stay in reach. */
const SHOWN = 5;

/** A hand-in as it waits for its decision: the task, the version handed in, and its files as counted. */
export type HandinRef = { taskId: string; submissionId: string; count: number };

/** The hand-ins a review panel shows, by the version handed in (`useHandinReads`). */
export type HandinReads = {
  /** What was read of this version; undefined until it is in, and while Try again tries. */
  of: (handin: HandinRef) => Result<HandinRead> | undefined;
  /**
   * Reads it, once for each version (a task sent back and handed in again is a new one), and again when
   * the list counts other files than it did then (one was still on its way).
   */
  read: (handin: HandinRef) => void;
  /** Reads it anew; what is on screen stays meanwhile. */
  again: (handin: HandinRef) => void;
  /** Reads it anew, from the start: Try again shows that it is trying. */
  retry: (handin: HandinRef) => void;
};

/** One hand-in is read when its row is about to be opened, never with the list. */
export function useHandinReads(): HandinReads {
  const [reads, setReads] = useState<Readonly<Record<string, Result<HandinRead>>>>({});
  /** How many files the list counted when each version was last asked for. */
  const asked = useRef<Map<string, number>>(new Map());
  const again = useCallback(({ taskId, submissionId, count }: HandinRef) => {
    asked.current.set(submissionId, count);
    void getInBackground<HandinRead>(VERSIONS_URL, { task: taskId }).then((result) => {
      if (!result.ok) asked.current.delete(submissionId);
      setReads((current) =>
        !result.ok && current[submissionId]?.ok ? current : { ...current, [submissionId]: result },
      );
    });
  }, []);
  const read = useCallback(
    (handin: HandinRef) => {
      if (asked.current.get(handin.submissionId) !== handin.count) again(handin);
    },
    [again],
  );
  const retry = useCallback(
    (handin: HandinRef) => {
      setReads((current) => {
        const next = { ...current };
        delete next[handin.submissionId];
        return next;
      });
      again(handin);
    },
    [again],
  );
  return { of: (handin) => reads[handin.submissionId], read, again, retry };
}

const FILE_ROW = "flex min-h-11 w-full min-w-0 items-center gap-2.5 px-3 py-1.5 text-left text-sm";
const FILE_FOCUS =
  "focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset";

/**
 * The files a hand-in holds, in the Owner's review panel (owner 18 Dec 2026: the reviewer had to open
 * the task to see them; approved 22 Dec 2026): one line each, by name, opening in Drive. Until they are
 * read the same number of lines stands there, so nothing moves when they arrive. A pasted Drive link is one line,
 * whatever is behind it (v5.5).
 */
export function ReviewFiles({ handin, reads }: { handin: HandinRef; reads: HandinReads }) {
  const [all, setAll] = useState(false);
  const { taskId, submissionId, count } = handin;
  const read = reads.of(handin);
  const latest = useRef({ handin, reads });
  useEffect(() => {
    latest.current = { handin, reads };
  });
  useEffect(() => {
    const now = latest.current;
    now.reads.read(now.handin);
    // "Removed in Drive", as the task page's card asks once it is on screen: each file at most every ten
    // minutes, and a check that fails changes nothing.
    let live = true;
    void postInBackground<{ checked: number }>(CHECK_URL, { taskId }).then((result) => {
      if (live && result.ok && result.data.checked > 0) {
        latest.current.reads.again(latest.current.handin);
      }
    });
    return () => {
      live = false;
    };
  }, [taskId, submissionId]);
  const version = read?.ok
    ? read.data.versions.find((candidate) => candidate.submissionId === submissionId)
    : undefined;
  // Read, but this version is not in it: as good as not read, never "no files".
  const failed = read !== undefined && version === undefined;
  // What the count counts: handed in with the version, in Drive or removed there since; those that came by the
  // upload link too, unless they came after Mark done.
  const files = (version?.files ?? []).filter((file) => file.handedIn);
  // The read lists the first 200 that came by link, and says how many there are.
  const unlisted = Math.max(
    0,
    (version?.link?.files ?? 0) - files.filter((file) => file.link).length,
  );
  // Counted as they were handed in; what came in since isn't part of it (`handin_counts`).
  const links = (version?.driveLinks ?? [])
    .map((link) => ({ link, files: link.filesCopied - link.filesLate }))
    .filter((one) => one.link.state !== "left_out" && one.files > 0);
  const total = version
    ? files.length + unlisted + links.reduce((sum, one) => sum + one.files, 0)
    : count;
  if (total === 0) return null;
  const lines = version ? links.length + files.length + unlisted : count;
  const folds = !all && lines > SHOWN + 1;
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
      {failed ? (
        <div className="flex min-h-11 items-center justify-between gap-3">
          <ErrorText slot="review-files-error">Couldn&apos;t load the files.</ErrorText>
          <Button variant="secondary" onClick={() => reads.retry(handin)} className="shrink-0">
            Try again
          </Button>
        </div>
      ) : (
        <ul className="border-border divide-border divide-y overflow-hidden rounded-lg border">
          {read === undefined
            ? Array.from({ length: folds ? SHOWN : lines }, (_, index) => (
                <li key={index} className={FILE_ROW} aria-hidden>
                  <Skeleton className="size-4 shrink-0 rounded" />
                  <Skeleton className="h-3.5 w-44 max-w-full" />
                </li>
              ))
            : null}
          {links.map(({ link, files: many }) => {
            const missing = notCopied(link);
            const note = [
              link.kind === "folder" ? `${many} ${many === 1 ? "file" : "files"}` : null,
              link.missing ? "Removed in Drive" : missing > 0 ? `${missing} not copied` : null,
            ]
              .filter(Boolean)
              .join(" · ");
            const href = copyHref(link);
            const line = (
              <>
                <LinkMark link={link} className="text-muted-foreground size-4 shrink-0" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="[overflow-wrap:anywhere]">{linkName(link)}</span>
                  {note ? <span className="text-muted-foreground text-xs">{note}</span> : null}
                </span>
              </>
            );
            return (
              <li key={link.id} data-slot="review-drive-link">
                {href ? (
                  <a
                    href={href}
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
          {(folds ? files.slice(0, Math.max(0, SHOWN - links.length)) : files).map((file) => {
            // As on the task page: a file removed in Drive opens nothing, and a program or a web
            // page says to look first.
            const says =
              file.state === "missing_in_drive"
                ? "Removed in Drive"
                : isRiskyName(file.name)
                  ? "Check before opening"
                  : null;
            // Its folder first, as on the task page: two cameras' "C0001.MP4" are told apart.
            const note = [file.relativePath, says].filter(Boolean).join(" · ");
            const line = (
              <>
                <FileIcon aria-hidden className="text-muted-foreground size-4 shrink-0" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="[overflow-wrap:anywhere]">{file.name}</span>
                  {note ? (
                    <span className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
                      {note}
                    </span>
                  ) : null}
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
          ) : unlisted > 0 ? (
            <li className={cn("text-muted-foreground", FILE_ROW)}>{unlisted} more in Drive</li>
          ) : null}
        </ul>
      )}
    </section>
  );
}
