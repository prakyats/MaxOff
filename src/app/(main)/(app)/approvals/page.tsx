import { CheckCheckIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { withSessionUserId } from "@/core/auth/server";
import { getSessionBundle } from "@/core/auth/session-bundle";
import { ROLE_LABELS } from "@/core/lib/role-labels";
import { nameShortener } from "@/core/lib/short-name";
import { startEarly } from "@/core/lib/start-early";
import { whenWaiting } from "@/core/lib/when-waiting";
import { can } from "@/core/permissions";
import { requirePermission } from "@/core/permissions/server";
import { systemClock, todayIST } from "@/core/time";
import { EmptyState } from "@/core/ui/composites/empty-state";
import { PageHeader } from "@/core/ui/composites/page-header";
import { Button } from "@/core/ui/primitives/button";
import {
  getHoursToday,
  getTodayPeople,
  listEarlyLeaveRequests,
  listPendingDays,
  listPendingNotes,
  mayHaveRoutineDays,
  routineSelection,
  setHoursMembers,
  pendingSince,
  splitAsks,
  type PendingDay,
} from "@/modules/attendance";
import { EarlyLeaveGroup } from "@/modules/attendance/components/early-leave-group";
import { reachedAt, waitingFor, type Waiting } from "@/modules/dashboards";
import { PendingDaysGroup } from "@/modules/attendance/components/pending-days-group";
import { PendingNotesGroup } from "@/modules/attendance/components/pending-notes-group";
import { listPendingRequests } from "@/modules/leave";
import { PendingLeaveGroup } from "@/modules/leave/components/pending-leave-group";
import { listPendingClaims } from "@/modules/expenses";
import { PendingClaimsGroup } from "@/modules/expenses/components/pending-claims-group";
import { listTasksAtBothSteps, listUnreadCounts } from "@/modules/tasks";
import { countHandinFiles } from "@/modules/handin";
import { TaskApprovalGroup } from "@/modules/tasks/components/task-approval-group";
import { TasksFreshOnReturn } from "@/modules/tasks/components/tasks-fresh-on-return";
import { listDirectory } from "@/modules/team";
import { TaskTapSkeletonLazy } from "@/modules/tasks/components/task-tap-skeleton-lazy";

import { ApprovalColumns } from "./columns";
import { adminTaskItem, ownerTaskItem } from "./items";
import { OwnerTasks } from "./owner-tasks";

export const metadata: Metadata = { title: "Approvals" };

const DESCRIPTION = "Everything waiting for your decision, oldest first.";

/**
 * One Approvals screen, grouped, no tabs (PRODUCT "Approvals"). Each group shows only to whoever
 * decides it (PERMISSIONS "Screens (2.4)"): Attendance, Leave and Extra work (3b.2) for
 * `attendance.decide`, Expenses (3b.3) for `expenses.decide` (both the Owner's), then **Staff
 * tasks** (4.5) at the step the viewer decides: the Owner's final approvals, an Admin's checks
 * (kickoff 3b decision 29's order). No client items: since amendment D3 (owner 2026-10-09) an item
 * marked done is approved in the same step, so nothing of client work waits here.
 *
 * **The Owner's is calm** (owner 22 Dec 2026, version A of the approved sample): one line a row, a name
 * and its one fact, the rest in the panel a tap opens; a long group shows its oldest three; on a laptop
 * the people are on the left, their money and work beside them, so every kind that waits is in the
 * first view. **An Admin's** is one group, the tasks they check, with every detail in the row ("admins
 * are supposed to approve only the tasks").
 */
export default async function ApprovalsPage() {
  // The lists start with the session read (§19); RLS decides what each returns, and the ones an
  // Admin does not decide are dropped. Both task steps start too (the Owner's final approvals,
  // the viewer's own checks, keyed by the session's id), and the role picks one (4C review S6).
  // v2.0 X3 (≤ 6 reads in the first wave, ARCHITECTURE §19 "Six connections"): both task steps
  // in one read, started first with the directory (the task rows and their unread counts are
  // the screen's longest chain); each of the Owner's lists only once the shell's counts
  // (`session_bundle()`, the layout's own read, shared through `cache()`) say one is waiting,
  // exactly as the early leaves since v1.9: the same state, under the same RLS, so a count of
  // 0 is an empty list. They then start beside the unread counts, which wait for the task rows
  // anyway. Counts that could not be read ask the usual way, so a failed bundle hides nothing.
  // v2.0 X4 (the two-run rule failed this page's finished page against v1.9, #89 6787140634):
  // the pending days start with the first wave again, as in v1.9. The Owner has days to decide
  // on most working days, and gated on the counts they answered a whole trip later (582 vs 310
  // ms from SEA on `/diagnostics/approvals-timing`), the page's last read. The wave stays at five
  // (the early read, the counts, the task rows, the directory, the days); the other four lists,
  // rarer, keep waiting for the counts. An Admin's days read is an empty list under RLS.
  const steps = withSessionUserId(listTasksAtBothSteps);
  const directoryRead = listDirectory();
  const daysRead = listPendingDays();
  // v4.7.2: today's set hours, for the on-time days' "Approve all" (Today's rule, owner 19 Dec
  // 2026). Read only when two or more of today's days could be on time, so most loads read nothing
  // more; the same board read as Today's (one call for the hours and the day off).
  const routineRead = daysRead
    .then(async (pending) => {
      const today = todayIST();
      if (!mayHaveRoutineDays(pending, today)) return [];
      const [hours, people] = await Promise.all([getHoursToday(), getTodayPeople()]);
      return routineSelection(pending, today, setHoursMembers(hours, people.isDayOff)).routine;
    })
    // A refused board read (not the Owner) is no Approve all, never a broken page.
    .catch((): PendingDay[] => []);
  const counts = getSessionBundle();
  const lists = Promise.all([
    daysRead,
    whenWaiting(counts, (bundle) => bundle.pending.requests, listPendingRequests),
    whenWaiting(counts, (bundle) => bundle.pending.notes, listPendingNotes),
    whenWaiting(counts, (bundle) => bundle.pending.claims, listPendingClaims),
    directoryRead,
    // v1.9 W4: the asks to leave early nobody answered (`splitAsks`); RLS: the Owner's.
    whenWaiting(counts, (bundle) => bundle.pending.earlyLeaves, listEarlyLeaveRequests),
  ]);
  startEarly(lists, steps);
  const viewer = await requirePermission([
    "attendance.decide",
    "tasks.approve_final",
    "tasks.approve_admin",
  ]);
  const [
    [days, requests, notes, pendingClaims, directory, earlyLeave],
    [toDecide, unread, files],
    routine,
  ] = await Promise.all([
    lists,
    // The task rows' unread comments (Kickoff 4 decision 28), for these rows only (A-S4), and
    // beside them (v5.0) each hand-in's files in Drive, for "v2 · 14 files".
    steps
      .then((both) => (can(viewer.role, "tasks.approve_final") ? both.final : both.check))
      .then(async (items) => {
        const [unreadCounts, fileCounts] = await Promise.all([
          listUnreadCounts(items.map((item) => item.row.id)),
          countHandinFiles(items.flatMap((item) => (item.submission ? [item.submission.id] : []))),
        ]);
        return [items, unreadCounts, fileCounts] as const;
      }),
    // A refused board read (not the Owner) is no Approve all, never a broken page.
    routineRead,
  ]);
  const decidesAttendance = can(viewer.role, "attendance.decide");
  const decidesExpenses = can(viewer.role, "expenses.decide");
  const names = Object.fromEntries(directory.map((member) => [member.id, member.fullName]));
  const faces = Object.fromEntries(
    directory.map((member) => [
      member.id,
      { id: member.id, name: member.fullName, avatarFileId: member.avatarFileId },
    ]),
  );
  const today = todayIST();
  // First names, with the last initial only when two of the team share one (owner 20 Dec 2026).
  const shortName = nameShortener(
    directory.filter((member) => member.status === "active").map((member) => member.fullName),
  );
  const short = Object.fromEntries(
    directory.map((member) => [member.id, shortName(member.fullName)]),
  );
  const isOwner = viewer.role === "owner";
  const read = { names, faces, files };
  const tasks = toDecide.map((item) => ({
    ...(isOwner ? ownerTaskItem(item, read, today) : adminTaskItem(item, read)),
    unread: unread[item.row.id] ?? 0,
  }));
  const claims = decidesExpenses ? pendingClaims : [];
  // An ask to leave early is on top while its day lasts; over, it is on that day's line (owner, 31 Dec 2026).
  const attendance = splitAsks(days, earlyLeave);
  // One that has an ask on its line now is not among the on-time days.
  const lines = new Set(attendance.days.map((day) => day.id));
  const onTime = routine.filter((day) => lines.has(day.id));
  const own = {
    early: decidesAttendance ? attendance.waiting : [],
    days: decidesAttendance ? attendance.days : [],
    requests: decidesAttendance ? requests : [],
    notes: decidesAttendance ? notes : [],
  };
  // How long each has waited for its decision (B4 context, V3): the same words as Today's rows.
  const now = systemClock();
  const waited = (since: string | null): Waiting | null => (since ? waitingFor(since, now) : null);
  const waiting = {
    days: waitingMap(own.days, (day) => waited(pendingSince(day))),
    requests: waitingMap(own.requests, (request) => waited(request.createdAt)),
    notes: waitingMap(own.notes, (note) => waited(note.createdAt)),
    claims: waitingMap(claims, (claim) => waited(claim.createdAt)),
    tasks: waitingMap(
      toDecide.map((item) => ({ ...item, id: item.row.id })),
      (item) =>
        waited(reachedAt(item.submission?.at ?? item.row.submittedAt, item.adminApprovedAt)),
    ),
  };
  const people = own.early.length + own.days.length + own.requests.length + own.notes.length;
  const work = claims.length + tasks.length;

  return (
    <>
      <TaskTapSkeletonLazy manages={can(viewer.role, "tasks.create")} />
      <TasksFreshOnReturn renderId={crypto.randomUUID()} />
      <PageHeader
        title="Approvals"
        description={isOwner ? undefined : DESCRIPTION}
        help={DESCRIPTION}
      />
      {people + work === 0 ? (
        <EmptyState
          icon={CheckCheckIcon}
          title="Nothing waiting. You're clear."
          description={
            decidesAttendance
              ? "Attendance, leave, extra work, expense claims and tasks that need you appear here."
              : "The tasks you check appear here. Attendance, leave and expenses are the Owner's to decide."
          }
          // PP-admin-2: an Admin with nothing to check is pointed at the tasks with the reviewers
          // (the full list on its "With the reviewers" filter).
          action={
            decidesAttendance ? undefined : (
              // The Button (asChild) carries the variant and size the phone's 44 px rule keys on.
              <Button variant="secondary" asChild /* view-link: navigation (another page) */>
                <Link href="/tasks/all?state=review" data-slot="approvals-open-tasks">
                  Tasks to check
                </Link>
              </Button>
            )
          }
        />
      ) : isOwner ? (
        <ApprovalColumns
          people={
            people > 0 ? (
              <>
                {/* v1.9 W4: time-sensitive, so first (the working-hours sample §3). */}
                <EarlyLeaveGroup
                  requests={own.early}
                  today={today}
                  now={now.toISOString()}
                  names={short}
                />
                <PendingDaysGroup
                  days={own.days}
                  today={today}
                  waiting={waiting.days}
                  names={short}
                  routine={onTime.length >= 2 ? onTime : []}
                  // The alert's link: the asks still waiting have it, above, when there are any.
                  landing={own.early.length > 0 ? undefined : own.days.find((day) => day.asked)?.id}
                />
                <PendingLeaveGroup
                  requests={own.requests}
                  today={today}
                  waiting={waiting.requests}
                  names={short}
                />
                <PendingNotesGroup
                  notes={own.notes}
                  today={today}
                  waiting={waiting.notes}
                  names={short}
                />
              </>
            ) : null
          }
          work={
            work > 0 ? (
              <>
                <PendingClaimsGroup
                  claims={claims}
                  today={today}
                  waiting={waiting.claims}
                  names={short}
                />
                <OwnerTasks
                  tasks={tasks}
                  waiting={waiting.tasks}
                  heading={`${ROLE_LABELS.staff} tasks`}
                  layout="list"
                />
              </>
            ) : null
          }
        />
      ) : (
        <TaskApprovalGroup
          tasks={tasks}
          waiting={waiting.tasks}
          heading="Tasks to check"
          layout="group"
        />
      )}
    </>
  );
}

/** Each item's waiting words, by its id (the rows read them on the client). */
function waitingMap<T extends { id: string }>(
  items: readonly T[],
  words: (item: T) => Waiting | null,
): Record<string, Waiting> {
  const map: Record<string, Waiting> = {};
  for (const item of items) {
    const value = words(item);
    if (value) map[item.id] = value;
  }
  return map;
}
