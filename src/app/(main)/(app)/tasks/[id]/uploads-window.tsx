"use client";

import { ChevronRightIcon, FolderInputIcon, LinkIcon, UploadIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";

import { ROLE_LABELS } from "@/core/lib/role-labels";
import { ActionStatus } from "@/core/ui/action/action-status";
import { useAction } from "@/core/ui/action/use-action";
import { ErrorText } from "@/core/ui/composites/error-text";
import { noteDismiss, useOverlayHistory } from "@/core/ui/overlay/overlay-history";
import { Button } from "@/core/ui/primitives/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/core/ui/primitives/dialog";
import { PasteStep } from "@/modules/handin/components/paste-link";
import type { DriveLinks } from "@/modules/handin/components/use-drive-links";
import { AddressToCopy, LINK_WORKS } from "@/modules/uploads/components/link-details";
import type { UploadLink } from "@/modules/uploads/components/use-upload-link";

import type { UploadWays } from "./uploads-words";

export type Step = "choice" | "link" | "drive";

type WindowProps = {
  /** Where it opens; null while it is closed. */
  at: Step | null;
  onClose: () => void;
  ways: UploadWays;
  link: UploadLink;
  /** The version's pasted links. */
  drive: DriveLinks;
  /** A link pasted before, which waits for "copy it": the window opens at it. */
  pasted: string | null;
  owner: boolean;
  /** Someone on the task can't open what is in Drive: said where the files are chosen. */
  cantOpen: boolean;
  /** The last version was sent back: a new link is for the corrected files only. */
  corrected: boolean;
  onFiles: () => void;
  onFolder: () => void;
};

/**
 * What the Uploads button asks: **where are the files now?** (approved by the owner, 22 Dec 2026.) One row
 * a way, only the ways the viewer has. Upload files opens the phone's or the computer's own picker at
 * once. The upload link is a step of its own, a layer over the question, so back returns to it, then
 * closes (ARCHITECTURE §14.2 a); a link the task already has is copied by the tap. Whoever has only the
 * link meets that step at once. Pasting a Google Drive link is a step too (`paste-link.tsx`), and a link that was
 * pasted and waits for "copy it" opens the window right there.
 */
export function UploadsWindow({ at, ...props }: WindowProps) {
  // Fresh at every opening; what it last showed stays while it closes.
  const [shown, setShown] = useState<{ at: Step | null; first: Step; opening: number }>({
    at: null,
    first: "choice",
    opening: 0,
  });
  if (at !== shown.at) {
    setShown({
      at,
      first: at ?? shown.first,
      opening: at === null ? shown.opening : shown.opening + 1,
    });
  }
  return (
    <Dialog open={at !== null} onOpenChange={(open) => (open ? undefined : props.onClose())}>
      <Steps key={shown.opening} {...props} open={at !== null} first={shown.first} />
    </Dialog>
  );
}

function Steps({
  open,
  first,
  onClose,
  ways,
  link,
  drive,
  pasted,
  owner,
  cantOpen,
  corrected,
  onFiles,
  onFolder,
}: Omit<WindowProps, "at"> & { open: boolean; first: Step }) {
  const [step, setStep] = useState<Step>(first);
  useOverlayHistory(open && step !== first, () => setStep(first));
  const copying = useAction(async () => {
    const done = await link.copy();
    if (done === "copied") onClose();
    // The browser refused: the next step has the address, to copy by hand.
    if (done === "shown") setStep("link");
  });
  return (
    <DialogContent data-slot="uploads-choice" data-step={step} className="md:max-w-md">
      {step === "link" ? (
        <LinkStep
          link={link}
          corrected={corrected}
          onBack={first === "link" ? null : () => setStep("choice")}
          onClose={onClose}
        />
      ) : step === "drive" ? (
        <PasteStep
          links={drive}
          at={first === "drive" ? pasted : null}
          owner={owner}
          onBack={first === "drive" ? null : () => setStep("choice")}
          onClose={onClose}
        />
      ) : (
        <>
          <DialogHeader>
            <DialogTitle>Uploads</DialogTitle>
            <DialogDescription>Where are the files now?</DialogDescription>
          </DialogHeader>
          <ul className="flex min-w-0 flex-col gap-2">
            {ways.files ? (
              <Choice
                way="files"
                dismisses
                onChoose={() => {
                  onFiles();
                  onClose();
                }}
                icon={<UploadIcon className="size-5" />}
                title="Upload files"
                line={
                  <>
                    On this <span className="md:hidden">phone</span>
                    <span className="hidden md:inline">computer</span>.
                    {cantOpen ? (
                      <span className="block">{`The ${ROLE_LABELS.staff} can't open them.`}</span>
                    ) : null}
                  </>
                }
                // At the row's far end, so a tap on "Upload files" never opens a folder.
                extra={
                  <button
                    type="button"
                    data-way="folder"
                    data-dismiss=""
                    onClick={() => {
                      onFolder();
                      onClose();
                    }}
                    className="pressable text-muted-foreground focus-visible:ring-ring relative hidden min-h-8 shrink-0 items-center rounded-sm px-1.5 text-xs underline underline-offset-2 outline-none focus-visible:ring-2 md:inline-flex"
                  >
                    Pick a folder
                  </button>
                }
              />
            ) : null}
            {ways.link ? (
              <Choice
                way="link"
                onChoose={() => {
                  if (link.live) return copying.run();
                  setStep("link");
                  link.making.run();
                }}
                busy={copying.pending}
                icon={<LinkIcon className="size-5" />}
                title={link.live ? "Copy the upload link" : "Create an upload link"}
                line={
                  link.live
                    ? "With someone else. This task already has its link."
                    : "With someone else. They can send them with no login."
                }
              />
            ) : null}
            {ways.drive ? (
              <Choice
                way="drive"
                onChoose={() => setStep("drive")}
                icon={<FolderInputIcon className="size-5" />}
                title="Paste a Drive link"
                line="In someone's Google Drive. MaxOff copies them."
              />
            ) : null}
          </ul>
          <ActionStatus action={copying} />
        </>
      )}
    </DialogContent>
  );
}

/** The whole row is the button; a laptop's first row holds a second, smaller one at its end. */
function Choice({
  way,
  onChoose,
  dismisses = false,
  busy = false,
  icon,
  title,
  line,
  extra = null,
}: {
  way: "files" | "link" | "drive";
  onChoose: () => void;
  /** The tap closes the window itself (its history entry goes with it). */
  dismisses?: boolean;
  busy?: boolean;
  icon: ReactNode;
  title: string;
  line: ReactNode;
  extra?: ReactNode;
}) {
  const said = useId();
  return (
    <li className="border-border relative flex min-h-16 min-w-0 items-center gap-3 rounded-lg border px-3 py-2.5">
      <button
        type="button"
        data-slot="uploads-way"
        data-way={way}
        data-dismiss={dismisses ? "" : undefined}
        aria-label={title}
        aria-describedby={said}
        aria-busy={busy || undefined}
        disabled={busy}
        onClick={onChoose}
        className="pressable-row focus-visible:ring-ring absolute inset-0 rounded-lg outline-none focus-visible:ring-2"
      />
      <span
        aria-hidden
        className="bg-muted text-foreground pointer-events-none relative grid size-10 shrink-0 place-items-center rounded-md"
      >
        {icon}
      </span>
      <span className="pointer-events-none relative flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-base font-medium md:text-sm">{title}</span>
        <span id={said} className="text-muted-foreground text-sm md:text-xs">
          {busy ? "Copying…" : line}
        </span>
      </span>
      {extra}
      <ChevronRightIcon
        aria-hidden
        className="text-faint pointer-events-none relative size-4 shrink-0"
      />
    </li>
  );
}

/** The link is made by the tap that opened this: one thing left to do, Copy link. */
function LinkStep({
  link,
  corrected,
  onBack,
  onClose,
}: {
  link: UploadLink;
  corrected: boolean;
  onBack: (() => void) | null;
  onClose: () => void;
}) {
  const { making, refused } = link;
  const copying = useAction(async () => {
    if ((await link.copy()) === "copied") onClose();
  });
  const ready = link.live !== null;
  /** Refused, or stopped by somebody else while this was open. */
  const again = !ready && !making.failed && (refused !== null || !making.pending);
  return (
    <div
      data-slot="uploads-link-ready"
      data-ready={ready ? "" : undefined}
      className="flex min-w-0 flex-col gap-4"
    >
      <DialogHeader>
        <DialogTitle>Upload link</DialogTitle>
      </DialogHeader>
      <div className="border-border flex min-h-16 min-w-0 items-center gap-3 rounded-lg border px-3 py-2.5">
        <span
          aria-hidden
          className="bg-muted text-foreground grid size-10 shrink-0 place-items-center rounded-md"
        >
          <LinkIcon className="size-5" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-base font-medium md:text-sm" aria-live="polite">
            {ready ? "Ready to send" : making.pending ? "Making the link…" : "Not made yet"}
          </span>
          <span className="text-muted-foreground text-sm md:text-xs">
            {corrected
              ? "Ask for the corrected files only."
              : "Anyone with it can send files. No login."}{" "}
            {LINK_WORKS}
          </span>
        </span>
      </div>
      {link.address ? <AddressToCopy address={link.address} /> : null}
      {refused && again && !making.pending ? (
        <ErrorText slot="uploads-link-error">{refused}</ErrorText>
      ) : null}
      <ActionStatus action={ready ? copying : making} />
      <DialogFooter className={onBack ? "max-md:grid max-md:grid-cols-2" : undefined}>
        {onBack ? (
          // Its own way out of the step: the step's history entry goes with it (ARCHITECTURE §14.2 a). Not
          // marked `data-dismiss`, which on a phone also makes a button quiet text, as Cancel is.
          <Button
            type="button"
            variant="secondary"
            data-slot="uploads-back"
            onClick={(event) => {
              noteDismiss(event.nativeEvent);
              onBack();
            }}
          >
            Back
          </Button>
        ) : null}
        {again ? (
          <Button
            type="button"
            variant="primary"
            data-slot="uploads-make-again"
            pending={making.pending}
            pendingLabel="Making it…"
            onClick={() => making.run()}
          >
            Try again
          </Button>
        ) : (
          <Button
            type="button"
            variant="primary"
            data-slot="uploads-copy-link"
            disabled={!ready}
            pending={copying.pending}
            pendingLabel="Copying…"
            onClick={() => copying.run()}
          >
            Copy link
          </Button>
        )}
      </DialogFooter>
    </div>
  );
}
