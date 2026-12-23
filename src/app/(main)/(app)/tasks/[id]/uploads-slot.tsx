import type { ReactNode } from "react";

import { nameShortener } from "@/core/lib/short-name";
import { can, type MemberRole } from "@/core/permissions";
import { formatDateTime, formatIST, systemClock } from "@/core/time";
import { clockWords, dayClockWords, dayKeyWords } from "@/core/time/clock-words";
import {
  type HandinFile,
  type HandinRead,
  type HandinVersion,
  isRiskyName,
  leftOutNote,
  type ListedFile,
  type ListedLink,
  standing,
  versionSummary,
} from "@/modules/handin";
import {
  lateReasonsByVersion,
  LinkedText,
  type PeopleIndex,
  reopenAfterHandIn,
  sendBacksByVersion,
  type Task,
  type TaskActions,
  type TaskReview,
  type TaskSubmission,
} from "@/modules/tasks";
import { type CardRead, checkBeforeOpening } from "@/modules/uploads";

import { type EarlierVersion, UploadsCard } from "./uploads-card";
import { countWays, heldWords, waysOf } from "./uploads-words";

const FILE_URL = (id: string) => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
const FOLDER_URL = (id: string) =>
  `https://drive.google.com/drive/folders/${encodeURIComponent(id)}`;

/**
 * v5.5: a task's one **Uploads** place (WORKFLOWS §5C; the page's one line for it). What the page has
 * read already becomes what this viewer sees: which ways they have (the database's own answer,
 * `choices`), whose files they are, why a version came back, and whom the end of the upload link tells.
 * Names, times and texts are written here, so the card's own code carries no date library.
 *
 * It is drawn with the page, never streamed in after it (a panel arriving later moved the stages under
 * it once), fills the width it is given, and is nothing at all when there is nothing to show or to add.
 */
export async function UploadsSlot({
  task,
  viewer,
  read: reading,
  link: linking,
  hasHandin,
  people,
  assignees,
  crewOnTask,
  handin,
  submissions,
  reviews,
  activity,
  solid,
}: {
  task: Pick<Task, "id" | "state" | "primaryOwnerId">;
  viewer: { id: string; role: MemberRole };
  read: Promise<HandinRead>;
  /** The upload link, for whoever may manage uploads. */
  link: Promise<CardRead> | null;
  /** The task's type takes files. Off, the place shows only what is there already. */
  hasHandin: boolean;
  people: PeopleIndex;
  assignees: readonly { memberId: string }[];
  /** Someone on the task can't open what is in Drive. */
  crewOnTask: boolean;
  handin: TaskActions["handin"];
  submissions: readonly TaskSubmission[];
  reviews: readonly TaskReview[];
  activity: Parameters<typeof lateReasonsByVersion>[0];
  /** The page has no next step of its own, so the end of the upload link may be its solid button. */
  solid: boolean;
}) {
  const [read, linkRead] = await Promise.all([reading, linking]);
  const now = systemClock();
  const nameOf = (id: string | null) => (id ? (people[id]?.name ?? "Someone") : "Someone");
  const shorten = nameShortener(Object.values(people).map((person) => person.name));
  const short = (id: string | null) => shorten(nameOf(id));

  const working =
    handin.onBehalfOf !== null || assignees.some((assignee) => assignee.memberId === viewer.id);
  const toDecide = task.state === "submitted" || task.state === "admin_approved";
  const ways = waysOf(read.choices, read.drive);
  const held = heldWords({
    choices: read.choices,
    managesDrive: can(viewer.role, "drive.manage"),
    working,
    toDecide,
    drive: read.drive,
  });

  // The version being worked on, or the last one handed in. The ones before it fold to a line each.
  const open = read.versions.find((version) => !version.handedIn) ?? null;
  const handed = read.versions.filter((version) => version.handedIn);
  const inView = read.taskOpen ? open : (handed[0] ?? open);
  const before = handed.filter((version) => version !== inView);

  // Once a task has had an upload link its place stays: who stopped it, and when, is one tap in.
  const card = linkRead?.kind === "card" && linkRead.card.state !== "none" ? linkRead.card : null;
  const hasFiles = read.versions.some(
    (version) =>
      version.files.length > 0 || version.driveLinks.length > 0 || (version.link?.files ?? 0) > 0,
  );
  const something =
    hasFiles || card !== null || read.received !== null || (hasHandin && before.length > 0);
  if (!something && countWays(ways) === 0 && linkRead?.kind !== "failed") {
    // A reviewer is told when there is nothing to look at; whoever did the work, how to add some.
    if (hasHandin && toDecide && handed.length > 0 && (read.reviewer || working))
      return (
        <QuietPlace>
          {working
            ? "Handed in without files. To add some, ask for changes."
            : "Handed in without files."}
        </QuietPlace>
      );
    if (!hasHandin || !held || toDecide) return null;
  }

  const listed = (file: HandinFile): ListedFile => ({
    id: file.id,
    name: file.name,
    driveName: file.driveName,
    relativePath: file.relativePath,
    size: file.size,
    state: file.state,
    failedReason: file.failedReason,
    stuck: file.stuck,
    mine: file.mine,
    by: file.mine ? "You" : (file.link?.sender ?? short(file.onBehalfOf ?? file.addedBy)),
    at: file.doneAt ? whenWords(file.doneAt, now) : null,
    href: file.state === "done" && file.driveFileId ? FILE_URL(file.driveFileId) : null,
    afterHandin: file.afterHandin,
    redo: file.redo,
    redoneIn: file.redoneIn,
    canLeaveOut: file.canLeaveOut,
    canPutBack: file.canPutBack,
    canRetry: file.canRetry,
    leftOutBy: file.leftOutBy
      ? file.leftOutBy === viewer.id
        ? "you"
        : short(file.leftOutBy)
      : null,
    careful: file.link ? checkBeforeOpening(file.name) : isRiskyName(file.name),
    note:
      file.state === "left_out"
        ? leftOutNote(file)
        : file.redoneIn === null
          ? null
          : file.movedEarlier
            ? 'In "Earlier versions"'
            : 'Moving to "Earlier versions"…',
  });
  const pasted = (version: HandinVersion | null): ListedLink[] =>
    (version?.driveLinks ?? []).map((one) => ({
      ...one,
      by: one.mine ? "You" : short(one.onBehalfOf ?? one.pastedBy),
    }));
  // What came by the upload link has a row a sender, not a row a file: only those that are to be done
  // again, or came too late for their version, are named.
  const added = (version: HandinVersion | null) =>
    (version?.files ?? []).filter((file) => file.link === null).map(listed);
  const byLinkToSay = (version: HandinVersion) =>
    version.files
      .filter(
        (file) => file.link !== null && (file.redo || file.redoneIn !== null || file.afterHandin),
      )
      .map(listed);

  const back = sendBacksByVersion(submissions, reviews);
  const latest = handed[0] ?? null;
  const reopened = reopenAfterHandIn(submissions[0] ?? null, activity);
  const lastBack = latest ? (back[latest.version] ?? null) : null;
  const lateBy = lateReasonsByVersion(activity);

  // The link last made belongs to the version in view, or to the one handed in as it stopped (Mark done
  // itself stops it).
  const stoppedAt = card?.link?.stoppedAt ? Date.parse(card.link.stoppedAt) : null;
  const linkVersion =
    stoppedAt === null
      ? null
      : (before.findLast(
          (version) => version.submittedAt !== null && Date.parse(version.submittedAt) >= stoppedAt,
        )?.version ?? null);

  const earlier: EarlierVersion[] = before.map((version) => {
    const request = back[version.version] ?? null;
    const again = version === latest ? reopened : null;
    const note = submissions.find((one) => one.version === version.version)?.note ?? null;
    const late = lateBy[version.version] ?? null;
    const line = handedInLine(version, nameOf);
    return {
      version: version.version,
      state: again ? "Reopened" : request ? "Sent back" : null,
      handedInAt: version.submittedAt,
      line: line
        ? [line, handedInSummary(version, read.reviewer)].filter(Boolean).join(" · ")
        : null,
      why: (
        <>
          {request ? (
            <LinkedText
              text={request.reason}
              lead={`Sent back by ${short(request.reviewerId)}: `}
            />
          ) : null}
          {again ? (
            <LinkedText
              text={again.reason ?? "no reason given"}
              lead={`Reopened ${formatIST(again.at, "d MMM")}: `}
            />
          ) : null}
        </>
      ),
      note: note ? <LinkedText text={note} lead={`${short(version.submittedBy)}: `} /> : null,
      late: late ? <LinkedText slot="uploads-late" text={late} lead="Late: " /> : null,
      files: added(version),
      pasted: pasted(version).filter((one) => one.state !== "left_out"),
      link: version.link,
      linkEnded: version.version === linkVersion,
      byLinkToSay: byLinkToSay(version),
    };
  });

  // Why it is back leads the card of whoever has to fix it; it is one tap in for everyone else.
  const why = reopened?.reason
    ? { lead: "Reopened:", text: reopened.reason }
    : lastBack
      ? { lead: `${short(lastBack.reviewerId)} asked:`, text: lastBack.reason }
      : null;

  // The task has one folder in Drive, whichever version or link it was made for.
  const folderId =
    inView?.folderId ??
    before.find((version) => version.folderId)?.folderId ??
    card?.taskFolderId ??
    null;

  // The end of the link tells whoever marks the task done: a freelancer's coordinator for them.
  const primary = people[task.primaryOwnerId];
  const told =
    primary?.engagement === "freelance" ? (primary.coordinatorId ?? null) : task.primaryOwnerId;

  return (
    <UploadsCard
      taskId={task.id}
      viewerId={viewer.id}
      inView={inView?.version ?? read.openVersion}
      role={viewer.role}
      full={working || viewer.role === "staff"}
      open={read.taskOpen}
      ways={ways}
      held={held}
      version={before.length > 0 ? (inView?.version ?? read.openVersion) : null}
      files={added(inView)}
      pasted={pasted(inView)}
      says={standing(read, inView?.driveLinks ?? [])}
      connected={read.drive === "connected"}
      handedIn={inView?.handedIn ? handedInLine(inView, nameOf) : null}
      earlier={earlier}
      asked={
        working && read.taskOpen && why ? (
          <LinkedText
            slot="uploads-asked"
            className="px-4 pb-1 text-sm"
            text={why.text}
            lead={<span className="text-attention font-medium">{why.lead} </span>}
          />
        ) : null
      }
      received={read.received}
      link={
        linkRead && linkRead.kind !== "none"
          ? {
              card: linkRead.kind === "card" ? linkRead.card : null,
              readAt: now.getTime(),
              // Its senders are those on the link that works, and those the read names.
              inView: linkVersion === null,
              senders: inView?.link?.senders.map((sender) => sender.id) ?? null,
              handedIn: read.taskOpen ? null : (inView?.link ?? NO_LINK_FILES),
              toSay: inView ? byLinkToSay(inView) : [],
            }
          : null
      }
      solid={solid}
      tell={told && told !== viewer.id ? short(told) : null}
      viewerName={people[viewer.id]?.name ?? null}
      onBehalfOf={handin.onBehalfOf}
      folder={read.reviewer && folderId ? FOLDER_URL(folderId) : null}
      checks={
        read.reviewer &&
        read.versions.some(
          (version) =>
            (version.handedIn &&
              (version.files.length > 0 ||
                version.driveLinks.some((one) => one.driveId !== null))) ||
            (version.link?.files ?? 0) > 0,
        )
      }
      network={can(viewer.role, "uploads.network")}
      crewCantOpen={crewOnTask && viewer.role !== "staff"}
      corrected={lastBack !== null && reopened === null}
    />
  );
}

const NO_LINK_FILES = { files: 0, bytes: 0 };

/** The place when there is nothing in it but a line. */
function QuietPlace({ children }: { children: ReactNode }) {
  return (
    <section
      aria-label="Uploads"
      data-slot="uploads-place"
      data-empty=""
      className="border-border bg-card text-muted-foreground min-w-0 rounded-lg border px-4 py-3 text-sm"
    >
      {children}
    </section>
  );
}

/** "Handed in by Rohan Das, 22 Dec, 5:40 pm", or "… Ravi for Asha". */
function handedInLine(
  version: HandinVersion,
  nameOf: (id: string | null) => string,
): string | null {
  if (!version.submittedAt) return null;
  const who = version.onBehalfOf
    ? `${nameOf(version.submittedBy)} for ${nameOf(version.onBehalfOf)}`
    : nameOf(version.submittedBy);
  return `Handed in by ${who}, ${formatDateTime(version.submittedAt)}`;
}

/**
 * "14 files · 5.4 GB": what that version handed in, also what Drive no longer has. Null for the Crew when
 * none was added or pasted on the task: they aren't told whether some came by the upload link, so "no files"
 * may be wrong.
 */
function handedInSummary(version: HandinVersion, reviewer: boolean): string | null {
  const added = version.files.filter(
    (file) => file.link === null && (file.state === "done" || file.state === "missing_in_drive"),
  );
  const pasted = version.driveLinks.filter((one) => one.state !== "left_out");
  if (!reviewer && added.length + pasted.length === 0) return null;
  return versionSummary(
    added.length +
      (version.link?.files ?? 0) +
      pasted.reduce((sum, one) => sum + one.filesCopied - one.filesLate, 0),
    added.reduce((sum, file) => sum + file.size, version.link?.bytes ?? 0) +
      pasted.reduce((sum, one) => sum + one.bytesCopied - one.bytesLate, 0),
  );
}

/** The time today, else the day and time. */
function whenWords(at: string, now: Date): string {
  const when = new Date(at);
  return dayKeyWords(when) === dayKeyWords(now) ? clockWords(when) : dayClockWords(when);
}
