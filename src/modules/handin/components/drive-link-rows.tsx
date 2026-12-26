"use client";

import { FileIcon, FolderInputIcon, FoldersIcon, LockIcon, XIcon } from "lucide-react";

import { driveItemUrl } from "@/core/drive/item-url";
import { QuietRow, type RowTone, WholeName, WorkingRow } from "@/core/ui/composites/quiet-row";
import { Button } from "@/core/ui/primitives/button";

import type { DriveLink } from "../domain/drive-links";
import {
  firstLinks,
  linkName,
  type LinkWords,
  linkWords,
  type ListedLink,
  restLinkWords,
} from "../domain/drive-rows";

import type { DriveLinks } from "./use-drive-links";

export { linkName };

/** What it is: a folder, one file, or a link nobody can open yet. */
export function LinkMark({ link, className }: { link: DriveLink; className?: string }) {
  if (link.state === "private") return <LockIcon className={className} />;
  return link.kind === "file" || link.kind === "doc" ? (
    <FileIcon className={className} />
  ) : (
    <FolderInputIcon className={className} />
  );
}

/** Its copy in the studio's Drive, for whoever may open it. */
export function copyHref(link: DriveLink): string | null {
  return link.driveId && !link.missing
    ? driveItemUrl({ id: link.driveId, folder: link.kind === "folder" })
    : null;
}

/** Amber only for whoever can put it right. */
export function linkTone(words: LinkWords): RowTone {
  return words.yours ? "attention" : "quiet";
}

/**
 * The pasted Google Drive links on a task's calm Uploads card (v5.5): one row a link, whatever is behind it.
 * Whoever does the work reads how far it is, with ✕; everyone else a name and a quiet word until it is in. The
 * row opens the panel, where the rest is; one that waits for "copy it" opens the window it was pasted in.
 */
export function DriveLinkRows({
  links,
  owner,
  full,
  onOpen,
  onCopy,
  onLeave,
}: {
  links: DriveLinks;
  owner: boolean;
  full: boolean;
  onOpen: () => void;
  /** The tick and "Copy 118 files", for a link that waits for it. */
  onCopy: (link: ListedLink) => void;
  onLeave: (link: ListedLink) => void;
}) {
  const viewer = { owner, connected: links.connected };
  const { shown, rest } = firstLinks(links.rows, viewer);
  return (
    <>
      {shown.map((link) => {
        const words = linkWords(link, viewer);
        const name = linkName(link);
        const waits = words.status === "not_started" && link.canStart;
        return full ? (
          <WorkingRow
            key={link.id}
            slot="uploads-drive-link"
            data={{ "data-state": words.status }}
            mark={<LinkMark link={link} className="size-4" />}
            name={<WholeName name={name} />}
            line={words.line}
            tone={linkTone(words)}
            opens={{
              label: `${name}, ${words.line}`,
              onOpen: waits ? () => onCopy(link) : onOpen,
              arrow: true,
            }}
            action={
              waits || link.canLeaveOut ? (
                <span className="flex shrink-0 items-center">
                  {waits ? (
                    // pending: none (it opens the window with the tick, whose button starts the copy)
                    <Button
                      variant="secondary"
                      className="h-11 md:h-(--button-h)"
                      data-slot="uploads-drive-copy"
                      aria-label={`Copy ${name}`}
                      onClick={() => onCopy(link)}
                    >
                      Copy
                    </Button>
                  ) : null}
                  {link.canLeaveOut ? (
                    <LeaveOutLink
                      name={name}
                      disabled={links.busy.has(link.id)}
                      onClick={() => onLeave(link)}
                    />
                  ) : null}
                </span>
              ) : null
            }
          />
        ) : (
          <QuietRow
            key={link.id}
            slot="uploads-drive-link"
            mark={<LinkMark link={link} className="size-4" />}
            name={<span className="truncate font-medium">{name}</span>}
            label={name}
            state={words.word}
            tone={linkTone(words)}
            href={words.status === "in" ? copyHref(link) : null}
            onOpen={onOpen}
          />
        );
      })}
      {rest.length > 0 ? (
        <QuietRow
          slot="uploads-more-drive-links"
          mark={<FoldersIcon className="size-4" />}
          name={<span className="text-muted-foreground">{rest.length} more Drive links</span>}
          label={`${rest.length} more Drive links`}
          state={restLinkWords(rest, viewer)}
          onOpen={onOpen}
        />
      ) : null}
    </>
  );
}

/** ✕: the copy stops, and what was copied goes with it. */
export function LeaveOutLink({
  name,
  disabled = false,
  onClick,
}: {
  name: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={`Leave out ${name}`}
      data-slot="uploads-leave-out-link"
      disabled={disabled}
      onClick={onClick}
      className="text-muted-foreground -my-1.5 size-11 shrink-0 max-md:-mr-2.5 md:my-0 md:size-(--button-h)"
    >
      <XIcon aria-hidden />
    </Button>
  );
}
