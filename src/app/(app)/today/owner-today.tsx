import { FolderClockIcon } from "lucide-react";
import { Suspense } from "react";

import { approvalsWaiting } from "@/core/auth/approvals-count";
import type { CurrentMember } from "@/core/auth/server";
import { getSessionBundle } from "@/core/auth/session-bundle";
import { can } from "@/core/permissions";
import { addISTDays, systemClock, todayIST, type ISODate } from "@/core/time";
import { ApprovalRowSkeletons } from "@/core/ui/composites/approval-group-skeleton";
import { EmptyRow } from "@/core/ui/composites/empty-state";
import { PageHeader } from "@/core/ui/composites/page-header";
import {
  getHoursToday,
  getTodayPeople,
  getUnendedYesterday,
  hoursTodayCounts,
  isRoutineDay,
  pendingDayRows,
  summariseToday,
  TodayAttendanceCard,
} from "@/modules/attendance";
import { buildCalendar, parseCalendarQuery } from "@/modules/calendar";
import {
  ApprovalPersonRow,
  DashSection,
  dateLine,
  DayColumns,
  dayContext,
  PhoneDateLine,
  ThisWeek,
  LinkRow,
  notNotedRisks,
  overdueRisks,
  OWNER_APPROVALS_SHOWN,
  OWNER_NEEDS_YOU_EMPTY,
  reachedAt,
  RiskRows,
  RowList,
  sortRisks,
  STRIP_DAYS,
  waitingFor,
  weekBlocks,
  type Risk,
  type Waiting,
} from "@/modules/dashboards";
import {
  activeAssignees,
  isOverdue,
  listUnreadCounts,
  taskTypeColor,
  type TaskListRow,
} from "@/modules/tasks";

import { firstInGroupOrder, taskItem } from "../approvals/items";
import { readDirectory, readOpenTasks, readTaskTypes } from "../tasks/reads";

import {
  PreviewClaims,
  PreviewEarly,
  PreviewDays,
  PreviewLeave,
  PreviewNotes,
  PreviewRoutineDays,
  PreviewTasks,
} from "./approvals-preview";
import {
  readApprovals,
  readDeliverablesBehind,
  readEventTasks,
  readHolidays,
  readLeaveDays,
  readNotNoted,
  eventsHorizon,
} from "./reads";

/**
 * The Owner's Today, **v3.2 "Today"** (owner-approved spec `docs/handoff/one-truth-spec.md` §A; PRODUCT
 * §2.1 "One truth"; it replaces the 6.2 / 6b.7 / V5b layout). Four blocks, in this order, nothing twice:
 *
 * 1. **Needs you**: one line per row, the outlined button at the row's end (`CompactLine`); the waiting
 *    time only from a day (amber) or three (red). Routine on-time attendance days (`isRoutineDay`) fold
 *    into one row, "‹n› days, all on time · Approve all…", whose confirm sheet lists each person and
 *    start time ("Approve ‹n› days", then 6 s Undo; the Owner still decides every day, invariant 7).
 *    At most five rows, then "+n more · Approvals ›". The heading's count is `approvalsWaiting`, the
 *    same function as the Approvals tab badge.
 * 2. **Attention**, only when something is red: overdue tasks (`isTaskOverdue`: never one handed in or
 *    held), each Admin behind on deliverables ("Ravi's clients · 2 overdue ›", v3.1's
 *    `app.deliverables_by_admin`, opening By Admin), tasks not noted (amber). It replaces "Overdue and
 *    risks", the "Client work" line and "My tasks".
 * 3. **Attendance**: "In ‹n› (‹k› await your OK) · Not started ‹n› · On leave ‹n›" (`attendanceIsIn`: a
 *    started day waiting for the Owner is In, never Present), then the late / absent / not-ended lines.
 * 4. **This week**: a chip only for an exception (overdue, on leave, holiday); a plain deadline shows its
 *    time only. On a laptop the right column; Needs you, Attention and Attendance on the left.
 */
export async function OwnerToday({ viewer }: { viewer: CurrentMember }) {
  const today = todayIST();
  const last = addISTDays(today, STRIP_DAYS - 1);
  const [
    people,
    open,
    directory,
    approvals,
    notNoted,
    leaveDays,
    events,
    holidays,
    unended,
    types,
    behind,
    hoursToday,
    bundle,
  ] = await Promise.all([
    getTodayPeople(),
    readOpenTasks(),
    readDirectory(),
    readApprovals(),
    readNotNoted(),
    readDirectory().then((members) => readLeaveDays(today, last, teamIds(members))),
    readEventTasks(today, eventsHorizon(today)),
    readHolidays(today),
    // Yesterday's End day not recorded, from the cutoff on (decision 24, amended 2026-10-08).
    getUnendedYesterday(),
    // Which task types show on the calendar: This week counts as the calendar's month view does.
    readTaskTypes(),
    // v3.2 Attention: each Admin behind on deliverables (the Owner's: reports.all).
    can(viewer.role, "reports.all") ? readDeliverablesBehind() : Promise.resolve([]),
    // v1.9 W4: who started Late and who ended after their end time (two lines, hidden at zero).
    getHoursToday(),
    // The shell's counts (the layout's own read, memoized): the one "Needs you" count.
    getSessionBundle(),
  ]);
  const [days, requests, notes, claims, toDecide, earlyLeave] = approvals;
  // v1.9 W4 Q2: "Leaving early" first (it is decided within the hour), then "Left early, not
  // answered", both in Needs you's one list; Approvals has their Stay and Correct….
  const early = [
    ...earlyLeave.filter((request) => request.state === "waiting"),
    ...earlyLeave.filter((request) => request.state === "left_unanswered"),
  ];
  const now = systemClock();
  const summary = summariseToday(people.people, people.isDayOff, unended);
  const names = new Map(directory.map((member) => [member.id, member]));
  const nameOf = (id: string) => names.get(id)?.fullName ?? "Someone";
  const nameRecord = Object.fromEntries(directory.map((member) => [member.id, member.fullName]));
  // Each person's photo, from the directory already read (#89): no read of its own.
  const faces = Object.fromEntries(
    directory.map((member) => [
      member.id,
      { id: member.id, name: member.fullName, avatarFileId: member.avatarFileId },
    ]),
  );

  // v3.2: the routine days (two or more) fold into one row; the others keep their own rows, and a
  // person's several waiting days are one row (L8).
  const routineAll = days.filter(isRoutineDay);
  const routine = routineAll.length >= 2 ? routineAll : [];
  const routineIds = new Set(routine.map((day) => day.id));
  const dayRows = pendingDayRows(days.filter((day) => !routineIds.has(day.id)));
  // The one count: the tab badge's (`approvalsWaiting`, the shell's read).
  const count = approvalsWaiting(viewer.role, bundle);
  const total =
    early.length + days.length + requests.length + notes.length + claims.length + toDecide.length;
  const shownRows = firstInGroupOrder(
    { early, days: dayRows, requests, notes, claims, toDecide },
    ["early", "days", "requests", "notes", "claims", "toDecide"],
    OWNER_APPROVALS_SHOWN - (routine.length > 0 ? 1 : 0),
  );
  const shown = {
    ...shownRows,
    days: shownRows.days.flatMap((row) => (row.kind === "day" ? [row.day] : [])),
  };
  const folded = shownRows.days.flatMap((row) => (row.kind === "person" ? [row.person] : []));
  const shownItems =
    routine.length +
    shownRows.early.length +
    shown.days.length +
    folded.reduce((sum, person) => sum + person.days.length, 0) +
    shown.requests.length +
    shown.notes.length +
    shown.claims.length +
    shown.toDecide.length;
  const more = Math.max(0, total - shownItems);
  // The task rows' unread comments (Kickoff 4 decision 28), for the rows shown only (A-S4).
  const unread = await listUnreadCounts(shown.toDecide.map((item) => item.row.id));
  const tasks = shown.toDecide.map((item) => ({
    ...taskItem(item, nameRecord, true, faces),
    unread: unread[item.row.id] ?? 0,
  }));
  // How long each has waited for the Owner (shown only from a day: `CompactLine`).
  const waited = (since: string | null): Waiting | null => (since ? waitingFor(since, now) : null);
  const waiting = {
    days: waitingMap(shown.days, (day) => waited(day.submittedAt ?? day.updatedAt)),
    folded: Object.fromEntries(
      folded.map((person) => {
        const oldest = person.days[0]!;
        return [person.memberId, waited(oldest.submittedAt ?? oldest.updatedAt)];
      }),
    ),
    early: waitingMap(shown.early, (request) => waited(request.requestedAt)),
    requests: waitingMap(shown.requests, (request) => waited(request.createdAt)),
    notes: waitingMap(shown.notes, (note) => waited(note.createdAt)),
    claims: waitingMap(shown.claims, (claim) => waited(claim.createdAt)),
    tasks: waitingMap(
      shown.toDecide.map((item) => ({ ...item, id: item.row.id })),
      (item) =>
        waited(reachedAt(item.submission?.at ?? item.row.submittedAt, item.adminApprovedAt)),
    ),
  };

  // 2. Attention: only what is red (amber for not noted). Overdue by the one definition.
  const riskTasks = open.map(toRiskTask);
  const titles = new Map(open.map((row) => [row.id, row.title]));
  const risks: Risk[] = sortRisks([
    ...overdueRisks(riskTasks, now),
    ...notNotedRisks(notNoted, titles),
  ]);
  const attention = risks.length > 0 || behind.length > 0;

  const week = weekBlocks({
    days: calendarWeek({ today, last, viewerId: viewer.id, events, open, types, holidays, now }),
    leave: leaveDays,
    nameOf,
    today,
  });

  return (
    <>
      <PageHeader title="Today" description={dayContext(today, viewer.name)} />
      <PhoneDateLine line={dateLine(today)} />
      <DayColumns
        slot="owner-today"
        week={<ThisWeek blocks={week.blocks} hidden={week.hidden} chips="exceptions" />}
        main={
          <>
            {/* 1. Needs you. With nothing waiting, one quiet line and no heading. */}
            {total === 0 ? (
              <EmptyRow slot="today-approvals-empty">{OWNER_NEEDS_YOU_EMPTY}</EmptyRow>
            ) : (
              <DashSection title="Needs you" slot="today-approvals" count={count}>
                <div className="flex min-w-0 flex-col gap-2" data-slot="today-approvals-preview">
                  <ul
                    aria-label="Waiting for you"
                    data-slot="today-approval-rows"
                    className="border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border"
                  >
                    {/* Each group's rows come in their own chunk, in their own boundary whose
                        fallback traces them (X5, `approvals-preview.tsx`). */}
                    {shown.early.length > 0 ? (
                      <Suspense
                        fallback={<ApprovalRowSkeletons rows={shown.early.length} avatars />}
                      >
                        <PreviewEarly requests={shown.early} waiting={waiting.early} />
                      </Suspense>
                    ) : null}
                    {routine.length > 0 ? (
                      <Suspense fallback={<ApprovalRowSkeletons rows={1} avatars />}>
                        <PreviewRoutineDays days={routine} />
                      </Suspense>
                    ) : null}
                    {folded.map((person) => (
                      <ApprovalPersonRow
                        key={person.memberId}
                        href="/approvals"
                        kind="Attendance"
                        name={person.memberName}
                        person={{
                          id: person.memberId,
                          name: person.memberName,
                          avatarFileId: person.days[0]?.memberAvatarFileId ?? null,
                        }}
                        detail={person.label}
                        waiting={waiting.folded[person.memberId] ?? null}
                      />
                    ))}
                    {shown.days.length > 0 ? (
                      <Suspense
                        fallback={<ApprovalRowSkeletons rows={shown.days.length} avatars />}
                      >
                        <PreviewDays
                          days={shown.days}
                          today={today}
                          waiting={waiting.days}
                          preview
                        />
                      </Suspense>
                    ) : null}
                    {shown.requests.length > 0 ? (
                      <Suspense
                        fallback={<ApprovalRowSkeletons rows={shown.requests.length} avatars />}
                      >
                        <PreviewLeave
                          requests={shown.requests}
                          waiting={waiting.requests}
                          preview
                        />
                      </Suspense>
                    ) : null}
                    {shown.notes.length > 0 ? (
                      <Suspense
                        fallback={<ApprovalRowSkeletons rows={shown.notes.length} avatars />}
                      >
                        <PreviewNotes notes={shown.notes} waiting={waiting.notes} preview />
                      </Suspense>
                    ) : null}
                    {shown.claims.length > 0 ? (
                      <Suspense
                        fallback={<ApprovalRowSkeletons rows={shown.claims.length} avatars />}
                      >
                        <PreviewClaims claims={shown.claims} waiting={waiting.claims} preview />
                      </Suspense>
                    ) : null}
                    {tasks.length > 0 ? (
                      <Suspense fallback={<ApprovalRowSkeletons rows={tasks.length} />}>
                        <PreviewTasks
                          tasks={tasks}
                          heading="Tasks"
                          waiting={waiting.tasks}
                          preview
                        />
                      </Suspense>
                    ) : null}
                  </ul>
                  {/* "+n more · Approvals ›" only when the list is cut. */}
                  {more > 0 ? (
                    <RowList label="All approvals" slot="today-approvals-all">
                      <LinkRow
                        href="/approvals"
                        slot="today-see-all-approvals"
                        title={`+${more} more · Approvals`}
                        tab
                      />
                    </RowList>
                  ) : null}
                </div>
              </DashSection>
            )}

            {/* 2. Attention: only when something is red. */}
            {attention ? (
              <DashSection
                title="Attention"
                slot="today-attention"
                count={risks.length + behind.length}
              >
                <div className="flex min-w-0 flex-col gap-2">
                  {behind.length > 0 ? (
                    <RowList label="Behind on deliverables" slot="today-behind">
                      {behind.map((row) => (
                        <LinkRow
                          key={row.adminId ?? "yours"}
                          href="/reports/client-work?view=admin"
                          slot="today-behind-row"
                          icon={<FolderClockIcon className="text-danger size-4" aria-hidden />}
                          title={
                            <span data-tone="danger" className="text-danger">
                              {behindWords(row)}
                            </span>
                          }
                        />
                      ))}
                    </RowList>
                  ) : null}
                  {risks.length > 0 ? (
                    <RiskRows
                      risks={risks}
                      held={null}
                      empty={null}
                      label="Overdue and not noted"
                      slot="today-risk-rows"
                      nameOf={nameOf}
                      faceOf={(id) => faces[id]}
                      today={today}
                      now={now}
                    />
                  ) : null}
                </div>
              </DashSection>
            ) : null}

            {/* 3. Attendance. */}
            <TodayAttendanceCard summary={summary} hours={hoursTodayCounts(hoursToday)} />
          </>
        }
      />
    </>
  );
}

/** "Ravi's clients · 2 overdue", or "Your clients · 1 overdue" for the Owner's own ("Yours"). */
function behindWords(row: {
  adminId: string | null;
  name: string | null;
  overdue: number;
}): string {
  const who = row.adminId === null ? "Your clients" : `${row.name ?? "An Admin"}'s clients`;
  return `${who} · ${row.overdue} overdue`;
}

/** Each shown item's waiting words, by its id (the rows read them on the client). */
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

/**
 * The week's days as the calendar's month view has them (`buildCalendar`, the Owner's scope, no
 * filter): a holiday, the events (the task types shown on the calendar), and "N due" (every other
 * open task due that day), from the reads Today already makes. Leave is This week's own (approved,
 * by name), so none goes in here.
 */
function calendarWeek(input: {
  today: ISODate;
  last: ISODate;
  viewerId: string;
  events: Parameters<typeof buildCalendar>[0]["events"];
  open: readonly TaskListRow[];
  types: readonly { id: string; name: string; showsOnCalendar: boolean; color: string | null }[];
  holidays: readonly { date: ISODate; name: string }[];
  now: Date;
}) {
  const byId = new Map(input.open.map((task) => [task.id, task]));
  const days = buildCalendar({
    range: { from: input.today, to: input.last },
    scope: "owner",
    viewerId: input.viewerId,
    query: parseCalendarQuery({}, input.today),
    events: input.events,
    openTasks: input.open.map((task) => ({
      id: task.id,
      title: task.title,
      dueAt: task.dueAt,
      clientId: task.clientId,
      taskTypeId: task.taskTypeId,
      primaryOwnerId: task.primaryOwnerId,
      assigneeIds: activeAssignees(task.assignees).map((a) => a.memberId),
    })),
    types: input.types.map((type) => ({
      id: type.id,
      name: type.name,
      showsOnCalendar: type.showsOnCalendar,
      color: taskTypeColor(type.color),
    })),
    clients: [],
    people: [],
    holidays: input.holidays,
    weeklyOffDays: [],
    leave: [],
    availability: null,
  });
  return days.map((day) => ({
    date: day.date,
    holiday: day.holiday,
    // v3.2: a deadline is an exception when the task is overdue by the one definition (never
    // one handed in or held).
    due: day.due.map((task) => {
      const row = byId.get(task.id);
      return {
        id: task.id,
        title: task.title,
        dueAt: task.dueAt,
        overdue: row ? isOverdue(row, input.now) : false,
      };
    }),
    events: day.events.map((event) => ({
      id: event.id,
      title: event.title,
      startAt: event.startAt,
    })),
  }));
}

/** Everyone whose leave the Owner's Today reads: active employees, never the Owner. */
function teamIds(
  members: readonly { id: string; role: string; status: string; engagement: string }[],
): string[] {
  return members
    .filter((m) => m.status === "active" && m.engagement === "permanent" && m.role !== "owner")
    .map((m) => m.id);
}

function toRiskTask(row: TaskListRow) {
  return {
    id: row.id,
    title: row.title,
    state: row.state,
    dueAt: row.dueAt,
    primaryOwnerId: row.primaryOwnerId,
    createdBy: row.createdBy,
    approvingAdminId: row.approvingAdminId,
    assigneeIds: activeAssignees(row.assignees).map((a) => a.memberId),
    // v1.9 W7: a held task is never an overdue risk.
    heldAt: row.heldAt ?? null,
  };
}
