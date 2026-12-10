"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/core/ui/primitives/dialog";
import { Button } from "@/core/ui/primitives/button";

/** A file's path in the folder it was chosen from, or its name. */
function fullPathOf(file: File): string {
  const path = file as File & { webkitRelativePath?: string; maxoffPath?: string };
  return path.maxoffPath || path.webkitRelativePath || file.name;
}

/**
 * The hidden and system files left out of the chosen folders (owner, 10 Dec 2026): their paths, and
 * a neutral "Send these too" that adds them to the batch. Back closes it, as every sheet.
 */
export function HiddenList({
  open,
  onOpenChange,
  files,
  onSend,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  files: readonly File[];
  onSend?: (() => void) | undefined;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-slot="upload-hidden-list">
        <DialogHeader>
          <DialogTitle>Hidden system files</DialogTitle>
          <DialogDescription>
            Computers leave these in folders (Git, Mac and Windows files). They aren&apos;t sent
            unless you choose to.
          </DialogDescription>
        </DialogHeader>
        <ul className="border-border max-h-[50dvh] overflow-y-auto rounded-lg border text-sm">
          {files.map((file, index) => (
            <li
              key={`${fullPathOf(file)}-${index}`}
              className="border-border border-b px-3 py-2 break-all last:border-b-0"
            >
              {fullPathOf(file)}
            </li>
          ))}
        </ul>
        {onSend ? (
          <Button variant="secondary" className="w-full md:w-auto" onClick={onSend}>
            Send these too
          </Button>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export function Privacy({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-slot="upload-privacy">
        <DialogHeader>
          <DialogTitle>How we use this</DialogTitle>
          <DialogDescription>
            What the studio keeps when you send files with this link.
          </DialogDescription>
        </DialogHeader>
        <ul className="flex list-disc flex-col gap-2 pl-5 text-sm">
          <li>
            Your files go straight from this device to the studio&apos;s Google Drive. Nobody else
            gets a copy.
          </li>
          <li>The studio sees the name you typed next to your files. It isn&apos;t checked.</li>
          <li>
            Your IP address and the kind of device you used are kept for 90 days so the studio can
            tell who sent what, then erased. The studio can erase them sooner if you ask. The name
            and the list of files stay with the job.
          </li>
          <li>
            This page never shows you anyone else&apos;s files, and coming back on this device shows
            only your own.
          </li>
          {/* Owner, 10 Dec 2026: no inbox on this page (the sender's address read like no-reply). */}
          <li>Questions, corrections or erasure: ask the person who sent you this link.</li>
        </ul>
      </DialogContent>
    </Dialog>
  );
}
