"use client";

import { ExternalLinkIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { getInBackground, postInBackground } from "@/core/http/background";
import { systemClock } from "@/core/time";
import { ConfirmDialog } from "@/core/ui/composites/confirm-dialog";
import { ErrorText } from "@/core/ui/composites/error-text";
import { PersonAvatar } from "@/core/ui/composites/person-avatar";
import { StatusBadge } from "@/core/ui/composites/status-badge";
import { Button } from "@/core/ui/primitives/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/core/ui/primitives/sheet";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { toastResult } from "@/core/ui/toast";

import { eraseUploaderNetwork } from "../actions/links";
import type { UploaderSheet, UploaderSheetFile } from "../domain/card";
import { DRIVE_CHECK_BATCH } from "../domain/limits";
import { showMoreWords } from "../domain/show-more";
import {
  browserWords,
  checkBeforeOpening,
  driveFileUrl,
  fileChip,
  fileLine,
  fileNotes,
  fileTag,
  removedGroupWords,
  sheetGroups,
  uploaderLine,
} from "../domain/panel-view";
import { FileName } from "./file-name";

/** Rows the sheet draws at first, and each "Show more" adds. */
const SHEET_ROWS = 200;

/**
 * One uploader's files (v4.5, WORKFLOWS §5B.3; sample §5 "One uploader's files"): each file's full
 * name, size and state, "Check before opening" on programs and web pages (Q13), Removed in Drive
 * (grey, Q7), Open in Drive on a received file. Read when it opens (`/api/uploads/sheet`); once
 * on screen it asks Drive about its received files (`/api/uploads/drive-check`), never on the task
 * page's first render. The IP and browser for the Owner only (Q12).
 */
export function UploaderSheetView({
  uploaderId,
  network,
  onOpenChange,
}: {
  uploaderId: string | null;
  network: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [sheet, setSheet] = useState<UploaderSheet | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [erase, setErase] = useState(false);
  const [rows, setRows] = useState(SHEET_ROWS);
  // The removed group (G3): a view control, never a history entry.
  const [removedOpen, setRemovedOpen] = useState(false);

  useEffect(() => {
    if (!uploaderId) return;
    let gone = false;
    void (async () => {
      const read = await getInBackground<UploaderSheet>("/api/uploads/sheet", {
        uploader: uploaderId,
      });
      if (gone) return;
      if (!read.ok) {
        setFailed(true);
        return;
      }
      setSheet(read.data);
      const received = read.data.files
        .filter((file) => file.state === "done" || file.state === "missing_in_drive")
        .filter((file) => file.driveFileId && file.inCurrentAccount)
        .map((file) => file.id);
      // In turns of DRIVE_CHECK_BATCH (review 1, M3: a 757-file sheet was refused whole), the
      // sheet updating after each. A file found removed frees the 10-minute wait of the task's
      // other files (v4.5.1 F1, `upload_drive_seen`), so one more pass asks about the turns
      // before it: a binned folder never shows "Done" beside "Removed in Drive".
      const removedIn = (data: UploaderSheet) =>
        data.files.filter((file) => file.state === "missing_in_drive").length;
      let removed = removedIn(read.data);
      for (let pass = 0; pass < 2 && !gone; pass += 1) {
        let more = false;
        for (let at = 0; at < received.length && !gone; at += DRIVE_CHECK_BATCH) {
          const checked = await postInBackground<UploaderSheet>("/api/uploads/drive-check", {
            uploaderId,
            fileIds: received.slice(at, at + DRIVE_CHECK_BATCH),
          });
          if (gone) return;
          if (!checked.ok) return;
          setSheet(checked.data);
          // A newly removed file freed the wait of files this pass may already have passed (in an
          // earlier turn, or this one): the next pass claims only those.
          const now = removedIn(checked.data);
          if (now > removed) more = true;
          removed = now;
        }
        if (!more) break;
      }
    })();
    return () => {
      gone = true;
      setSheet(null);
      setFailed(false);
      setRemovedOpen(false);
    };
  }, [uploaderId, attempt]);

  const now = systemClock();
  const shown = sheet && sheet.uploader.id === uploaderId ? sheet : null;
  const u = shown?.uploader;

  return (
    <Sheet open={uploaderId !== null} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        data-slot="uploader-sheet"
        // The foot clears the home indicator and a short laptop window's edge (walk, 10 Dec 2026).
        className="max-h-[85dvh] gap-0 overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))] md:mx-auto md:max-w-2xl"
      >
        <SheetHeader className="gap-1.5">
          <SheetTitle className="flex min-w-0 items-center gap-2">
            {u ? (
              <>
                <PersonAvatar person={{ id: u.id, name: u.name, avatarFileId: null }} size={28} />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {`${u.name} · ${shown.files.length} ${shown.files.length === 1 ? "file" : "files"}`}
                </span>
              </>
            ) : (
              "Files"
            )}
          </SheetTitle>
          {u ? (
            <SheetDescription className="flex flex-col items-start gap-1.5">
              <span data-slot="uploader-line">{uploaderLine(shown, now)}</span>
              {network && (u.ip || u.userAgent) ? (
                // The browser in words; its full description behind Details (walk, 10 Dec 2026).
                <span data-slot="uploader-network" className="flex flex-col gap-1 text-xs">
                  <span>
                    {u.ip ? `IP ${u.ip}` : null}
                    {u.ip && u.userAgent ? " · " : null}
                    {u.userAgent ? browserWords(u.userAgent) : null}
                  </span>
                  {u.userAgent ? (
                    <details data-slot="uploader-agent">
                      <summary className="pressable inline-flex min-h-11 cursor-pointer items-center underline underline-offset-4 md:min-h-0">
                        Details
                      </summary>
                      <span className="block break-all">{u.userAgent}</span>
                    </details>
                  ) : null}
                </span>
              ) : null}
              {network && u.networkErasedAt ? (
                <span className="text-xs">IP and device details erased.</span>
              ) : null}
            </SheetDescription>
          ) : (
            <SheetDescription className="sr-only">One uploader&apos;s files</SheetDescription>
          )}
        </SheetHeader>

        {failed ? (
          <div className="flex flex-col items-start gap-3 px-(--sheet-p) pb-6">
            <ErrorText slot="uploader-error">These files couldn&apos;t be loaded.</ErrorText>
            <Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
              Retry
            </Button>
          </div>
        ) : !shown ? (
          <SheetSkeleton />
        ) : (
          <>
            {/* At most SHEET_ROWS drawn (review 1, N3): a 757-file uploader never paints them all.
                The files removed in Drive come after, folded (v4.5.1 G3), open when nothing else
                is left to show. */}
            {(() => {
              const { current, removed } = sheetGroups(shown.files);
              const openRemoved = removedOpen || current.length === 0;
              const list = openRemoved ? [...current, ...removed] : current;
              return (
                <>
                  <ul className="pb-4" data-slot="uploader-files">
                    {list.slice(0, rows).map((file) => (
                      <FileRow key={file.id} file={file} now={now} />
                    ))}
                  </ul>
                  {list.length > rows ? (
                    <div className="px-(--sheet-p) pb-4">
                      <Button
                        variant="secondary"
                        onClick={() => setRows((n) => n + SHEET_ROWS)}
                        data-slot="uploader-more"
                      >
                        {showMoreWords(SHEET_ROWS, list.length - rows)}
                      </Button>
                    </div>
                  ) : null}
                  {removed.length > 0 && current.length > 0 ? (
                    <div className="px-(--sheet-p) pb-4">
                      <Button
                        variant="secondary"
                        aria-expanded={openRemoved}
                        onClick={() => setRemovedOpen((open) => !open)}
                        data-slot="uploader-removed-toggle"
                      >
                        {openRemoved
                          ? `Hide the ${removedGroupWords(removed.length)}`
                          : `Show the ${removedGroupWords(removed.length)}`}
                      </Button>
                    </div>
                  ) : null}
                </>
              );
            })()}
          </>
        )}

        {network && u && !u.networkErasedAt ? (
          <div className="border-border border-t px-(--sheet-p) py-3">
            <Button variant="secondary" onClick={() => setErase(true)} data-slot="uploader-erase">
              Erase IP and device details now
            </Button>
          </div>
        ) : null}
        <ConfirmDialog
          open={erase}
          onOpenChange={setErase}
          title="Erase this uploader's IP and device details?"
          description="Removes the IP address, browser and device kept for this uploader. Their name and file list stay with the task. While the link still works, their own page still recognises them; that goes too once the link stops. This can't be undone."
          confirmLabel="Erase details"
          destructive
          onConfirm={async () => {
            if (!u) return;
            const result = await eraseUploaderNetwork({ uploaderId: u.id });
            if (toastResult(result, { success: "IP and device details erased" })) {
              setAttempt((n) => n + 1);
            }
          }}
        />
      </SheetContent>
    </Sheet>
  );
}

function FileRow({ file, now }: { file: UploaderSheetFile; now: Date }) {
  const chip = fileChip(file);
  const notes = fileNotes(file);
  const risky = checkBeforeOpening(file.name);
  const openable = file.state === "done" && file.driveFileId !== null;
  return (
    <li
      // A grid: on a phone the chips sit under the name, so the name keeps the row's width; from
      // md they take their own column (release review, 26 Nov).
      className="border-border grid min-h-15 min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-t px-(--sheet-p) py-2.5 first:border-t-0 md:grid-cols-[auto_minmax(0,1fr)_auto_auto]"
      data-slot="uploader-file"
      data-state={file.state}
    >
      <span
        aria-hidden
        className="bg-muted text-muted-foreground row-span-2 grid size-9 shrink-0 place-items-center self-start rounded-lg text-xs font-semibold md:row-span-1 md:self-center"
      >
        {fileTag(file.name)}
      </span>
      <span className="col-start-2 row-start-1 flex min-w-0 flex-col gap-1">
        {/* As text only (plan D2, D3), cut in the middle on one line (walk, 10 Dec 2026). */}
        <FileName name={file.name} slot="uploader-file-name" />
        {file.relativePath ? (
          <span className="text-faint text-xs [overflow-wrap:anywhere]">{file.relativePath}</span>
        ) : null}
        <span className="text-muted-foreground text-xs">{fileLine(file, now)}</span>
        {notes.map((note) => (
          <span key={note} className="text-muted-foreground text-xs">
            {note}
          </span>
        ))}
      </span>
      <span className="col-start-2 row-start-2 flex flex-wrap gap-1 md:col-start-3 md:row-start-1 md:flex-col md:items-end">
        <StatusBadge status={`file-${file.state}`} label={chip.label} tone={chip.tone} />
        {risky ? (
          <StatusBadge status="file-check" label="Check before opening" tone="neutral" />
        ) : null}
      </span>
      {openable ? (
        // One action, so a direct button rather than a ⋯ menu (walk, 10 Dec 2026).
        <Button
          asChild
          variant="ghost"
          size="icon"
          className="col-start-3 row-span-2 row-start-1 size-11 shrink-0 md:col-start-4 md:row-span-1 md:size-(--button-h)"
        >
          <a
            href={driveFileUrl(file.driveFileId ?? "")}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${file.name} in Drive`}
            data-slot="uploader-file-open"
          >
            <ExternalLinkIcon aria-hidden />
          </a>
        </Button>
      ) : (
        <span aria-hidden className="w-11 shrink-0 md:w-(--button-h)" />
      )}
    </li>
  );
}

function SheetSkeleton() {
  return (
    <ul aria-hidden className="pb-4" data-slot="uploader-files-loading">
      {[0, 1, 2, 3].map((row) => (
        <li
          key={row}
          className="border-border flex min-h-15 items-center gap-3 border-t px-(--sheet-p) py-2.5 first:border-t-0"
        >
          <Skeleton className="size-9 rounded-lg" />
          <span className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-3 w-28" />
          </span>
          <Skeleton className="h-5 w-14 rounded-full" />
          <span className="w-11 md:w-(--button-h)" />
        </li>
      ))}
    </ul>
  );
}
