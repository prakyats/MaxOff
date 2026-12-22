import { Suspense } from "react";

import { approvalsWaiting } from "@/core/auth/approvals-count";
import type { CurrentMember } from "@/core/auth/server";
import { getSessionBundle } from "@/core/auth/session-bundle";
import { can } from "@/core/permissions";
import {
  addISTDays,
  formatIST,
  formatTime,
  systemClock,
  todayIST,
  toISTDate,
  type ISODate,
} from "@/core/time";
import { ApprovalRowSkeletons } from "@/core/ui/composites/approval-group-skeleton";
import { EmptyRow } from "@/core/ui/composites/empty-state";
import { PageHeader } from "@/core/ui/composites/page-header";
import {
  getHoursToday,
  getTodayPeople,
  getUnendedYesterday,
  hoursTodayCounts,
  routineSelection,
  setHoursMembers,
  pendingDayRows,
  summariseToday,
  TodayAttendanceCard,
} from "@/modules/attendance";
import { buildCalendar, parseCalendarQuery } from "@/modules/calendar";
import { TodayRevenueLine } from "@/modules/revenue";
import {
  ApprovalPersonRow,
  BehindRows,
  DashSection,
  dateLine,
  DayColumns,
  dayContext,
  PhoneDateLine,
  ThisWeek,
  heldEmailsLine,
  leaveRisks,
  LinkRow,
  notNotedRisks,
  overdueRisks,
  OWNER_APPROVALS_SHOWN,
  OWNER_NEEDS_YOU_EMPTY,
  ownerMyTasks,
  reachedAt,
  RiskRows,
  RowList,
  SectionHeaderLink,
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
  readHeldEmails,
  readHolidays,
  readLeaveDays,
  readNotNoted,
  readTeamAvailability,
  readUnreachable,
  eventsHorizon,
} from "./reads";
import { TeamTodayColumn } from "./team-today";

/**
 * The bar's Tasks tab: Today's task rows prefetch only once its own loading prefetch has left, so
 * that prefetch keeps the form a cold reopen asks for (`core/ui/navigation/tab-prefetch-gate.ts`).
 */
const TASKS_TAB = "/tasks";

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
 *    The Owner's own tasks due today follow ("Open"; owner amendment 1 Dec), in the same budget of
 *    five rows (approvals first), the rest behind "+n more · My tasks".
 * 2. **Attention**, only when something is present: overdue tasks (`isTaskOverdue`: never one handed in
 *    or held; the Owner's own overdue ones only here), each Admin behind on deliverables ("Ravi's
 *    clients · 2 overdue ›", v3.1's `app.deliverables_by_admin`, opening By Admin), tasks not noted
 *    (amber), and (owner amendment 1 Dec) leave clashes, who can't be reached, emails held back. It
 *    replaces "Overdue and risks" and the "Client work" line; "Today's tasks" is gone.
 * 3. **Attendance**: "In ‹n› (‹k› await your OK) · Not started ‹n› · On leave ‹n›" (`attendanceIsIn`: a
 *    started day waiting for the Owner is In, never Present), then the late / absent / not-ended lines.
 * 4. **This week**: a chip only for an exception (overdue, on leave, holiday); a plain deadline shows its
 *    time only. On a laptop the right column; Needs you, Attention and Attendance on the left.
 *
 * **v2.5 (R5):** the main column's last line is the month's revenue for whoever holds
 * `finance.view` (the Owner), its amounts masked; the figures are read only when he taps it (v2.5
 * review, owner answer), so Today's render reads no money (`TodayRevenueLine`).
 */
export async function OwnerToday({ viewer }: { viewer: CurrentMember }) {
  const today = todayIST();
  // Team today's read starts now, beside the page's own (it renders in its own Suspense boundary
  // after them): React's cache hands TeamToday this same promise, so it adds no round trip.
  readTeamAvailability(today).catch(() => undefined);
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
    unreachable,
    held,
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
    // Attention (owner amendment 1 Dec): who can't be reached on open work (5.4's 48 hours), and
    // the emails held back today by the daily limit, only when present.
    can(viewer.role, "notifications.reachability") ? readUnreachable() : Promise.resolve([]),
    can(viewer.role, "settings.manage") ? readHeldEmails() : Promise.resolve(null),
    // v1.9 W4: who started Late and who ended after their end time (two lines, hidden at zero).
    getHoursToday(),
    // The shell's counts (the layout's own read, memoized): the one "Needs you" count.
    getSessionBundle(),
  ]);
  // v2.5 (R5): the Owner's revenue line. It reads nothing here: its figures load on his tap
  // (v2.5 review), so no amount is in Today's HTML or payload, and Today's reads are unchanged.
  const revenue = can(viewer.role, "finance.view");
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
  // Only days of people with set hours today can be on time (M5, `setHoursMembers`); the one
  // selection Approvals → Attendance shares (`routineSelection`, owner 19 Dec 2026).
  const { routine, rest } = routineSelection(
    days,
    today,
    setHoursMembers(hoursToday, people.isDayOff),
  );
  const dayRows = pendingDayRows(rest);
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
  // "+n more · Approvals": what the heading counts and the rows don't show, from the heading's own
  // count, so the two always agree (advisor review of #190, S6).
  const more = Math.max(0, count - shownItems);
  // Owner amendment 1 Dec: the Owner's own tasks due today are Needs-you rows; an overdue one is in
  // Attention only (never both). One budget of five rows for the whole block (M3): the approvals
  // first, then these in what is left; the rest behind "+n more · My tasks".
  const approvalRowsShown =
    (routine.length > 0 ? 1 : 0) +
    shownRows.early.length +
    shownRows.days.length +
    shown.requests.length +
    shown.notes.length +
    shown.claims.length +
    shown.toDecide.length;
  const ownDue = ownerMyTasks(
    open.filter((row) => !isOverdue(row, now)),
    viewer.id,
    now,
    today,
  );
  const mine = {
    rows: ownDue.rows.slice(0, Math.max(0, OWNER_APPROVALS_SHOWN - approvalRowsShown)),
    total: ownDue.total,
  };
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
    // Owner amendment 1 Dec: a task due today or tomorrow whose assignee is on leave that day,
    // and who can't be reached on open work, only when present.
    ...leaveRisks(riskTasks, leaveDays, {
      from: today,
      to: addISTDays(today, 1),
      eventDays: false,
    }),
    ...unreachable.map((person): Risk => ({
      kind: "unreachable",
      memberId: person.memberId,
      name: person.name,
      openTasks: person.openTasks,
    })),
  ]);
  const heldLine = held !== null && heldEmailsLine(held) !== null;
  const attention = risks.length > 0 || behind.length > 0 || heldLine;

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
        week={
          <>
            {/* v6.5 S1: Team today above This week on a laptop (This week unchanged). */}
            <TeamTodayColumn viewerId={viewer.id} today={today} />
            <ThisWeek
              blocks={week.blocks}
              hidden={week.hidden}
              chips="exceptions"
              waitForTab={TASKS_TAB}
            />
          </>
        }
        main={
          <>
            {/* 1. Needs you. With nothing waiting, one quiet line and no heading. */}
            {total === 0 && mine.total === 0 ? (
              <EmptyRow slot="today-approvals-empty">{OWNER_NEEDS_YOU_EMPTY}</EmptyRow>
            ) : (
              <DashSection
                title="Needs you"
                slot="today-approvals"
                count={count}
                action={
                  <SectionHeaderLink
                    href="/approvals"
                    slot="today-open-approvals"
                    label="Approvals"
                  />
                }
              >
                <div className="flex min-w-0 flex-col gap-2" data-slot="today-approvals-preview">
                  <ul
                    aria-label="Waiting for you"
                    data-slot="today-approval-rows"
                    data-shown-items={shownItems}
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
                    {/* The Owner's own tasks due today (owner amendment 1 Dec): open, not decide. */}
                    {mine.rows.map((row) => (
                      <ApprovalPersonRow
                        key={row.id}
                        slot="today-my-task-row"
                        href={`/tasks/${row.id}`}
                        kind="My task"
                        name={row.title}
                        // Due before today only while the Drive link pasted in time is still being copied (v5.5).
                        detail={`Due ${toISTDate(row.dueAt) === today ? "today" : formatIST(row.dueAt, "d MMM")}, ${formatTime(row.dueAt)}`}
                        waiting={null}
                        action="Open"
                        waitForTab={TASKS_TAB}
                      />
                    ))}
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
                  {mine.total > mine.rows.length ? (
                    <RowList label="All my tasks" slot="today-my-tasks-all">
                      <LinkRow
                        href={`/tasks/all?person=${viewer.id}`}
                        slot="today-see-all-my-tasks"
                        title={`+${mine.total - mine.rows.length} more · My tasks`}
                        tab
                      />
                    </RowList>
                  ) : null}
                </div>
              </DashSection>
            )}

            {/* v6.5 S1: Team today right after Needs you on a phone (beside it on a laptop). */}
            <TeamTodayColumn viewerId={viewer.id} today={today} narrow />

            {/* 2. Attention: only when something is red. */}
            {attention ? (
              <DashSection
                title="Attention"
                slot="today-attention"
                count={risks.length + behind.length + (heldLine ? 1 : 0)}
              >
                <div className="flex min-w-0 flex-col gap-2">
                  {behind.length > 0 ? <BehindRows rows={behind} /> : null}
                  {risks.length > 0 || heldLine ? (
                    <RiskRows
                      risks={risks}
                      held={held}
                      empty={null}
                      label="Attention"
                      slot="today-risk-rows"
                      nameOf={nameOf}
                      faceOf={(id) => faces[id]}
                      today={today}
                      now={now}
                      waitForTab={TASKS_TAB}
                    />
                  ) : null}
                </div>
              </DashSection>
            ) : null}

            {/* 3. Attendance. */}
            <TodayAttendanceCard summary={summary} hours={hoursTodayCounts(hoursToday)} />

            {/* v2.5 (R5, Q12(a)): the month's revenue, the Owner's alone, the main column's last
                line (on a phone, above This week, which follows the main column there). */}
            {revenue ? <TodayRevenueLine today={today} /> : null}
          </>
        }
      />
    </>
  );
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
    copyingSince: row.copyingSince ?? null,
  };
}
