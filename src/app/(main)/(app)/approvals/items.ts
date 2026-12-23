import { formatDateTime, type ISODate } from "@/core/time";
import type { AvatarPerson } from "@/core/ui/composites/person-avatar";
import { handInTag } from "@/modules/handin";
import {
  approvalFact,
  deadlineLabel,
  pairName,
  stateLabel,
  type TaskToDecide,
} from "@/modules/tasks";
import type { TaskApprovalItem } from "@/modules/tasks/components/task-approval-group";

type Names = Readonly<Record<string, string>>;
type Read = {
  /** The members' full names. */
  names: Names;
  /** Each member's photo (the directory the page already read, #89). */
  faces: Readonly<Record<string, AvatarPerson>>;
  /** v5.0: each handed-in version's files in Drive (`countHandinFiles`). */
  files: Readonly<Record<string, number>>;
};

/** What the Owner's and an Admin's item share: the photo is whoever handed it in, else the primary owner. */
function common({ row, submission, lateReason }: TaskToDecide, { names, faces, files }: Read) {
  const avatar = faces[submission?.submittedBy ?? row.primaryOwnerId];
  return {
    id: row.id,
    title: row.title,
    ...(avatar ? { avatar } : {}),
    status: row.state,
    primaryName: names[row.primaryOwnerId] ?? "The people on it",
    deadline: deadlineLabel(row.dueAt).replace(/^Due /, ""),
    note: submission?.note ?? null,
    lateReason,
    fileCount: submission ? (files[submission.id] ?? 0) : 0,
    submissionId: submission?.id ?? null,
  };
}

/** Who handed it in, by full name ("Asha Nair for Sameer Khan"), and which version it is without files. */
function handedInWords(
  { row, submission }: TaskToDecide,
  by: string | null,
  files: number,
): string {
  const at = submission?.at ?? row.submittedAt;
  return [
    by,
    at ? formatDateTime(at) : null,
    // With files their tag says the version ("v2 · 14 files", or "v2" beside the panel's own list).
    submission && submission.version > 1 && files === 0 ? `version ${submission.version}` : null,
  ]
    .filter(Boolean)
    .join(", ");
}
const handedInBy = ({ submission }: TaskToDecide, { names }: Read): string | null =>
  submission ? pairName(names, submission.submittedBy, submission.onBehalfOf) : null;

/**
 * A task waiting for the Owner, on Approvals and Today (owner 22 Dec 2026): its name and its deadline;
 * in the panel who handed it in, by full name (settled 20 Dec: first names in short lists, full names one
 * tap in), when, and which version.
 */
export function ownerTaskItem(
  item: TaskToDecide,
  read: Read,
  today: ISODate,
): Omit<TaskApprovalItem, "unread"> {
  const { row, submission, lateReason } = item;
  const shared = common(item, read);
  const handedIn = handedInWords(item, handedInBy(item, read), shared.fileCount) || "Done";
  return {
    ...shared,
    subtitle: approvalFact({ dueAt: row.dueAt, lateReason }, today),
    statusLabel: stateLabel(row, { finalApprover: true }),
    handedIn:
      submission && shared.fileCount > 0 ? `${handedIn} · v${submission.version}` : handedIn,
    approvedLabel: `Approved ${row.title}`,
  };
}

/** A task an Admin checks (4.5): every detail in the row, who handed it in, when, and its files. */
export function adminTaskItem(item: TaskToDecide, read: Read): Omit<TaskApprovalItem, "unread"> {
  const { row, submission, lateReason } = item;
  const shared = common(item, read);
  const by = handedInBy(item, read);
  const handedIn = handedInWords(item, by ? `Done by ${by}` : "Done", shared.fileCount);
  return {
    ...shared,
    subtitle: [
      handedIn,
      submission ? handInTag(submission.version, shared.fileCount) : "",
      lateReason ? "late" : "",
    ]
      .filter(Boolean)
      .join(" · "),
    statusLabel: "Waiting for your check",
    handedIn,
    approvedLabel: `Checked ${row.title}: on to the Owner`,
  };
}

/**
 * The oldest `limit` waiting items **in the Approvals group order** (Attendance · Leave · Extra
 * work · Expenses · Staff tasks, each oldest first; Kickoff 6 decision 5): the first group's
 * oldest, then the next group's, until `limit` are taken.
 */
export function firstInGroupOrder<G extends Record<string, readonly unknown[]>>(
  groups: G,
  order: readonly (keyof G)[],
  limit: number,
): { [K in keyof G]: G[K] } {
  let left = limit;
  const taken = {} as { [K in keyof G]: G[K] };
  for (const key of order) {
    const list = groups[key] ?? [];
    const slice = list.slice(0, Math.max(0, left));
    left -= slice.length;
    taken[key] = slice as unknown as G[typeof key];
  }
  return taken;
}
