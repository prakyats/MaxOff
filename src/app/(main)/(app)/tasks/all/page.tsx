import type { Metadata } from "next";

import { checkThenRead } from "@/core/lib/start-early";
import { can } from "@/core/permissions";
import { requirePermission } from "@/core/permissions/server";
import { systemClock, toISTDate, todayIST } from "@/core/time";
import { PageHeader } from "@/core/ui/composites/page-header";
import {
  activeAssignees,
  deadlineLabel,
  dueBesideEvent,
  eventDayTime,
  eventOf,
  isOverdue,
  lateLabel,
  listFinishedTaskRows,
  listUnreadCounts,
  stateLabel,
  type TaskListRow,
  upcomingWhen,
} from "@/modules/tasks";
import { type TaskListItem, TaskListTable } from "@/modules/tasks/components/task-list-table";
import { TasksFreshOnReturn } from "@/modules/tasks/components/tasks-fresh-on-return";
import { TaskTapSkeletonLazy } from "@/modules/tasks/components/task-tap-skeleton-lazy";

import { readClientLabels, readDirectory, readOpenTasks, readTaskTypes } from "../reads";

import { ALL_TASKS_BACK } from "./header";

export const metadata: Metadata = { title: "All tasks" };

/** The finished tasks the list carries, the latest first (open ones are all there). */
const FINISHED_LIMIT = 300;
const DESCRIPTION = `Every open task, and the latest ${FINISHED_LIMIT} finished ones.`;

/**
 * The full task list (4.5; Kickoff 4 decisions 17, 18), one tap deeper than the Tasks tab (a
 * drill-down: back returns to Tasks, §14.2 b, k). Every open task the viewer may see and the
 * latest finished ones, filtered by state (Open first), overdue, and for the Owner and Admins by
 * person, client, type and engagement. Staff see their own (RLS), a coordinator their freelancers'
 * too. Its "When" column holds a deadline, or an event task's day, time and place (v6.5 S2), with its
 * deadline under them when that is not the event's end.
 */
export default async function AllTasksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { person: asked } = await searchParams;
  const openRows = readOpenTasks();
  const finishedRows = listFinishedTaskRows(FINISHED_LIMIT);
  const [viewer, [open, finished, directory, labels, types, unread]] = await checkThenRead(
    requirePermission("tasks.work"),
    Promise.all([
      openRows,
      finishedRows,
      readDirectory(),
      readClientLabels(),
      readTaskTypes(),
      // The rows' unread comments, for these rows only (A-S4).
      Promise.all([openRows, finishedRows]).then((lists) =>
        listUnreadCounts(lists.flat().map((row) => row.id)),
      ),
    ]),
  );
  const team = can(viewer.role, "tasks.create");
  const people = new Map(directory.map((member) => [member.id, member]));
  const clients = new Map(labels.map((label) => [label.id, label.name]));
  const typeNames = new Map(types.map((type) => [type.id, type.name]));
  const now = systemClock();
  const today = todayIST();

  const item = (row: TaskListRow): TaskListItem => {
    const active = activeAssignees(row.assignees).map((a) => a.memberId);
    const owner = people.get(row.primaryOwnerId);
    const event = eventOf(row);
    const ownDue = dueBesideEvent(row, today);
    return {
      id: row.id,
      title: row.title,
      state: row.state,
      // The Owner reads a task waiting for them as what it asks of them (owner 2026-10-09).
      stateLabel: stateLabel(row, { finalApprover: can(viewer.role, "tasks.approve_final") }),
      dueAt: row.dueAt,
      // v6.5 S2: an event task's "When" is its day, time and place; its deadline when it is another time.
      dueLabel: eventDayTime(row, today, { place: true }) ?? deadlineLabel(row.dueAt),
      ownDeadline: event && ownDue ? { event: upcomingWhen(event, today), due: ownDue } : null,
      overdue: isOverdue(row, now),
      lateLabel: lateLabel(row, now),
      dueToday: toISTDate(row.dueAt) === today,
      held: Boolean(row.heldAt),
      owner:
        row.primaryOwnerId === viewer.id
          ? "You"
          : owner
            ? owner.engagement === "freelance"
              ? `${owner.fullName} (freelancer)`
              : owner.fullName
            : "Someone",
      clientId: row.clientId,
      clientName: row.clientId ? (clients.get(row.clientId) ?? null) : null,
      taskTypeId: row.taskTypeId,
      typeName: typeNames.get(row.taskTypeId) ?? "",
      activeIds: active,
      engagements: active.flatMap((id) => {
        const engagement = people.get(id)?.engagement;
        return engagement ? [engagement] : [];
      }),
      unread: unread[row.id] ?? 0,
    };
  };
  const tasks = [...open, ...finished].map(item);

  // Filter options: only what the list holds, by name. The person the address asks for is always one: with no
  // task of theirs the list says so under their name, never everybody's tasks (owner's pick, 23 Dec 2026).
  const onTasks = new Set(tasks.flatMap((task) => task.activeIds));
  if (typeof asked === "string") onTasks.add(asked);
  const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label);
  const options = {
    team,
    people: [...onTasks]
      .flatMap((id) => {
        const member = people.get(id);
        return member ? [{ value: id, label: member.fullName }] : [];
      })
      .sort(byLabel),
    clients: [...new Set(tasks.flatMap((task) => (task.clientId ? [task.clientId] : [])))]
      .map((id) => ({ value: id, label: clients.get(id) ?? "A client" }))
      .sort(byLabel),
    types: types
      .filter((type) => !type.archived || tasks.some((task) => task.taskTypeId === type.id))
      .map((type) => ({ value: type.id, label: type.name })),
  };

  return (
    <>
      <TaskTapSkeletonLazy manages={team} />
      <TasksFreshOnReturn renderId={crypto.randomUUID()} />
      <PageHeader
        back={ALL_TASKS_BACK}
        title={team ? "All tasks" : "All my tasks"}
        description={DESCRIPTION}
      />
      <TaskListTable tasks={tasks} options={options} />
    </>
  );
}
