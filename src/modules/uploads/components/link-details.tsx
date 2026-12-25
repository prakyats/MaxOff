"use client";

import { ChevronRightIcon, CopyIcon, LinkIcon } from "lucide-react";

import { sizeWords } from "@/core/lib/size-words";
import { PersonAvatar } from "@/core/ui/composites/person-avatar";
import { DetailRow, RowTile } from "@/core/ui/composites/detail-row";
import type { RowTone } from "@/core/ui/composites/quiet-row";
import { Button } from "@/core/ui/primitives/button";

import type { UploadCardUploader } from "../domain/card";
import { senderWord } from "../domain/card-view";
import {
  LINK_WORKS,
  peopleWords,
  senderFacts,
  sendersBefore,
  sendersSummary,
  stoppedLine,
  uploaderProgress,
} from "../domain/panel-view";

import { copyWord, senderTone } from "./link-rows";
import type { UploadLink } from "./use-upload-link";

/**
 * The upload link in the Uploads panel: the link with Copy, everyone who sends with it and how far they
 * are (a tap opens their files), and its end. One that stopped says who stopped it and when, also when
 * nobody had used it. Nothing for a task that never had one; one that stopped with a version handed in
 * before is said there (`EarlierLink`).
 */
export function LinkDetails({
  link,
  owner,
  viewerName,
  stopTells,
  onStop,
  onSender,
}: {
  link: UploadLink;
  owner: boolean;
  viewerName: string | null;
  /** Whom Stop link tells that the files are in; null when there is nobody to tell. */
  stopTells: string | null;
  onStop: () => void;
  onSender: (uploaderId: string) => void;
}) {
  const { card, live, senders } = link;
  if (!card || (!live && !link.stoppedHere && senders.length === 0)) return null;
  const paused = live?.pausedUntil
    ? "Google's daily limit is reached. It carries on by itself."
    : null;
  return (
    <li
      className="border-border flex min-w-0 flex-col border-t first:border-t-0"
      data-slot="uploads-link-details"
    >
      <DetailRow
        mark={
          <RowTile>
            <LinkIcon className="size-4" />
          </RowTile>
        }
        title={live ? "Upload link" : "Upload link, stopped"}
        line={
          senders.length > 0 ? sendersSummary(senders) : live ? "No files yet" : "No files received"
        }
        note={paused ?? (live ? LINK_WORKS : stoppedLine(card, viewerName))}
        action={
          live ? (
            <Button
              variant="secondary"
              data-slot="uploads-copy-link"
              className="h-11 md:h-(--button-h)"
              onClick={() => void link.copy()}
            >
              <CopyIcon aria-hidden />
              {copyWord(link)}
            </Button>
          ) : null
        }
      />
      {link.address ? <AddressToCopy address={link.address} /> : null}
      {senders.length > 0 ? (
        <ul className="flex min-w-0 flex-col" aria-label="Sent with the upload link">
          {senders.map((sender) => (
            <Sender
              key={sender.id}
              sender={sender}
              link={link}
              owner={owner}
              onOpen={() => onSender(sender.id)}
            />
          ))}
        </ul>
      ) : null}
      {live ? (
        <div className="pt-1 pb-4 pl-12">
          <Button
            variant="secondary"
            data-slot="uploads-stop-link"
            // Large text wraps in it.
            className="h-auto min-h-11 max-w-full py-1 whitespace-normal md:min-h-(--button-h)"
            onClick={onStop}
          >
            {stopTells ? `Stop link, tell ${stopTells}` : "Stop link"}
          </Button>
        </div>
      ) : null}
    </li>
  );
}

function Sender({
  sender,
  link,
  owner,
  onOpen,
}: {
  sender: UploadCardUploader;
  link: UploadLink;
  owner: boolean;
  onOpen: () => void;
}) {
  const linkOpen = link.live !== null && sender.currentLink;
  const word = senderWord(sender, link.at, linkOpen);
  const progress = uploaderProgress(sender, linkOpen);
  return (
    <SenderRow
      id={sender.id}
      name={sender.name}
      line={senderFacts(sender, link.at, linkOpen)}
      tone={senderTone(word, owner)}
      bar={word && linkOpen ? { done: progress.done, total: progress.total } : null}
      onOpen={onOpen}
    />
  );
}

/** One sender: a tap opens each of their files, with its place in Drive. */
function SenderRow({
  id,
  name,
  line,
  tone = "quiet",
  bar = null,
  onOpen,
}: {
  id: string;
  name: string;
  line: string;
  tone?: RowTone;
  bar?: { done: number; total: number } | null;
  onOpen: () => void;
}) {
  return (
    <li className="flex min-w-0">
      <button
        type="button"
        data-slot="uploads-sender-details"
        onClick={onOpen}
        className="pressable-row focus-visible:ring-ring flex min-w-0 flex-1 items-center rounded-sm text-left outline-none focus-visible:ring-2"
      >
        <DetailRow
          mark={
            <span className="grid size-9 shrink-0 place-items-center">
              <PersonAvatar person={{ id, name, avatarFileId: null }} size={28} />
            </span>
          }
          title={name}
          line={line}
          tone={tone}
          bar={bar}
          action={<ChevronRightIcon aria-hidden className="text-faint size-4" />}
        />
      </button>
    </li>
  );
}

/**
 * What came by the link for a version handed in before: how much, how the link ended when it is the one
 * last made, and everyone who sent with it, their files one tap further as they always were.
 */
export function EarlierLink({
  title,
  files,
  senders,
  link,
  ended,
  viewerName,
  onSender,
}: {
  /** "30 files received by link"; null when nothing came. */
  title: string | null;
  /** What that version handed in of it, and from whom. */
  files: { bytes: number; senders: { id: string; name: string; files: number }[] } | null;
  /** Everyone who sent for it (`sentBefore`); none while the link couldn't be read. */
  senders: readonly UploadCardUploader[];
  link: UploadLink;
  /** The link last made stopped with this version. */
  ended: boolean;
  viewerName: string | null;
  onSender: (uploaderId: string) => void;
}) {
  const rows =
    senders.length > 0
      ? senders.map((one) => ({
          id: one.id,
          name: one.name,
          line: senderFacts(one, link.at, false),
        }))
      : (files?.senders ?? []).map((one) => ({
          id: one.id,
          name: one.name,
          line: one.files === 1 ? "1 file" : `${one.files} files`,
        }));
  if (title === null && rows.length === 0 && !ended) return null;
  return (
    <>
      <li className="border-border flex min-w-0 border-t first:border-t-0">
        <DetailRow
          mark={
            <RowTile>
              <LinkIcon className="size-4" />
            </RowTile>
          }
          title={title ?? "Upload link, stopped"}
          line={
            title === null
              ? "No files received"
              : [senders.length > 0 ? peopleWords(senders) : null, sizeWords(files?.bytes ?? 0)]
                  .filter(Boolean)
                  .join(" · ")
          }
          note={ended && link.card ? stoppedLine(link.card, viewerName) : null}
        />
      </li>
      {rows.map((row) => (
        <SenderRow key={row.id} {...row} onOpen={() => onSender(row.id)} />
      ))}
    </>
  );
}

export { LINK_WORKS };

/** Who sent for the versions handed in before, by version: everyone the version in view doesn't have. */
export function sentBefore(
  link: UploadLink,
  versions: Parameters<typeof sendersBefore>[2],
): ReturnType<typeof sendersBefore> {
  return sendersBefore(link.card?.uploaders ?? [], link.senders, versions);
}

/** The browser refused to copy the link: its whole address, to copy by hand. */
export function AddressToCopy({ address }: { address: string }) {
  return (
    <input
      readOnly
      aria-label="The upload link, to copy by hand"
      data-slot="uploads-address"
      value={address}
      onFocus={(event) => event.currentTarget.select()}
      className="border-border bg-muted/40 mb-3 min-h-11 w-full min-w-0 rounded-md border px-3 text-base md:min-h-9 md:text-sm"
    />
  );
}
