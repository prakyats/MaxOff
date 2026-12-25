"use client";

import { useState } from "react";

import { ConfirmDialogLazy } from "@/core/ui/composites/confirm-dialog-lazy";
import { Checkbox } from "@/core/ui/primitives/checkbox";
import { Label } from "@/core/ui/primitives/label";
import type { ListedLink } from "@/modules/handin";
import { linkName } from "@/modules/handin/components/drive-link-rows";

/** What the card is asking before it does it; one at a time, over the card or its panel. */
export type Asking =
  | {
      kind: "leave";
      key: string;
      name: string;
      /** Not in Drive yet: it stops, and there is nothing to put back. */
      coming: boolean;
    }
  | { kind: "leave-link"; link: ListedLink }
  | { kind: "stop"; tell: string | null };

/** Every question of the card, loaded after the page as its windows are. */
export function UploadsQuestions({
  asking,
  coming,
  onClose,
  onLeave,
  onLeaveLink,
  onStop,
}: {
  asking: Asking | null;
  /** Files on their way by the upload link right now, for the question before Stop link. */
  coming: string | null;
  onClose: () => void;
  onLeave: (key: string) => Promise<boolean>;
  onLeaveLink: (link: ListedLink) => Promise<boolean>;
  onStop: (tell: string | null) => Promise<boolean>;
}) {
  return (
    <>
      <LeaveQuestion asking={asking} onClose={onClose} onLeave={onLeave} />
      <LeaveLinkQuestion asking={asking} onClose={onClose} onLeave={onLeaveLink} />
      <StopQuestion asking={asking} coming={coming} onClose={onClose} onStop={onStop} />
    </>
  );
}

/** ✕ on a file. */
function LeaveQuestion({
  asking,
  onClose,
  onLeave,
}: {
  asking: Asking | null;
  onClose: () => void;
  /** False keeps the question: it couldn't be done just now. */
  onLeave: (key: string) => Promise<boolean>;
}) {
  const file = useLast(asking?.kind === "leave" ? asking : null);
  return (
    <ConfirmDialogLazy
      open={asking?.kind === "leave"}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={`Leave out ${file?.name ?? "this file"}?`}
      description={
        file?.coming
          ? "It won't be handed in. You can add it again."
          : "It goes to Drive's trash. You can put it back until the task is marked done."
      }
      destructive
      confirmLabel="Leave it out"
      pendingLabel="Leaving it out…"
      cancelLabel="Keep it"
      onConfirm={() => (file ? onLeave(file.key) : undefined)}
    />
  );
}

/** ✕ on a pasted Google Drive link that has begun: its copy stops, and what is in goes with it. */
function LeaveLinkQuestion({
  asking,
  onClose,
  onLeave,
}: {
  asking: Asking | null;
  onClose: () => void;
  onLeave: (link: ListedLink) => Promise<boolean>;
}) {
  const link = useLast(asking?.kind === "leave-link" ? asking : null)?.link ?? null;
  const copying =
    link !== null && !["done", "partly", "failed", "private", "stopped"].includes(link.state);
  const some = (link?.filesCopied ?? 0) > 0;
  return (
    <ConfirmDialogLazy
      open={asking?.kind === "leave-link"}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={`Leave out ${link ? linkName(link) : "this link"}?`}
      description={[
        copying ? "The copy stops." : null,
        some ? "What was copied goes to Drive's trash." : null,
        "You can put it back until the task is marked done.",
      ]
        .filter(Boolean)
        .join(" ")}
      destructive
      confirmLabel="Leave it out"
      pendingLabel="Leaving it out…"
      cancelLabel="Keep it"
      onConfirm={() => (link ? onLeave(link) : undefined)}
    />
  );
}

/**
 * The end of the upload link. The tick tells whoever marks the task done that the files are in: unticked,
 * the link stops and nobody is told. While somebody is in the middle of sending it says so (`coming`).
 */
function StopQuestion({
  asking,
  coming,
  onClose,
  onStop,
}: {
  asking: Asking | null;
  /** "1 file is still uploading from Alex. If it finishes, it's kept."; null when nothing is. */
  coming: string | null;
  onClose: () => void;
  /** The one who is told, by name; null for nobody. */
  onStop: (tell: string | null) => Promise<boolean>;
}) {
  const open = asking?.kind === "stop";
  const link = useLast(asking?.kind === "stop" ? asking : null);
  const [tells, setTells] = useState(true);
  // Every opening starts ticked.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setTells(true);
  }
  const tell = link?.tell ?? null;
  return (
    <ConfirmDialogLazy
      open={open}
      onOpenChange={(next) => (next ? undefined : onClose())}
      title="Stop the upload link?"
      description="Nobody can send more files with it. Files already received stay in the folder."
      confirmLabel={tell && tells ? `Stop link, tell ${tell}` : "Stop link"}
      pendingLabel="Stopping the link…"
      cancelLabel="Not yet"
      onConfirm={() => onStop(tells ? tell : null)}
    >
      {coming ? (
        <p data-slot="uploads-still-coming" className="text-sm text-pretty">
          {coming}
        </p>
      ) : null}
      {tell ? (
        <Label
          data-slot="uploads-tell"
          className="flex min-h-11 items-center gap-3 text-left leading-5 font-normal md:min-h-(--button-h)"
        >
          <Checkbox checked={tells} onCheckedChange={(next) => setTells(next === true)} />
          Tell {tell} the files are in
        </Label>
      ) : null}
    </ConfirmDialogLazy>
  );
}

/** What was last asked, so its words stay while the question closes. */
function useLast<T>(value: T | null): T | null {
  const [last, setLast] = useState(value);
  if (value !== null && value !== last) setLast(value);
  return value ?? last;
}
