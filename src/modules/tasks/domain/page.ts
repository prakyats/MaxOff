import { formatIST, formatTime, overdueWords, spanWords, toISTDate } from "@/core/time";

import { type ActingFor, type DueTask, isFinal, type TaskActions } from "./task";
import type { Task, TaskReview, TaskSubmission } from "./types";
import { eventWhen } from "./upcoming";
import { parseTaskView, TASK_VIEWS, type TaskView } from "./views";
import { eventWindow } from "./warnings";

export { parseTaskView, TASK_VIEWS, type TaskView };

/**
 * The task page as the owner reworked it (Kickoff 4 decisions 26–32): the first glance (a line
 * with the state, priority and a relative deadline; what is needed from the viewer; the one next
 * step), the views below it (Work, Chat, Details; the history is the header's History sheet) and the unread comments. Pure, so the
 * rules are unit-tested; the transition functions decide again on every tap.
 */

// The first glance (26) ---------------------------------------------------------------------------

/** The deadline in words, the viewer's distance to it, and whether it has passed (IST). */
export type RelativeDeadline = {
  /** "Due today 6:00 pm", "Due tomorrow 10:00 am", "Due Thu 6:00 pm", "Due Thu 8 Oct, 6:00 pm". */
  label: string;
  /** "in 3 h", "in 25 min", "in 4 days", "overdue 3 h", "overdue 1 day"; null on a completed or cancelled task. */
  relative: string | null;
  overdue: boolean;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Whole IST calendar days from `from` to `to` (both ISO dates). */
function dayDistance(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
}

/**
 * The deadline as the first glance says it (decision 26: "Due today 6:00 pm · in 3 h", red when
 * overdue). The day is named relative to today in IST (today, tomorrow, yesterday, the weekday
 * within the week ahead), else the date, with the year when it is not this one. A completed,
 * cancelled or held task keeps the date and drops the distance.
 */
export function relativeDeadline(task: DueTask, now: Date): RelativeDeadline {
  const today = toISTDate(now);
  const day = toISTDate(task.dueAt);
  const days = dayDistance(today, day);
  const time = formatTime(task.dueAt);
  const when =
    days === 0
      ? `today ${time}`
      : days === 1
        ? `tomorrow ${time}`
        : days === -1
          ? `yesterday ${time}`
          : days > 1 && days < 7
            ? `${formatIST(task.dueAt, "EEE")} ${time}`
            : day.slice(0, 4) === today.slice(0, 4)
              ? `${formatIST(task.dueAt, "EEE d MMM")}, ${time}`
              : `${formatIST(task.dueAt, "EEE d MMM yyyy")}, ${time}`;
  const label = `Due ${when}`;
  // A held task's clock is stopped (v1.9 W8): the date stays, never a distance or "overdue".
  if (isFinal(task.state) || task.heldAt) return { label, relative: null, overdue: false };
  // v3.1 one truth: a task handed in waits for a decision; its deadline shows, never "overdue".
  if (task.state === "submitted" || task.state === "admin_approved") {
    return { label, relative: null, overdue: false };
  }
  const left = Date.parse(task.dueAt) - now.getTime();
  if (left >= 0)
    return { label, relative: left < MINUTE ? "now" : `in ${spanWords(left)}`, overdue: false };
  // v5.5: pasted in time and still being copied: the date stays, as for a held one.
  if (task.copyingSince) return { label, relative: null, overdue: false };
  return { label, relative: overdueWords(-left), overdue: true };
}

/**
 * The viewer's next step: the one primary action (decision 26), in the order the work goes: Task
 * Noted (their own first, then each freelancer's they coordinate, one at a time), Start work, Mark
 * done, then the review step's decision. Null when nothing waits for the viewer.
 */
export type NextStep =
  | { kind: "note"; acting: ActingFor }
  | { kind: "start"; acting: ActingFor }
  | { kind: "done"; acting: ActingFor; again: boolean; completes: boolean }
  | { kind: "review"; step: "admin" | "owner" };

export function nextStep(
  actions: Pick<TaskActions, "note" | "start" | "done" | "review">,
): NextStep | null {
  const [note] = actions.note;
  if (note) return { kind: "note", acting: note };
  if (actions.start) return { kind: "start", acting: actions.start };
  if (actions.done) {
    return {
      kind: "done",
      acting: { onBehalfOf: actions.done.onBehalfOf },
      again: actions.done.again,
      completes: actions.done.completes,
    };
  }
  if (actions.review) return { kind: "review", step: actions.review };
  return null;
}

/**
 * What the ⋯ adds to the viewer's work beside the next step (decision 26: "everything else under
 * ⋯"): Mark done while Start work is the next step (Done may come straight from To do, WORKFLOWS
 * §3.1), and the Owner's "Decide it yourself" at a waiting Admin step.
 */
export type MoreStep = "done" | "takeOver";

export function moreSteps(
  actions: Pick<TaskActions, "done" | "takeOver">,
  next: NextStep | null,
): MoreStep[] {
  const more: MoreStep[] = [];
  if (actions.done && next?.kind !== "done") more.push("done");
  if (actions.takeOver) more.push("takeOver");
  return more;
}

/** What the page's first line says of time and place (the final task page, owner 22 Dec 2026). */
export type WhenAndWhere = {
  /** A shoot, visit or meeting: its day and time, "Today · 10 am – 1 pm". */
  event: string | null;
  place: string | null;
  /** The deadline; left out when it is the event's own end (`eventWindow`) and nothing is late. */
  deadline: { text: string; overdue: boolean } | null;
  /** A completed task's day, "22 Dec" ("22 Dec 2025" of another year), in place of a date to meet. */
  completedOn: string | null;
};

/** The first line in the viewer's day (IST), the deadline with its distance: "in 5 h", "overdue 2 h". */
export function whenAndWhere(
  task: Pick<
    Task,
    "state" | "dueAt" | "eventDate" | "eventStartAt" | "eventEndAt" | "location" | "completedAt"
  > & { heldAt?: string | null },
  now: Date,
): WhenAndWhere {
  const today = toISTDate(now);
  const event = task.eventDate
    ? eventWhen(
        {
          eventDate: task.eventDate,
          eventStartAt: task.eventStartAt,
          eventEndAt: task.eventEndAt,
        },
        today,
      )
    : null;
  const { label, relative, overdue } = relativeDeadline(task, now);
  const window = event === null ? null : eventWindow(task.eventStartAt, task.eventEndAt);
  const said =
    task.state === "completed" ||
    (window !== null && !overdue && Date.parse(window.endAt) === Date.parse(task.dueAt));
  const completed = task.state === "completed" ? task.completedAt : null;
  return {
    event,
    place: event === null ? null : (task.location?.trim() ?? null) || null,
    deadline: said ? null : { text: relative ? `${label} · ${relative}` : label, overdue },
    completedOn: completed
      ? formatIST(
          completed,
          toISTDate(completed).slice(0, 4) === today.slice(0, 4) ? "d MMM" : "d MMM yyyy",
        )
      : null,
  };
}

/** A long brief folds to this many lines for whoever wrote it or only checks it (`TaskBriefText`). */
const BRIEF_LINES = 4;

/**
 * Whether a brief is long enough to fold where a line holds about `perLine` characters. Two answers
 * are asked of it, a phone's and a laptop's, before the page is drawn, so nothing moves once it is
 * in. One line more than the fold is shown whole: "Show all" takes as much room.
 */
export function briefFolds(text: string, perLine: number): boolean {
  const lines = text
    .trim()
    .split("\n")
    .reduce((count, line) => count + Math.max(1, Math.ceil(line.length / perLine)), 0);
  return lines > BRIEF_LINES + 1;
}

// The views (27, 32) ------------------------------------------------------------------------------

/** The old links that asked for the history as a view: they open the History sheet on arrival. */
export const HISTORY_ARRIVAL = { tab: "activity" } as const;

/**
 * What a screen shows for the view chosen (decision 32), where the views' bar is: a phone has no Chat
 * view (Chat is a full-height sheet over the page) and one column on a laptop no Details view (Details
 * is under the work), so either falls back to Work there.
 */
export function shownView(view: TaskView, desktop: boolean): TaskView {
  if (view === "chat" && !desktop) return "work";
  if (view === "details" && desktop) return "work";
  return view;
}

/**
 * The page's query with the view in it (a view control's URL, replaced, never pushed; §14.2 d):
 * Work, the landing view, is left out, and every other parameter is kept.
 */
export function viewQuery(search: string, view: TaskView): string {
  const params = new URLSearchParams(search);
  if (view === "work") params.delete("tab");
  else params.set("tab", view);
  const query = params.toString();
  return query ? `?${query}` : "";
}

/**
 * B5 (UX review 2026-10-21): a task reopened after its hand-in is with its people again, so the
 * old "Marked done by …" is not its current state. The latest reopen after the latest hand-in
 * (the reason lives only in the activity, `task_reopen`), or null when the hand-in is current.
 */
export type HandInReopen = { at: string; reason: string | null };

export function reopenAfterHandIn(
  latest: { at: string } | null,
  activity: readonly {
    entity: string;
    action: string;
    at: string;
    meta: Record<string, unknown>;
  }[],
): HandInReopen | null {
  if (!latest) return null;
  const handedIn = Date.parse(latest.at);
  const reopen = activity
    .filter(
      (entry) =>
        entry.entity === "tasks" && entry.action === "reopened" && Date.parse(entry.at) > handedIn,
    )
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  if (!reopen) return null;
  const reason = typeof reopen.meta.reason === "string" ? reopen.meta.reason.trim() : "";
  return { at: reopen.at, reason: reason || null };
}

/** `Handed in before · reopened 16 Oct: "simple"`, the one line of a note written before a reopen. */
export function earlierHandInLabel(reopen: HandInReopen): string {
  const when = `Handed in before · reopened ${formatIST(reopen.at, "d MMM")}`;
  return reopen.reason ? `${when}: "${reopen.reason}"` : when;
}

// Chat (28) ---------------------------------------------------------------------------------------

/**
 * Comments the viewer has not read: written by someone else (never their own, one they wrote for
 * a freelancer included) after their last read (every one when they have none). The same rule as
 * `task_unread_counts()`, which the lists read.
 */
export function unreadCount(
  comments: readonly { authorId: string; createdAt: string }[],
  lastReadAt: string | null,
  viewerId: string,
): number {
  const after = lastReadAt === null ? Number.NEGATIVE_INFINITY : Date.parse(lastReadAt);
  return comments.filter(
    (comment) => comment.authorId !== viewerId && Date.parse(comment.createdAt) > after,
  ).length;
}

/** The newest comment's time: what opening Chat marks as read. Null when there is none. */
export function newestCommentAt(comments: readonly { createdAt: string }[]): string | null {
  let newest: string | null = null;
  for (const comment of comments) {
    if (newest === null || Date.parse(comment.createdAt) > Date.parse(newest)) {
      newest = comment.createdAt;
    }
  }
  return newest;
}

/** The composer's "Writing as" choice for the viewer themselves (a freelancer's id otherwise). */
export const WRITING_AS_SELF = "__self__";

/**
 * Who a message is written for now: the freelancer chosen while the viewer still writes for them, else
 * the viewer (someone else coordinates them since, or they are off the task).
 */
export function writingAs(chosen: string, options: readonly { id: string }[]): string {
  return options.some((option) => option.id === chosen) ? chosen : WRITING_AS_SELF;
}

/** The Chat tab's label (decision 28): "Chat", or "Chat · 2 new". */
export function chatLabel(unread: number): string {
  return unread > 0 ? `Chat · ${unread} new` : "Chat";
}

/** A list row's unread marker, spoken: "1 new comment", "3 new comments". */
export function unreadLabel(unread: number): string {
  return unread === 1 ? "1 new comment" : `${unread} new comments`;
}

/**
 * v5.0: each send-back by the version it sent back, the last hand-in made at or before the
 * request (a review answers the version waiting for it; owner's walk, 18 Dec 2026). A request
 * without a reason, or before any hand-in, is left out.
 */
export function sendBacksByVersion(
  submissions: readonly Pick<TaskSubmission, "version" | "at">[],
  reviews: readonly Pick<TaskReview, "decision" | "reason" | "reviewerId" | "at">[],
): Record<number, { reviewerId: string; reason: string }> {
  const byVersion: Record<number, { reviewerId: string; reason: string }> = {};
  const newestFirst = [...submissions].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  for (const review of reviews) {
    if (review.decision !== "rejected" || !review.reason) continue;
    const answered = newestFirst.find(
      (submission) => Date.parse(submission.at) <= Date.parse(review.at),
    );
    if (answered)
      byVersion[answered.version] = { reviewerId: review.reviewerId, reason: review.reason };
  }
  return byVersion;
}

/** Request changes sends the files ticked and still in the list: one removed in Drive meanwhile can't be unticked. */
export function tickedOf(
  choices: readonly { id: string }[],
  ticked: ReadonlySet<string>,
): string[] {
  return choices.filter((choice) => ticked.has(choice.id)).map((choice) => choice.id);
}
