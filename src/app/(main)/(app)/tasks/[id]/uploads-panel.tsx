"use client";

import { LinkIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { DetailRow, RowTile } from "@/core/ui/composites/detail-row";
import { ReviewSheet } from "@/core/ui/composites/review-sheet";
import type { ListedFile, ListedLink, ReceivedByLink } from "@/modules/handin";
import {
  DriveLinkDetails,
  EarlierLinks,
  LeftOutLinks,
} from "@/modules/handin/components/drive-link-details";
import { EarlierFiles, FileDetails, LeftOutFiles } from "@/modules/handin/components/file-details";
import type { DriveLinks } from "@/modules/handin/components/use-drive-links";
import type { Files } from "@/modules/handin/components/use-files";
import { EarlierLink, LinkDetails, sentBefore } from "@/modules/uploads/components/link-details";
import { UploaderSheetView } from "@/modules/uploads/components/uploader-sheet";
import type { UploadLink } from "@/modules/uploads/components/use-upload-link";

import type { EarlierVersion } from "./uploads-card";
import { receivedWords } from "./uploads-words";

/**
 * Everything the calm Uploads card leaves out, one tap in (the app's side panel; a bottom sheet on a
 * phone): each file with its size, who and when; the upload link and everyone who sends with it; what was
 * left out; and the versions handed in before, whole: how much they were, why they were late, why they came
 * back, everyone who sent for them and what was left out of them. The card holds what it asks (✕, Stop
 * link), so back closes the question, then this, then the page.
 */
export function UploadsPanel({
  open,
  onOpenChange,
  total,
  files,
  drive,
  leftOut,
  handedIn,
  cameBack,
  earlier,
  received,
  link,
  byLinkToSay,
  owner,
  network,
  viewerName,
  stopTells,
  onLeave,
  onCopyLink,
  onLeaveLink,
  onStop,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** "66 files · 71.5 GB"; null while nothing has arrived. */
  total: string | null;
  files: Files;
  drive: DriveLinks;
  leftOut: readonly ListedFile[];
  handedIn: string | null;
  cameBack: ReactNode;
  earlier: readonly EarlierVersion[];
  received: ReceivedByLink | null;
  link: UploadLink;
  /** Files of the link to say something of: too late for this version, or to be done again. */
  byLinkToSay: readonly ListedFile[];
  owner: boolean;
  /** A sender's IP address and browser. */
  network: boolean;
  viewerName: string | null;
  stopTells: string | null;
  onLeave: (row: Files["rows"][number]) => void;
  onCopyLink: (link: ListedLink) => void;
  onLeaveLink: (link: ListedLink) => void;
  onStop: () => void;
}) {
  const [sender, setSender] = useState<string | null>(null);
  const before = sentBefore(
    link,
    earlier.map(({ version, handedInAt, link: came }) => ({
      version,
      submittedAt: handedInAt,
      senders: came?.senders.map((one) => one.id) ?? [],
    })),
  );
  return (
    <>
      <ReviewSheet
        open={open}
        onOpenChange={onOpenChange}
        title="Uploads"
        description={total ?? undefined}
      >
        <div data-slot="uploads-details" className="-mt-2 flex min-w-0 flex-col">
          <div
            className="text-muted-foreground flex min-w-0 flex-col gap-1 pb-1 text-sm empty:hidden"
            data-slot="uploads-handed-in"
          >
            {handedIn ? <p>{handedIn}</p> : null}
            {cameBack}
          </div>
          <ul className="flex min-w-0 flex-col" aria-label="Everything uploaded">
            <FileDetails
              rows={files.rows}
              onLeave={onLeave}
              onAgain={(row) => files.again([row.key])}
            />
            <DriveLinkDetails
              links={drive}
              owner={owner}
              onCopy={onCopyLink}
              onLeave={onLeaveLink}
            />
            <LinkDetails
              link={link}
              owner={owner}
              viewerName={viewerName}
              stopTells={stopTells}
              onStop={onStop}
              onSender={setSender}
            />
            <EarlierFiles files={byLinkToSay} />
            {received ? (
              <ByLink
                title={receivedWords(received.files)}
                line={received.more ? "More are coming" : "All in"}
              />
            ) : null}
          </ul>
          {leftOut.length + drive.leftOut.length > 0 ? (
            <Part title="Left out" slot="uploads-left-out-files">
              <ul className="flex min-w-0 flex-col" aria-label="Left out">
                <LeftOutFiles files={leftOut} actions={files} />
                <LeftOutLinks links={drive} />
              </ul>
            </Part>
          ) : null}
          {earlier.map((version) => (
            <Part key={version.version} title={`Version ${version.version}`} slot="uploads-earlier">
              <div className="text-muted-foreground flex min-w-0 flex-col gap-1 text-sm empty:hidden">
                {version.line ? <p>{version.line}</p> : null}
                {version.handedInAt === null ? <p>Not handed in</p> : null}
                {version.note}
                {version.late}
                {version.why}
              </div>
              <ul className="flex min-w-0 flex-col" aria-label={`Version ${version.version}`}>
                <EarlierFiles files={version.files} />
                <EarlierLinks links={version.pasted.filter((one) => one.state !== "left_out")} />
                <EarlierLink
                  title={version.link?.files ? receivedWords(version.link.files) : null}
                  files={version.link}
                  senders={before.get(version.version) ?? []}
                  link={link}
                  ended={version.linkEnded}
                  viewerName={viewerName}
                  onSender={setSender}
                />
                {version.received ? (
                  <ByLink title={receivedWords(version.received)} line={null} />
                ) : null}
                <EarlierFiles files={version.byLinkToSay} />
                <LeftOutFiles
                  files={version.files.filter((file) => file.state === "left_out")}
                  actions={files}
                />
                <LeftOutLinks
                  links={drive}
                  rows={version.pasted.filter((one) => one.state === "left_out" && one.started)}
                />
              </ul>
            </Part>
          ))}
        </div>
      </ReviewSheet>
      <UploaderSheetView
        uploaderId={sender}
        network={network}
        onOpenChange={(next) => (next ? undefined : setSender(null))}
      />
    </>
  );
}

function Part({ title, slot, children }: { title: string; slot: string; children: ReactNode }) {
  return (
    <section
      data-slot={slot}
      aria-label={title}
      className="border-border mt-1 flex min-w-0 flex-col gap-1 border-t pt-4"
    >
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function ByLink({ title, line }: { title: string; line: string | null }) {
  return (
    <li className="border-border flex min-w-0 border-t first:border-t-0">
      <DetailRow
        mark={
          <RowTile>
            <LinkIcon className="size-4" />
          </RowTile>
        }
        title={title}
        line={line}
      />
    </li>
  );
}
