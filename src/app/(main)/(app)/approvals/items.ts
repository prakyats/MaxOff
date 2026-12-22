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

/** When it was handed in, by whom, and which version from the second on. */
function handedInWords(
  { row, submission }: TaskToDecide,
  by: string | null,
  version: boolean,
): string {
  const at = submission?.at ?? row.submittedAt;
  return [
    by,
    at ? formatDateTime(at) : null,
    version && submission && submission.version > 1 ? `version ${submission.version}` : null,
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * A task waiting for the Owner, on Approvals and Today (owner 22 Dec 2026): its name and its deadline;
 * in the panel who handed it in, by first name (`short`), and when.
 */
export function ownerTaskItem(
  item: TaskToDecide,
  read: Read,
  short: Names,
  today: ISODate,
): Omit<TaskApprovalItem, "unread"> {
  const { row, submission, lateReason } = item;
  const by = submission ? pairName(short, submission.submittedBy, submission.onBehalfOf) : null;
  return {
    ...common(item, read),
    subtitle: approvalFact({ dueAt: row.dueAt, lateReason }, today),
    statusLabel: stateLabel(row, { finalApprover: true }),
    handedIn: handedInWords(item, by, true) || "Done",
    approvedLabel: `Approved ${row.title}`,
  };
}

/** A task an Admin checks (4.5): every detail in the row, who handed it in, when, and its files. */
export function adminTaskItem(item: TaskToDecide, read: Read): Omit<TaskApprovalItem, "unread"> {
  const { row, submission, lateReason } = item;
  const shared = common(item, read);
  const by = submission
    ? pairName(read.names, submission.submittedBy, submission.onBehalfOf)
    : null;
  // Its files' tag says the version ("v2 · 14 files"); without files the words do.
  const handedIn = handedInWords(item, by ? `Done by ${by}` : "Done", shared.fileCount === 0);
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
