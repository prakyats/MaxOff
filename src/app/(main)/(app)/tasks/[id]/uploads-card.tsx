"use client";

import { ExternalLinkIcon, LinkIcon, PlusIcon, UploadIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { type ReactNode, type RefObject, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { sizeWords } from "@/core/lib/size-words";
import { cn } from "@/core/lib/utils";
import type { MemberRole } from "@/core/permissions";
import { NETWORK_ERROR_MESSAGE } from "@/core/ui/action/network-error";
import { QuietRow, WorkingRow } from "@/core/ui/composites/quiet-row";
import { ICONS } from "@/core/ui/icons";
import { AfterPage } from "@/core/ui/lazy/after-page";
import { markLive } from "@/core/ui/navigation/attributes";
import { Button } from "@/core/ui/primitives/button";
import type { LinkFiles, ListedFile, ReceivedByLink } from "@/modules/handin";
import { FileRows } from "@/modules/handin/components/file-rows";
import { type Files, useDriveCheck, useFiles } from "@/modules/handin/components/use-files";
import type { UploadCard } from "@/modules/uploads";
import { useTakesSolid } from "@/modules/tasks/components/task-view";
import { LinkRow, SenderRows } from "@/modules/uploads/components/link-rows";
import { useUploadLink } from "@/modules/uploads/components/use-upload-link";

import { useDrop } from "./uploads-drop";
import { type Asking, LeaveQuestion, StopQuestion } from "./uploads-questions";
import type { Step } from "./uploads-window";
import {
  emptyWords,
  filesWords,
  type Held,
  keepOpenWords,
  receivedWords,
  type UploadWays,
} from "./uploads-words";

/** A version handed in before the one on the card: a line on it, the rest in the panel. */
export type EarlierVersion = {
  version: number;
  state: "Sent back" | "Reopened" | "Not handed in" | null;
  handedInAt: string | null;
  /** "Handed in by Rohan Das, 22 Dec, 5:40 pm · 14 files · 5.4 GB". */
  line: string | null;
  why: ReactNode;
  note: ReactNode;
  /** Why it was handed in late. */
  late: ReactNode;
  files: ListedFile[];
  link: LinkFiles | null;
  /** How many came by the upload link, for the Crew: the number and nothing else. */
  received: number | null;
  /** The upload link last made stopped with it. */
  linkEnded: boolean;
  /** Those that came by link and are to be done again, or came too late. */
  byLinkToSay: ListedFile[];
};

export type UploadsCardProps = {
  taskId: string;
  viewerId: string;
  /** The version in view: the one being worked on, or the last one handed in. */
  inView: number;
  role: MemberRole;
  /** Every file in full: whoever does the task's work, and the Crew. The others see names. */
  full: boolean;
  /** The task takes work: files can be added, left out and put back. */
  open: boolean;
  ways: UploadWays;
  /** Why there is no button now, in one quiet line. */
  held: Held | null;
  /** Said beside the title once there is an earlier one. */
  version: number | null;
  /** The version in view, its left-out files too; what came by the upload link is in `link`. */
  files: ListedFile[];
  handedIn: string | null;
  /** Handed in, should it hold no files: "Handed in with a note only.", and who and when. */
  without: { words: string; by: string | null } | null;
  /** Why the version in view was sent back, on a task cancelled since. */
  cameBack: ReactNode;
  earlier: EarlierVersion[];
  /** Why it came back, for whoever has to fix it. */
  asked: ReactNode;
  received: ReceivedByLink | null;
  /** For the Owner and the task's Admins. */
  link: {
    /** Null when it couldn't be read. */
    card: UploadCard | null;
    readAt: number;
    /** The link last made belongs to the version in view. */
    inView: boolean;
    /** Everyone the read names for that version: something of theirs is in, on any of its links. */
    senders: string[];
    /** What of it was handed in with that version; null while the version is still open. */
    handedIn: { files: number; bytes: number } | null;
    /** Those of the version in view that came too late for it, or are to be done again. */
    toSay: ListedFile[];
  } | null;
  /** The end of the upload link may be the page's one solid button (ADR-0015). */
  solid: boolean;
  /** Whom the end of the upload link tells, short; null when that is the viewer. */
  tell: string | null;
  viewerName: string | null;
  onBehalfOf: string | null;
  /** The task's folder in Drive, for those who may open it. */
  folder: string | null;
  /** Ask whether the files handed in, and those that came by link, are still in Drive. */
  checks: boolean;
  /** A sender's IP address and browser (the Owner). */
  network: boolean;
  /** Someone on the task can't open what is in Drive. */
  crewCantOpen: boolean;
  /** The last version was sent back: a new link is for the corrected files only. */
  corrected: boolean;
};

/** The second tap of a double one comes within this. */
const DOUBLE_TAP_MS = 400;

/** False in the server's HTML, true once this device runs the page. */
const noChange = () => () => undefined;
const onDevice = () => true;
const onServer = () => false;

const loadWindow = () => import("./uploads-window").then((module) => module.UploadsWindow);
const loadPanel = () => import("./uploads-panel").then((module) => module.UploadsPanel);

/**
 * v5.5: a task's one **Uploads** place (approved by the owner, 22 Dec 2026), calm and different for each
 * role. **The Owner** sees what is in, and one thing to do: the upload link. **The task's Admin** also
 * sees who is still sending, and has Add more. **Whoever does the work** sees every file of theirs in
 * full. What a line leaves out is one tap in, in the panel.
 *
 * A file has one row and one ✕ from the pick to Drive, whichever side it is known from, so a page that
 * re-reads itself under a tap loses nothing. The windows, and the engine that sends, load after the page.
 */
export function UploadsCard(props: UploadsCardProps) {
  const { taskId, role, open, ways, held, earlier, received, tell } = props;
  const owner = role === "owner";
  const root = useRef<HTMLElement>(null);
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const files = useFiles({
    taskId,
    version: props.inView,
    viewerId: props.viewerId,
    onBehalfOf: props.onBehalfOf,
    listed: props.files,
    open,
    mayAdd: ways.files,
  });
  const link = useUploadLink({
    taskId,
    mine: props.link !== null,
    initial: props.link?.card ?? null,
    readAt: props.link?.readAt ?? 0,
    inView: props.link?.inView ?? false,
    senderIds: props.link?.senders ?? [],
    before: earlier.map((version) => ({
      handedInAt: version.handedInAt,
      senders: version.link?.senders.map((sender) => sender.id) ?? [],
    })),
    root,
  });
  const [panel, setPanel] = useState(false);
  const [choosing, setChoosing] = useState<Step | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const droppedAt = useRef(Number.NEGATIVE_INFINITY);
  const dragging = useDrop(ways.files, files.add);
  useDriveCheck(taskId, props.checks);

  const live = open && link.live !== null;
  // Every sender has finished, so the end of the link can be done: the page's one solid button while
  // the viewer has no step of their own (the chat's Send gives way beside it).
  const ending = live && link.allSent && tell !== null;
  useTakesSolid(ending && props.solid);
  const linkFailed = props.link !== null && link.card === null;
  /** There is a link, and it opens for nobody: said until a new one takes its place. */
  const oldKey = open && link.oldKey;
  /** Only the upload link: it has its own row, and no Add more. */
  const linkOnly = ways.link && !ways.files;
  const leftOut = props.files.filter((file) => file.state === "left_out");
  /** Another row leads to the panel, where they are too. */
  const opens = files.rows.length + link.senders.length + earlier.length > 0 || received !== null;
  /** Of the left out, those the card itself still speaks of: a version handed in says what went with it. */
  const outRow = open || !opens || leftOut.some((file) => file.canRetry) ? leftOut.length : 0;
  // A file that came after the hand-in is listed, not counted.
  const inDrive = files.rows.filter((row) => row.status === "in" && !row.afterHandin);
  const byLink = props.link?.handedIn ?? {
    files: link.senders.reduce((sum, one) => sum + one.filesDone, 0),
    bytes: link.senders.reduce((sum, one) => sum + one.bytesDone, 0),
  };
  const count = inDrive.length + byLink.files;
  const bytes = inDrive.reduce((sum, row) => sum + row.size, 0) + byLink.bytes;
  // "66 files · 71.5 GB", its size written as the rows under it write theirs.
  const total =
    count === 0
      ? null
      : inDrive.length > 0
        ? files.totalOf(count, bytes)
        : `${filesWords(count)} · ${sizeWords(bytes)}`;

  // Before the page is alive a tap on what opens a window is held for it (`data-hold-tap`). The phone's own
  // picker opens only within a tap, never from a held one: until then that button waits.
  const onThisDevice = useSyncExternalStore(noChange, onDevice, onServer);
  const opener = {
    type: "button",
    ref: markLive,
    "data-slot": "uploads-button",
    ...(ways.link ? { "data-hold-tap": "uploads" } : { disabled: !onThisDevice }),
  } as const;
  /** A window whose code never came: said, and the next tap asks for it again. */
  const lost = (close: () => void) => {
    close();
    toast.error(NETWORK_ERROR_MESSAGE);
  };
  const openPanel = () => setPanel(true);
  const pickFiles = () => filesInput.current?.click();
  const pickFolder = () => folderInput.current?.click();
  /** A choice is asked; one way starts at once. */
  const start = () => {
    if (ways.files && ways.link) return setChoosing("choice");
    if (ways.files) return pickFiles();
    setChoosing("link");
    if (!link.live) link.making.run();
  };
  const copy = async () => {
    // The browser refused: the window has the address, to copy by hand.
    if ((await link.copy()) === "shown") setChoosing("link");
  };
  const leave = (row: Files["rows"][number]) => {
    if (row.id === null) {
      // Nothing of it was sent: it just goes, and the list moves up. A double tap's second lands on the
      // next file's ✕, which nobody meant.
      const now = performance.now();
      if (now - droppedAt.current < DOUBLE_TAP_MS) return;
      droppedAt.current = now;
      return void files.leaveOut(row.key);
    }
    setAsking({ kind: "leave", key: row.key, name: row.name, coming: row.status !== "in" });
  };
  const stop = () => setAsking({ kind: "stop", tell: link.senders.length > 0 ? tell : null });

  const empty =
    files.rows.length === 0 &&
    !files.leaving &&
    outRow === 0 &&
    link.senders.length === 0 &&
    !link.stoppedHere &&
    !live &&
    !oldKey &&
    !linkFailed &&
    received === null &&
    earlier.length === 0;
  const windowed = ways.link || live;
  // What was open goes with what it was about, and never comes back by itself with the next file or link.
  if (empty && panel) setPanel(false);
  if (!windowed && choosing !== null) setChoosing(null);

  return (
    <section
      ref={root}
      aria-label="Uploads"
      data-slot="uploads-place"
      data-empty={empty ? "" : undefined}
      className={cn(
        "border-border bg-card relative flex min-w-0 flex-col rounded-lg border",
        empty && "gap-3 p-3 md:flex-row md:items-center md:justify-between md:gap-4",
      )}
    >
      {ways.files ? (
        <>
          <PickInput input={filesInput} slot="uploads-files-input" onPick={files.add} />
          <PickInput input={folderInput} slot="uploads-folder-input" folder onPick={files.add} />
        </>
      ) : null}

      {empty ? (
        <>
          <span className="text-sm" data-slot={held ? "uploads-held" : undefined}>
            {held ? <HeldLine held={held} /> : emptyWords(ways)}
          </span>
          {held || !(ways.files || ways.link) ? null : (
            <span className="flex min-w-0 items-center gap-4 max-md:contents">
              {ways.files && !ways.link ? (
                <PickFolder disabled={!onThisDevice} onClick={pickFolder} />
              ) : null}
              <Button
                {...opener}
                variant="secondary"
                className="h-11 max-md:w-full md:h-(--button-h)"
                onClick={start}
              >
                {linkOnly ? <LinkIcon aria-hidden /> : <UploadIcon aria-hidden />}
                {linkOnly ? "Create an upload link" : ways.link ? "Uploads" : "Upload files"}
              </Button>
            </span>
          )}
        </>
      ) : (
        <>
          <Head
            version={props.version}
            folder={props.folder}
            short={props.version !== null && ways.files}
          >
            {ways.files && !ways.link ? (
              <PickFolder disabled={!onThisDevice} onClick={pickFolder} />
            ) : null}
            {ways.files ? (
              <Button
                {...opener}
                variant="secondary"
                className="h-11 md:h-(--button-h)"
                onClick={start}
              >
                <PlusIcon aria-hidden />
                Add more
              </Button>
            ) : null}
          </Head>
          {props.asked}
          {props.without !== null && count === 0 && files.rows.length === 0 && received === null ? (
            <p data-slot="uploads-none" className="text-muted-foreground px-4 pb-2 text-sm">
              <span>{props.without.words}</span> <span>{props.without.by}</span>
            </p>
          ) : null}
          <ul className="flex min-w-0 flex-col pb-2" aria-label="Files" data-slot="uploads-list">
            <FileRows
              rows={files.rows}
              recent={files.recent}
              full={props.full}
              naming={!owner}
              onOpen={openPanel}
              onLeave={leave}
              onAgain={(row) => files.again([row.key])}
            />
            {/* Once somebody sends their rows say it, and Add more copies the link. */}
            {live && (link.senders.length === 0 || linkOnly) ? (
              <LinkRow link={link} onOpen={openPanel} onCopy={() => void copy()} />
            ) : null}
            <SenderRows link={link} owner={owner} onOpen={openPanel} />
            {/* Nobody used it: that there was one, and who stopped it, is one tap in. */}
            {link.stoppedHere && link.senders.length === 0 ? (
              <QuietRow
                slot="uploads-link-stopped"
                mark={<LinkIcon className="size-4" />}
                name={<span className="text-muted-foreground">Upload link</span>}
                label="Upload link"
                state="Stopped"
                onOpen={openPanel}
              />
            ) : null}
            {oldKey ? (
              <WorkingRow
                slot="uploads-link-old-key"
                mark={<LinkIcon className="size-4" />}
                name="Upload link"
                line="This link was made with an older key and no longer works. Make a new link."
              />
            ) : null}
            {linkFailed ? (
              <WorkingRow
                slot="uploads-link-failed"
                mark={<LinkIcon className="size-4" />}
                name="Upload link"
                line="It couldn't be loaded."
                action={
                  <Button
                    variant="secondary"
                    className="h-11 md:h-(--button-h)"
                    onClick={() => void link.reread()}
                  >
                    Try again
                  </Button>
                }
              />
            ) : null}
            {received ? (
              <WorkingRow
                slot="uploads-received"
                mark={<LinkIcon className="size-4" />}
                name={receivedWords(received.files)}
                line={received.more ? "More are coming" : null}
                opens={{ label: receivedWords(received.files), onOpen: openPanel }}
              />
            ) : null}
            {outRow > 0 ? (
              <QuietRow
                slot="uploads-left-out"
                mark={<XIcon className="size-4" />}
                name={<span className="text-muted-foreground">{outRow} left out</span>}
                label={`${outRow} left out`}
                onOpen={openPanel}
              />
            ) : null}
            {earlier.map((version) => (
              <QuietRow
                key={version.version}
                slot="uploads-version"
                mark={<ICONS.history className="size-4" />}
                name={<span className="text-muted-foreground">Version {version.version}</span>}
                label={`Version ${version.version}`}
                state={version.state}
                onOpen={openPanel}
              />
            ))}
            {/* In the link's own place, until there is one. */}
            {linkOnly && !live ? <CreateLinkRow opener={opener} onClick={start} /> : null}
          </ul>
          {files.sending ? (
            <Foot slot="uploads-keep-open">
              <KeepOpen files={files} />
            </Foot>
          ) : held ? (
            <Foot slot="uploads-held">
              <span role="status">
                <HeldLine held={held} />
              </span>
            </Foot>
          ) : null}
          {/* The one thing to do, only once it can be done. */}
          {ending ? (
            <div className="border-border border-t px-4 py-3" data-slot="uploads-all-sent">
              <Button
                variant={props.solid ? "strong" : "secondary"}
                opens={props.solid}
                className="h-auto min-h-11 max-w-full py-1 whitespace-normal max-md:w-full md:min-h-(--button-h)"
                onClick={stop}
              >
                Stop link, tell {tell}
              </Button>
            </div>
          ) : null}
        </>
      )}

      {dragging ? (
        <div
          aria-hidden
          data-slot="uploads-drop"
          className="bg-card soft:bg-popover border-control-border pointer-events-none absolute -inset-px z-10 grid place-items-center rounded-lg border border-dashed text-sm font-medium"
        >
          Drop to upload
        </div>
      ) : null}

      {windowed ? (
        <AfterPage
          load={loadWindow}
          wanted={choosing !== null}
          onLost={() => lost(() => setChoosing(null))}
          props={{
            at: choosing,
            onClose: () => setChoosing(null),
            link,
            cantOpen: props.crewCantOpen,
            corrected: props.corrected,
            onFiles: pickFiles,
            onFolder: pickFolder,
          }}
        />
      ) : null}
      {empty ? null : (
        <AfterPage
          load={loadPanel}
          wanted={panel}
          onLost={() => lost(() => setPanel(false))}
          props={{
            open: panel,
            onOpenChange: setPanel,
            total,
            files,
            leftOut,
            handedIn: props.handedIn,
            cameBack: props.cameBack,
            earlier,
            received,
            link,
            byLinkToSay: props.link?.toSay ?? [],
            owner,
            network: props.network,
            viewerName: props.viewerName,
            stopTells: link.senders.length > 0 ? tell : null,
            onLeave: leave,
            onStop: stop,
          }}
        />
      )}
      <LeaveQuestion asking={asking} onClose={() => setAsking(null)} onLeave={files.leaveOut} />
      <StopQuestion
        asking={asking}
        coming={link.stillUploading}
        onClose={() => setAsking(null)}
        onStop={link.stop}
      />
    </section>
  );
}

function Head({
  version,
  folder,
  short,
  children,
}: {
  version: number | null;
  folder: string | null;
  /** Beside "v2" and Add more a phone has room for one word. */
  short: boolean;
  children: ReactNode;
}) {
  return (
    <header className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 md:min-h-12">
      <h2 className="text-sm font-semibold">
        Uploads{" "}
        {version !== null ? (
          <span className="text-muted-foreground ml-0.5 font-normal">v{version}</span>
        ) : null}
      </h2>
      <span className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-x-4">
        {folder ? (
          <a
            href={folder}
            target="_blank"
            rel="noreferrer"
            data-slot="uploads-folder"
            aria-label="Open in Drive"
            className="pressable text-muted-foreground focus-visible:ring-ring inline-flex min-h-11 items-center gap-1.5 rounded-sm text-sm outline-none focus-visible:ring-2 md:min-h-(--button-h)"
          >
            <span>
              <span className={cn(short && "max-md:hidden")}>Open in </span>
              Drive
            </span>
            <ExternalLinkIcon aria-hidden className="size-3.5" />
          </a>
        ) : null}
        {children}
      </span>
    </header>
  );
}

/** A quiet line of the list, where the upload link will be. */
function CreateLinkRow({ opener, onClick }: { opener: object; onClick: () => void }) {
  return (
    <li className="flex min-w-0">
      <button
        type="button"
        {...opener}
        onClick={onClick}
        className="pressable-row text-muted-foreground focus-visible:ring-ring flex min-h-11 w-full min-w-0 items-center gap-3 px-4 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset md:min-h-10"
      >
        <span aria-hidden className="grid size-5 shrink-0 place-items-center">
          <LinkIcon className="size-4" />
        </span>
        Create an upload link
      </button>
    </li>
  );
}

function Foot({ slot, children }: { slot: string; children: ReactNode }) {
  return (
    <p
      className="border-border text-muted-foreground border-t px-4 py-2.5 text-xs"
      data-slot={slot}
    >
      {children}
    </p>
  );
}

/**
 * Only for the person whose own device is sending: closing MaxOff would stop it. A screen reader reads the
 * words out; the count beside them changes several times a second and is only there to be read.
 */
function KeepOpen({ files }: { files: Pick<Files, "hold" | "soFar"> }) {
  const { lead, text, soFar } = keepOpenWords(files.hold, files.soFar);
  return (
    <>
      <span role="status">
        <span className="text-attention font-semibold">{lead}</span> {text}
      </span>
      {soFar ? <span data-slot="uploads-so-far"> {soFar}</span> : null}
    </>
  );
}

function HeldLine({ held }: { held: Held }) {
  return (
    <>
      {held.words}
      {held.href ? (
        <>
          {" "}
          <Link
            href={held.href}
            data-slot="uploads-drive-settings"
            className="pressable text-foreground font-medium underline underline-offset-4"
          >
            {held.link}
          </Link>
        </>
      ) : null}
      {held.more ? ` ${held.more}` : null}
    </>
  );
}

/** Whoever has no question to answer picks a folder here (a laptop; a phone has no folders to pick). */
function PickFolder({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      data-slot="uploads-pick-folder"
      disabled={disabled}
      onClick={onClick}
      className="pressable text-muted-foreground focus-visible:ring-ring hidden min-h-8 items-center rounded-sm text-sm underline underline-offset-4 outline-none focus-visible:ring-2 disabled:opacity-50 md:inline-flex"
    >
      Pick a folder
    </button>
  );
}

/** The phone's or the computer's own picker. */
function PickInput({
  input,
  slot,
  folder = false,
  onPick,
}: {
  input: RefObject<HTMLInputElement | null>;
  slot: string;
  folder?: boolean;
  onPick: (files: readonly File[]) => void;
}) {
  return (
    <input
      ref={input}
      type="file"
      multiple
      hidden
      data-slot={slot}
      {...(folder ? { webkitdirectory: "" } : {})}
      onChange={(event) => {
        onPick(Array.from(event.target.files ?? []));
        // The same file can be picked again.
        event.target.value = "";
      }}
    />
  );
}
