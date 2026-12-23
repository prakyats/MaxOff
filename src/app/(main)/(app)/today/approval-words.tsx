import { formatShortDay, type ISODate } from "@/core/time";
import type { ApprovalWaiting } from "@/core/ui/composites/compact-line";
import type { ApprovalRowWords } from "@/core/ui/composites/approval-group-skeleton";
import {
  type EarlyLeaveRequest,
  earlyLeavePreviewDetail,
  noteDetail,
  pendingDetail,
  type PendingDay,
} from "@/modules/attendance";
import { claimDetail } from "@/modules/expenses";
import { pendingLeaveDetail } from "@/modules/leave";
import { UnreadMarker } from "@/modules/tasks";

type Member = { id: string; memberId: string };
type Shown = {
  early: readonly EarlyLeaveRequest[];
  days: readonly PendingDay[];
  requests: readonly (Member & Parameters<typeof pendingLeaveDetail>[0])[];
  notes: readonly (Member & Parameters<typeof noteDetail>[0])[];
  claims: readonly (Member & Parameters<typeof claimDetail>[0])[];
  tasks: readonly { id: string; title: string; subtitle: string; unread: number }[];
};

/**
 * What each Needs you row will say, for its loading rows (`ApprovalRowSkeletons`): the rows come in
 * their own chunks, and a name or a fact that wraps on a phone keeps its lines from the first paint.
 * The same words as the groups' own preview rows, from the same functions (`today-calm.spec`
 * measures the list both ways).
 */
export function approvalWords(
  shown: Shown,
  waiting: Record<keyof Shown, Readonly<Record<string, ApprovalWaiting>>>,
  nameOf: (memberId: string) => string,
  today: ISODate,
): Record<keyof Shown, ApprovalRowWords[]> {
  const day = (date: string) => formatShortDay(date, today);
  return {
    early: shown.early.map((request) => ({
      kind: request.state === "waiting" ? "Leaving early" : "Left early",
      title: nameOf(request.memberId),
      detail: earlyLeavePreviewDetail(request, today, day),
      waiting: waiting.early[request.id],
      person: true,
      button: "Approve",
    })),
    days: shown.days.map((pending) => ({
      title: nameOf(pending.memberId),
      detail: pendingDetail(pending, today),
      waiting: waiting.days[pending.id],
      person: true,
      button: "Approve",
    })),
    requests: shown.requests.map((request) => ({
      kind: "Leave",
      title: nameOf(request.memberId),
      detail: pendingLeaveDetail(request, today),
      waiting: waiting.requests[request.id],
      person: true,
      button: "Approve",
    })),
    notes: shown.notes.map((note) => ({
      title: nameOf(note.memberId),
      detail: noteDetail(note, today),
      waiting: waiting.notes[note.id],
      person: true,
      button: "Review",
    })),
    claims: shown.claims.map((claim) => ({
      kind: "Expense",
      title: nameOf(claim.memberId),
      detail: claimDetail(claim, today),
      waiting: waiting.claims[claim.id],
      person: true,
      button: "Review",
    })),
    tasks: shown.tasks.map((task) => ({
      title: task.title,
      marker: <UnreadMarker count={task.unread} />,
      detail: task.subtitle,
      waiting: waiting.tasks[task.id],
      button: "Approve",
    })),
  };
}

const counted = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

/** What each group's rows are, for the line in their place when their code did not load. */
export function missingWords(counts: Record<keyof Shown | "routine", number>) {
  return {
    early: counted(counts.early, "request to leave early", "requests to leave early"),
    routine: counted(counts.routine, "attendance day"),
    days: counted(counts.days, "attendance day"),
    requests: counted(counts.requests, "leave request"),
    notes: counted(counts.notes, "extra work note"),
    claims: counted(counts.claims, "expense claim"),
    tasks: counted(counts.tasks, "task to approve", "tasks to approve"),
  };
}
