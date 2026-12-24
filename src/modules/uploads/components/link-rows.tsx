"use client";

import { CheckIcon, CopyIcon, LinkIcon, UsersIcon } from "lucide-react";

import { PersonAvatar } from "@/core/ui/composites/person-avatar";
import { QuietRow, type RowTone } from "@/core/ui/composites/quiet-row";

import { firstSenders, senderWord, type SenderWord } from "../domain/card-view";

import type { UploadLink } from "./use-upload-link";

/**
 * The upload link on a task's calm Uploads card (v5.5): its own row, with Copy link, until somebody
 * sends; then a row a sender (`firstSenders`), with a word only while something of theirs isn't in.
 */
export function LinkRow({
  link,
  onOpen,
  onCopy,
}: {
  link: UploadLink;
  onOpen: () => void;
  onCopy: () => void;
}) {
  return (
    <QuietRow
      slot="uploads-link-row"
      mark={<LinkIcon className="size-4" />}
      name={<span className="font-medium">Upload link</span>}
      label="Upload link"
      state={link.senders.length === 0 ? "No files yet" : null}
      onOpen={onOpen}
      end={
        <button
          type="button"
          data-slot="uploads-copy-row"
          data-copied={link.copied ? "" : undefined}
          onClick={onCopy}
          className="pressable text-muted-foreground focus-visible:ring-ring inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-sm text-sm outline-none focus-visible:ring-2 md:min-h-(--button-h)"
        >
          {copyWord(link)}
          {link.copied ? (
            <CheckIcon aria-hidden className="size-3.5" />
          ) : (
            <CopyIcon aria-hidden className="size-3.5" />
          )}
        </button>
      }
    />
  );
}

/** What Copy link says as it goes: a tap is answered at once, on a slow line too. */
export function copyWord(link: Pick<UploadLink, "copying" | "copied">): string {
  return link.copying ? "Copying…" : link.copied ? "Copied" : "Copy link";
}

/** Red where somebody has to chase the sender; amber where the Owner has to make room in Drive. */
export function senderTone(word: SenderWord | null, owner: boolean): RowTone {
  if (word?.kind === "stuck" || word?.kind === "failed") return "danger";
  return word?.kind === "held" && owner ? "attention" : "quiet";
}

export function SenderRows({
  link,
  owner,
  onOpen,
}: {
  link: UploadLink;
  owner: boolean;
  onOpen: () => void;
}) {
  const { shown, rest } = firstSenders(link.senders, link.at, link.live !== null);
  return (
    <>
      {shown.map((sender) => {
        const word = senderWord(sender, link.at, link.live !== null && sender.currentLink);
        return (
          <QuietRow
            key={sender.id}
            slot="uploads-sender"
            mark={
              <PersonAvatar
                person={{ id: sender.id, name: sender.name, avatarFileId: null }}
                size={20}
              />
            }
            name={<span className="truncate font-medium">{sender.name}</span>}
            label={sender.name}
            state={word?.word ?? null}
            tone={senderTone(word, owner)}
            onOpen={onOpen}
          />
        );
      })}
      {rest ? (
        <QuietRow
          slot="uploads-more-senders"
          mark={<UsersIcon className="size-4" />}
          name={<span className="text-muted-foreground">{rest.people} more people</span>}
          label={`${rest.people} more people`}
          state={rest.words}
          tone={rest.wrong ? "danger" : "quiet"}
          onOpen={onOpen}
        />
      ) : null}
    </>
  );
}
