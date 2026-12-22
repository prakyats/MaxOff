import { ChevronRightIcon, ExternalLinkIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { StatusBadge } from "@/core/ui/composites/status-badge";
import {
  formatSize,
  type HandinFile,
  type HandinRead,
  type HandinVersion,
  isRiskyName,
  sameFileKey,
  statusOf,
  typeLabel,
  versionSummary,
} from "@/modules/handin";
import {
  HandinDriveCheck,
  HandinLeaveOut,
  HandinPutBack,
  HandinRetryCleanup,
} from "@/modules/handin/components/handin-card";
import { HandinAdderLazy } from "@/modules/handin/components/handin-lazy";
import { HandinUploadingBadge } from "@/modules/handin/components/handin-live-badge";
import {
  type HandinVersionView,
  HandinVersions,
} from "@/modules/handin/components/handin-versions";
import { LinkedText } from "@/modules/tasks";

/**
 * v5.0 "Hand in work" on the task's Work view (the approved sample §1, §5–§7; WORKFLOWS §5C), a
 * **server component**, so the card's markup costs no first-load JavaScript (`/tasks/[id]`'s
 * budget is never raised): the version the next Mark done hands in, with its files as they reach
 * the studio Drive, and the versions already handed in. The Owner and the task's Admins get Open
 * in Drive (Q6); everyone else on the task sees names and sizes. Nothing from the files themselves
 * is loaded into MaxOff. Its client parts: Leave out, the Drive check and the add area (lazy).
 */

/** How many files a version shows before "Show all N" (expands in place; no history step). */
const FIRST_FILES = 5;

const FILE_URL = (id: string) => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
const FOLDER_URL = (id: string) =>
  `https://drive.google.com/drive/folders/${encodeURIComponent(id)}`;

export type HandinViewProps = {
  taskId: string;
  read: HandinRead;
  /** Each handed-in version's time, formatted on the server ("26 Nov, 4:12 pm"). */
  handedInAt: Record<number, string>;
  /** Member id → display name, as the task page has them. */
  names: Record<string, string>;
  viewerId: string;
  /** The viewer marks Done (the primary owner, or a freelancer primary's coordinator). */
  viewerMarksDone: boolean;
  /** The freelancer the viewer acts for, when they coordinate the primary owner. */
  onBehalfOf: string | null;
  primaryName: string;
  /** The reason of the latest send-back, shown above the open version (sample §7). */
  changeReason: { by: string; reason: string } | null;
  /**
   * The task's type takes a hand-in (v5.0 "Has hand-in"). Off: the card shows only when a version
   * already holds files (added before the Owner turned it off), never "Handed in with a note only".
   */
  hasHandin: boolean;
  /**
   * Each handed-in version's Mark done note, by version (the approved sample: the note sits with
   * its version's files; owner's walk, 18 Dec 2026: no second "Hand-in" card beside Files).
   */
  notes: Record<number, string>;
  /** Why the latest hand-in was late, shown with it as the old Hand-in card did. */
  lateReason: string | null;
  /**
   * B5: reopened after its hand-in, the last version is earlier work, not the state: folded away
   * under "Earlier hand-in · reopened ‹date›: ‹reason›", as the old Hand-in card did.
   */
  reopenedLabel: string | null;
  /** Each sent-back version's request, by version: who asked and what to fix (sample §7). */
  sentBack: Record<number, { by: string; reason: string }>;
  /** The upload link's card (the Owner and the task's Admins), drawn at the panel's foot. */
  uploads?: HandinUploads | null;
};

export type HandinUploads = {
  node: ReactNode;
  /** A stopped link's totals: the card folds to one row. Null while it is open. */
  stopped: { files: number; bytes: number; people: number } | null;
};

function nameOf(names: Record<string, string>, id: string | null): string {
  return id ? (names[id] ?? "Someone") : "Someone";
}

function shown(files: HandinFile[]): { visible: HandinFile[]; leftOut: HandinFile[] } {
  // A left-out file Drive refused to trash stays in view, with its Try again (owner 18 Dec 2026).
  const settled = (file: HandinFile) =>
    file.state === "left_out" && !(file.cleanup && file.cleanupFailed);
  return {
    visible: files.filter((file) => !settled(file)),
    leftOut: files.filter(settled),
  };
}

function counted(files: HandinFile[]): { count: number; bytes: number } {
  const inDrive = files.filter(
    (file) => file.state === "done" || file.state === "missing_in_drive",
  );
  return { count: inDrive.length, bytes: inDrive.reduce((sum, file) => sum + file.size, 0) };
}

export function HandinView(props: HandinViewProps) {
  const { read } = props;
  const checks =
    read.reviewer && read.versions.some((version) => version.handedIn && version.files.length > 0);
  const open = read.versions.find((version) => !version.handedIn) ?? null;
  const handedIn = read.versions.filter((version) => version.handedIn);
  const mayAddNow = read.taskOpen && read.canAdd;
  const driveOff = mayAddNow && read.drive !== "connected";
  const nothing =
    (!open && handedIn.length === 0 && !mayAddNow) ||
    (!props.hasHandin && !read.versions.some((version) => version.files.length > 0));
  const uploads = props.uploads ?? null;
  if (nothing && !uploads) return null;

  const showOpen = !nothing && showOpenFor(read, open);
  const latest = nothing ? null : (handedIn[0] ?? null);
  const chip = showOpen ? (
    <StatusBadge
      status="handin_open"
      tone="neutral"
      label={
        handedIn.length === 0 ? `v${read.openVersion} · not handed in yet` : "Not handed in yet"
      }
    />
  ) : latest ? (
    <StatusBadge status="handin_done" tone="success" label="Handed in" />
  ) : (
    <StatusBadge status="handin_none" tone="neutral" label="Nothing handed in yet" />
  );

  // One view per version, the open one first, then the handed-in ones, newest first (the approved
  // layout, direction B: the reason pinned to the version it was given for).
  const views: HandinVersionView[] = [];
  if (showOpen) {
    views.push({
      key: `v${read.openVersion}`,
      label: `v${read.openVersion}`,
      sentBack: false,
      body: (
        <div className="flex min-w-0 flex-col gap-3 p-3" data-slot="handin-open">
          {props.changeReason ? (
            <div
              className="bg-attention-soft flex flex-col gap-1 rounded-md px-3 py-2 text-sm"
              data-slot="handin-change-reason"
            >
              <span className="text-attention font-medium">
                Changes requested by {props.changeReason.by}
                {latest ? ` on v${latest.version}` : ""}
              </span>
              <LinkedText text={props.changeReason.reason} />
            </div>
          ) : null}
          {driveOff ? (
            <p
              className="bg-neutral-soft rounded-md px-3 py-2 text-sm"
              data-slot="handin-drive-off"
            >
              Handing in files is off until the Owner reconnects Google Drive. You can still mark
              the task done with a note.
            </p>
          ) : null}
          {open ? (
            <VersionFiles {...props} version={open} openVersion summary={null} emptyText={null} />
          ) : (
            <p className="text-muted-foreground text-sm">
              Add the photos and videos for this task. They go straight into the studio&apos;s Drive
              and stay full quality.
            </p>
          )}
          {mayAddNow && !driveOff ? (
            <HandinAdderLazy
              taskId={props.taskId}
              onBehalfOf={props.onBehalfOf}
              alreadyInDrive={(open?.files ?? [])
                .filter((file) => file.state === "done")
                .map((file) => sameFileKey(file))}
              listed={(open?.files ?? [])
                .filter((file) => file.state === "done" || file.state === "uploading")
                .map((file) => sameFileKey(file))}
              leftOut={leftOutOnly(open?.files ?? [])}
            />
          ) : null}
          {mayAddNow && !props.viewerMarksDone ? (
            <p className="text-muted-foreground text-xs" data-slot="handin-who-hands-in">
              {props.primaryName} marks it done and hands it in.
            </p>
          ) : null}
        </div>
      ),
    });
  }
  if (!nothing) {
    handedIn.forEach((version, index) => {
      const body = (
        <div className="flex min-w-0 flex-col gap-2 p-3" data-slot="handin-version">
          <SentBack request={props.sentBack[version.version] ?? null} version={version.version} />
          {index === 0 ? (
            <LatestVersion {...props} version={version} />
          ) : (
            <>
              <VersionHead
                version={version}
                names={props.names}
                reviewer={read.reviewer}
                at={props.handedInAt[version.version] ?? null}
                note={props.notes[version.version] ?? null}
              />
              <VersionFiles
                {...props}
                version={version}
                openVersion={false}
                summary={null}
                emptyText={
                  props.notes[version.version]
                    ? "Handed in with a note only."
                    : "Handed in without files."
                }
              />
            </>
          )}
        </div>
      );
      views.push({
        key: `v${version.version}`,
        label: `v${version.version}`,
        sentBack: Boolean(props.sentBack[version.version]),
        // B5: reopened after its hand-in, the last version is earlier work, folded under its label.
        body:
          index === 0 && props.reopenedLabel ? (
            <details data-slot="task-hand-in-earlier" className="group min-w-0 px-3 pt-1">
              <summary className="text-muted-foreground focus-visible:ring-ring flex min-h-11 cursor-pointer items-center gap-2 rounded-md text-sm break-words outline-none focus-visible:ring-2">
                <ChevronRightIcon
                  aria-hidden
                  className="size-4 shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none"
                />
                <span className="min-w-0">{props.reopenedLabel}</span>
              </summary>
              <div className="-mx-3">{body}</div>
            </details>
          ) : (
            body
          ),
      });
    });
  }

  return (
    <section
      aria-labelledby="task-handin-title"
      data-slot="handin-card"
      className="border-border bg-card flex min-w-0 flex-col rounded-lg border"
    >
      {checks ? <HandinDriveCheck taskId={props.taskId} /> : null}
      <HandinVersions
        head={
          <>
            <h2 id="task-handin-title" className="text-sm font-semibold">
              Hand-in
            </h2>
            {chip}
          </>
        }
        views={views}
      />
      {uploads ? <UploadsSlot uploads={uploads} alone={views.length === 0} /> : null}
    </section>
  );
}

/**
 * The upload link's files at the panel's foot (direction B): a stopped link folds to one row
 * ("Sent with the upload link · 6 files · 37.3 MB from 1 person · Link stopped"), opening the
 * card in place (native details: no history step); an active link, or the offer to make one,
 * keeps its card open in that slot.
 */
function UploadsSlot({ uploads, alone }: { uploads: HandinUploads; alone: boolean }) {
  if (!uploads.stopped) {
    return (
      <div
        data-slot="handin-uploads"
        // A phone gives the card the full width (its own padding is enough; at 200% text its
        // buttons need every pixel); a laptop sets it in from the panel's edges.
        className={cn("min-w-0 md:p-3", !alone && "border-border border-t")}
      >
        {uploads.node}
      </div>
    );
  }
  const { files, bytes, people } = uploads.stopped;
  return (
    <details
      data-slot="handin-uploads"
      className={cn("group min-w-0", !alone && "border-border border-t")}
    >
      <summary className="focus-visible:ring-ring flex min-h-[52px] cursor-pointer items-center gap-2 px-3 py-2 text-sm outline-none focus-visible:ring-2">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-medium">Sent with the upload link</span>
          <span className="text-muted-foreground text-xs">
            {files === 1 ? "1 file" : `${files} files`} · {formatSize(bytes)} from{" "}
            {people === 1 ? "1 person" : `${people} people`}
          </span>
        </span>
        <StatusBadge status="link_stopped" tone="neutral" label="Link stopped" />
        <ChevronRightIcon
          aria-hidden
          className="text-muted-foreground size-4 shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none"
        />
      </summary>
      <div className="min-w-0 md:px-3 md:pb-3">{uploads.node}</div>
    </details>
  );
}

/** Who sent a version back and what to fix, inside its fold (the approved sample §7). */
function SentBack({
  request,
  version,
}: {
  request: { by: string; reason: string } | null;
  version: number;
}) {
  if (!request) return null;
  return (
    <div
      className="bg-attention-soft flex flex-col gap-1 rounded-md px-3 py-2 text-sm"
      data-slot="handin-sent-back"
    >
      <span className="text-attention font-medium">
        Changes requested by {request.by} on v{version}
      </span>
      <LinkedText text={request.reason} />
    </div>
  );
}

/** The open version shows while the task is open and there is one, or files may be added now. */
function showOpenFor(read: HandinRead, open: HandinVersion | null): boolean {
  return read.taskOpen && (open !== null || (read.taskOpen && read.canAdd));
}

/** The last handed-in version: who, when, the note (and why it was late), then its files. */
function LatestVersion(props: HandinViewProps & { version: HandinVersion }) {
  const { version } = props;
  const note = props.notes[version.version] ?? null;
  return (
    <>
      <VersionHead
        version={version}
        names={props.names}
        reviewer={props.read.reviewer}
        at={props.handedInAt[version.version] ?? null}
        note={note}
        lateReason={props.lateReason}
      />
      <VersionFiles
        {...props}
        version={version}
        openVersion={false}
        summary={null}
        emptyText={note ? "Handed in with a note only." : "Handed in without files."}
      />
    </>
  );
}

function countPair(files: HandinFile[]): [number, number] {
  const { count, bytes } = counted(files);
  return [count, bytes];
}

function VersionHead({
  version,
  names,
  reviewer,
  at,
  note,
  lateReason = null,
}: {
  version: HandinVersion;
  names: Record<string, string>;
  reviewer: boolean;
  at: string | null;
  note: string | null;
  lateReason?: string | null;
}) {
  const who = version.onBehalfOf
    ? `${nameOf(names, version.submittedBy)} for ${nameOf(names, version.onBehalfOf)}`
    : nameOf(names, version.submittedBy);
  const [count, bytes] = countPair(version.files);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      <span className="text-muted-foreground min-w-0 flex-1 text-xs break-words">
        v{version.version} · {who}
        {at ? ` · ${at}` : ""} · {versionSummary(count, bytes)}
      </span>
      {reviewer && version.folderId ? (
        <a
          href={FOLDER_URL(version.folderId)}
          target="_blank"
          rel="noreferrer"
          className="pressable inline-flex min-h-11 items-center gap-1 text-sm underline underline-offset-4"
          data-slot="handin-folder-link"
        >
          {/* One task folder (owner 18 Dec 2026): every version's files sit in it. */}
          Open the folder in Drive
          <ExternalLinkIcon aria-hidden className="size-3.5" />
        </a>
      ) : null}
      {note ? (
        <LinkedText
          text={note}
          className="bg-muted basis-full rounded-md px-3 py-2 text-sm"
          slot="handin-version-note"
        />
      ) : null}
      {lateReason ? (
        <p className="basis-full text-sm break-words" data-slot="task-late-reason">
          <span className="text-muted-foreground">Late: </span>
          {lateReason}
        </p>
      ) : null}
    </div>
  );
}

function VersionFiles({
  version,
  openVersion,
  emptyText,
  names,
  viewerMarksDone,
  onBehalfOf,
  read,
  taskId,
}: HandinViewProps & {
  version: HandinVersion;
  openVersion: boolean;
  summary: null;
  emptyText: string | null;
}) {
  const { visible, leftOut } = shown(version.files);
  if (visible.length === 0 && leftOut.length === 0) {
    return emptyText ? <p className="text-muted-foreground text-sm">{emptyText}</p> : null;
  }
  const row = (file: HandinFile, left = false) => (
    <FileRow
      key={file.id}
      taskId={taskId}
      file={file}
      addedBy={
        left
          ? file.leftOutBy
            ? `left out by ${nameOf(names, file.leftOutBy)}`
            : "left out"
          : file.mine
            ? null
            : nameOf(names, file.onBehalfOf ?? file.addedBy)
      }
      reviewer={read.reviewer}
      canLeaveOut={!left && openVersion && read.taskOpen && (file.mine || viewerMarksDone)}
      canPutBack={openVersion && read.taskOpen && (file.mine || viewerMarksDone)}
      canRetry={file.mine || viewerMarksDone}
      onBehalfOf={file.mine ? null : onBehalfOf}
    />
  );
  const more = visible.slice(FIRST_FILES);
  // "Show all" opens in place (native details: no history step, no script).
  const label = [
    more.length > 0 ? `Show all ${visible.length}` : null,
    leftOut.length > 0 ? `${leftOut.length} left out` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="flex min-w-0 flex-col">
      <ul className="flex min-w-0 flex-col" aria-label={`Files in v${version.version}`}>
        {visible.slice(0, FIRST_FILES).map((file) => row(file))}
      </ul>
      {label ? (
        <details className="group min-w-0">
          <summary
            className="text-muted-foreground focus-visible:ring-ring flex min-h-11 cursor-pointer items-center justify-center rounded-md text-sm outline-none focus-visible:ring-2"
            data-slot="handin-show-all"
          >
            {label}
          </summary>
          {more.length > 0 ? (
            <ul className="flex min-w-0 flex-col" aria-label={`More files in v${version.version}`}>
              {more.map((file) => row(file))}
            </ul>
          ) : null}
          {leftOut.length > 0 ? (
            <ul className="flex min-w-0 flex-col opacity-80" aria-label="Left out">
              {leftOut.map((file) => row(file, true))}
            </ul>
          ) : null}
        </details>
      ) : null}
    </div>
  );
}

/** The left-out files that are not in the version again (the same file, added once more). */
function leftOutOnly(files: HandinFile[]): string[] {
  const keysOf = (out: boolean) =>
    files.filter((file) => (file.state === "left_out") === out).map((file) => sameFileKey(file));
  const inVersion = new Set(keysOf(false));
  return keysOf(true).filter((key) => !inVersion.has(key));
}

/** What a left-out file's row says of Drive: what is still owed there, or how the last step ended. */
function leftOutNote(file: HandinFile): string | null {
  const { cleanup, cleanupFailed, checkDrive, trashedAt } = file;
  if (file.gone) return "No longer in Drive, so it stays left out.";
  if (cleanup === "untrash") {
    return cleanupFailed ? "Drive didn't put it back yet." : "Putting it back…";
  }
  if (cleanup === null && cleanupFailed) {
    return checkDrive
      ? "Still left out. Check Drive: MaxOff couldn't find this file there, so it put nothing back."
      : "Drive didn't put it back.";
  }
  if (checkDrive) {
    return "Left out. Check Drive: MaxOff couldn't tell which file it was, so it moved nothing to the trash.";
  }
  if (cleanupFailed) {
    return cleanup === "cancel"
      ? "Drive didn't stop its upload yet."
      : "Drive didn't move it to the trash yet.";
  }
  return trashedAt ? "Moved to Drive's trash. It can be restored there for 30 days." : null;
}

function FileRow({
  taskId,
  file,
  addedBy,
  reviewer,
  canLeaveOut,
  canPutBack,
  canRetry,
  onBehalfOf,
}: {
  taskId: string;
  file: HandinFile;
  addedBy: string | null;
  reviewer: boolean;
  canLeaveOut: boolean;
  /** Owner 18 Dec 2026: the open version's own people put a trashed file back. */
  canPutBack: boolean;
  /** And try a refused Drive step again (also after Mark done, for a trash or a stop). */
  canRetry: boolean;
  onBehalfOf: string | null;
}) {
  const status = statusOf(file.state);
  // Its name in Drive ("v1 - photo3.jpg") once known: the name a send-back's "Redo:" line uses.
  const name = file.driveName ?? file.name;
  const where = [file.relativePath, formatSize(file.size), addedBy].filter(Boolean).join(" · ");
  const leaveable = canLeaveOut && file.state !== "left_out" && file.state !== "missing_in_drive";
  const left = file.state === "left_out";
  const note = left
    ? leftOutNote(file)
    : file.redoneIn !== null
      ? file.movedEarlier
        ? `In "Earlier versions"`
        : `Moving to "Earlier versions"…`
      : null;
  return (
    <li
      className="border-border flex min-h-[60px] min-w-0 items-center gap-3 border-t py-2 first:border-t-0"
      data-slot="handin-file"
      data-state={file.state}
    >
      <span
        aria-hidden
        className="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-md text-xs font-semibold"
      >
        {typeLabel(file.name)}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium [overflow-wrap:anywhere]">{name}</span>
        <span className="text-muted-foreground text-xs [overflow-wrap:anywhere]">{where}</span>
        {note ? (
          <span className="text-muted-foreground text-xs text-pretty" data-slot="handin-file-note">
            {note}
          </span>
        ) : null}
        {/* Under the name, not beside it: on a phone a third chip pushed Leave out past the
            card's edge (the v5.0 design pass). */}
        {isRiskyName(file.name) ? (
          <span className="mt-0.5 flex">
            <StatusBadge status="risky" tone="neutral" label="Check before opening" />
          </span>
        ) : null}
      </span>
      {file.redoneIn !== null ? (
        <StatusBadge status="redone" tone="neutral" label={`Redone in v${file.redoneIn}`} />
      ) : file.redo && file.state === "done" ? (
        <StatusBadge status="redo" tone="info" label="To redo" />
      ) : null}
      {file.state === "done" && reviewer && file.driveFileId ? (
        <a
          href={FILE_URL(file.driveFileId)}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open ${name} in Drive`}
          className="pressable inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 text-sm underline underline-offset-4"
          data-slot="handin-open-file"
        >
          <span className="hidden sm:inline">Open in Drive</span>
          <ExternalLinkIcon aria-hidden className="size-4" />
        </a>
      ) : file.state === "done" && file.afterHandin ? (
        <StatusBadge status="after" tone="neutral" label="Arrived after hand-in" />
      ) : file.state === "uploading" ? (
        <HandinUploadingBadge taskId={taskId} fileKey={sameFileKey(file)} fileId={file.id} />
      ) : file.state === "done" && file.redoneIn !== null ? null : (
        <StatusBadge status={file.state} tone={status.tone} label={status.label} />
      )}
      {leaveable ? (
        <HandinLeaveOut
          fileId={file.id}
          name={name}
          onBehalfOf={onBehalfOf}
          uploading={file.state === "uploading" || file.state === "failed"}
        />
      ) : left &&
        // A refused trash or stop; or a Put back whose answer never came.
        (file.cleanup === "untrash" || (file.cleanup && file.cleanupFailed && !file.checkDrive)) &&
        canRetry ? (
        <HandinRetryCleanup fileId={file.id} name={name} onBehalfOf={onBehalfOf} />
      ) : left && file.trashedAt && file.cleanup === null && canPutBack ? (
        <HandinPutBack fileId={file.id} name={name} onBehalfOf={onBehalfOf} />
      ) : null}
    </li>
  );
}
