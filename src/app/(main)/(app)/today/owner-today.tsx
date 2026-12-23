import { Suspense } from "react";

import { approvalsWaiting } from "@/core/auth/approvals-count";
import type { CurrentMember } from "@/core/auth/server";
import { getSessionBundle } from "@/core/auth/session-bundle";
import { nameShortener } from "@/core/lib/short-name";
import { can } from "@/core/permissions";
import { addISTDays, systemClock, todayIST, type ISODate } from "@/core/time";
import { ApprovalRowSkeletons } from "@/core/ui/composites/approval-group-skeleton";
import { EmptyRow } from "@/core/ui/composites/empty-state";
import { PageHeader } from "@/core/ui/composites/page-header";
import { APPROVALS_IN_FULL } from "@/core/ui/navigation/deep-link";
import {
  getHoursToday,
  getTodayPeople,
  getUnendedYesterday,
  lateToday,
  routineSelection,
  setHoursMembers,
  pendingDayRows,
  routineDaysLabel,
  summariseToday,
  TodayAttendanceRow,
} from "@/modules/attendance";
import { buildCalendar, parseCalendarQuery } from "@/modules/calendar";
import { countHandinFiles } from "@/modules/handin";
import { TodayRevenueLine } from "@/modules/revenue";
import {
  ApprovalPersonRow,
  AttentionRows,
  DashSection,
  dateLine,
  DayColumns,
  FactRow,
  PhoneDateLine,
  ThisWeek,
  heldEmailsLine,
  leaveAfterToday,
  leaveRisks,
  MoreRow,
  notNotedRisks,
  overdueRisks,
  OWNER_APPROVALS_SHOWN,
  OWNER_NEEDS_YOU_EMPTY,
  OWNER_WEEK_ROWS,
  ownerMyTasks,
  reachedAt,
  RowList,
  sortRisks,
  STRIP_DAYS,
  waitingFor,
  weekBlocks,
  withoutSaid,
  type Risk,
  type Waiting,
} from "@/modules/dashboards";
import {
  activeAssignees,
  isOverdue,
  listUnreadCounts,
  ownTaskFact,
  taskTypeColor,
  type TaskListRow,
} from "@/modules/tasks";

import { firstInGroupOrder, ownerTaskItem } from "../approvals/items";
import { readDirectory, readOpenTasks, readTaskTypes } from "../tasks/reads";

import { approvalWords, missingWords } from "./approval-words";
import {
  PreviewClaims,
  PreviewEarly,
  PreviewDays,
  PreviewLeave,
  PreviewNotes,
  PreviewRoutineDays,
  PreviewTasks,
} from "./approvals-preview";
import { leftOutOfWeek } from "./owner-week";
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
 * The Owner's Today, **calm** (owner 22 Dec 2026, version A of the approved sample; on top of v3.2's
 * "One truth", `docs/handoff/one-truth-spec.md` §A; PRODUCT §2.1). Every line is **a name and the one
 * fact that decides it**; the rest is one tap in. Nothing is said twice. In this order:
 *
 * 1. **Needs you**: what waits for the Owner, one outlined button a row (`CompactLine`); how long it
 *    has waited only from a day (amber) or three (red). Routine on-time attendance days
 *    (`isRoutineDay`) fold into one row, "‹n› days, all on time · Approve all…", whose confirm sheet
 *    lists each person and start time ("Approve ‹n› days", then 6 s Undo; the Owner still decides
 *    every day, invariant 7). The Owner's own tasks due today follow (owner amendment 1 Dec), in the same
 *    budget of five rows, the approvals first; then "+n more". The heading's count is
 *    `approvalsWaiting`, the same function as the Approvals tab badge.
 * 2. **Attention**, only when something is present: each Admin behind on deliverables (v3.1's
 *    `app.deliverables_by_admin`), overdue tasks (`isTaskOverdue`: never one handed in or held; the
 *    Owner's own overdue ones only here), tasks not noted, leave clashes, who can't be reached, emails held
 *    back (owner amendment 1 Dec).
 * 3. **Attendance and the month's revenue**, one line each. A started day waiting for the Owner is in,
 *    never Present (`attendanceIsIn`). The revenue line (v2.5 R5) is for whoever holds `finance.view`,
 *    its amounts masked; the figures are read only on Show (v2.5 review), so Today's render
 *    reads no money (`TodayRevenueLine`).
 * 4. **Team today** (when, and who booked them) and **This week** (when, and the name): the right column on a
 *    laptop; on a phone Team today comes after Attention and This week is last.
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
    // One day past the week, so leave that goes on after it says so (`weekBlocks`).
    readDirectory().then((members) => readLeaveDays(today, addISTDays(last, 1), teamIds(members))),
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
  // v2.5 (R5): the Owner's revenue line. It reads nothing here: its figures load on the tap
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
  const nameRecord = Object.fromEntries(directory.map((member) => [member.id, member.fullName]));
  // Every list on the page names people by their first name, with the last initial only when two of
  // the team share it (owner 20 Dec 2026); the panels and pages one tap in say the full name.
  const short = nameShortener(
    directory.filter((member) => member.status === "active").map((member) => member.fullName),
  );
  const shortNames = Object.fromEntries(
    directory.map((member) => [member.id, short(member.fullName)]),
  );
  const nameOf = (id: string) => shortNames[id] ?? "Someone";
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
  // "+n more": what the heading counts and the rows don't show, from the heading's own
  // count, so the two always agree (advisor review of #190, S6).
  const more = Math.max(0, count - shownItems);
  // Owner amendment 1 Dec: the Owner's own tasks due today are Needs-you rows; an overdue one is in
  // Attention only (never both). One budget of five rows for the whole block (M3): the approvals
  // first, then these in what is left; the rest behind "+n more of your own tasks".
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
  // The task rows' unread comments (Kickoff 4 decision 28) and, for their panel, each hand-in's files
  // (as on Approvals), for the rows shown only (A-S4): no task waiting, no read.
  const [unread, files] = await Promise.all([
    listUnreadCounts(shown.toDecide.map((item) => item.row.id)),
    countHandinFiles(
      shown.toDecide.flatMap((item) => (item.submission ? [item.submission.id] : [])),
    ),
  ]);
  const tasks = shown.toDecide.map((item) => ({
    ...ownerTaskItem(item, { names: nameRecord, faces, files }, today),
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
  const words = approvalWords({ ...shown, tasks }, waiting, nameOf, today);
  const missing = missingWords({
    early: shown.early.length,
    routine: routine.length,
    days: shown.days.length,
    requests: shown.requests.length,
    notes: shown.notes.length,
    claims: shown.claims.length,
    tasks: tasks.length,
  });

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

  // 4. This week, with nothing the page already says (`leftOutOfWeek`; who is away today is Team
  // today's).
  const week = weekBlocks({
    days: withoutSaid(
      calendarWeek({ today, last, viewerId: viewer.id, events, open, types, holidays }),
      leftOutOfWeek({ listed: mine.rows, open, events, now }),
    ),
    leave: leaveAfterToday(leaveDays, today),
    nameOf,
    today,
    rows: OWNER_WEEK_ROWS,
  });

  return (
    <>
      <PageHeader title="Today" description={dateLine(today)} />
      <PhoneDateLine line={dateLine(today)} />
      <DayColumns
        slot="owner-today"
        week={
          <>
            {/* v6.5 S1: Team today above This week on a laptop. */}
            <TeamTodayColumn viewerId={viewer.id} today={today} forOwner />
            <ThisWeek
              blocks={week.blocks}
              hidden={week.hidden}
              variant="agenda"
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
              // Approvals is in the menu with the same count, so the heading carries no link.
              <DashSection title="Needs you" slot="today-approvals" count={count}>
                <div className="flex min-w-0 flex-col gap-2" data-slot="today-approvals-preview">
                  <ul
                    aria-label="Waiting for you"
                    data-slot="today-approval-rows"
                    data-shown-items={shownItems}
                    className="border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border"
                  >
                    {/* Each group's rows come in their own chunk, in their own boundary whose
                        fallback traces them, line for line (X5, `approvals-preview.tsx`). */}
                    {shown.early.length > 0 ? (
                      <Suspense fallback={<ApprovalRowSkeletons rows={words.early} avatars />}>
                        <PreviewEarly
                          missing={missing.early}
                          requests={shown.early}
                          today={today}
                          waiting={waiting.early}
                          names={shortNames}
                        />
                      </Suspense>
                    ) : null}
                    {routine.length > 0 ? (
                      <Suspense
                        fallback={
                          <ApprovalRowSkeletons
                            rows={[
                              { title: routineDaysLabel(routine.length), button: "Approve all…" },
                            ]}
                            avatars
                          />
                        }
                      >
                        <PreviewRoutineDays missing={missing.routine} days={routine} />
                      </Suspense>
                    ) : null}
                    {folded.map((person) => (
                      <ApprovalPersonRow
                        key={person.memberId}
                        // Their days may stand behind "Show all": the group opens in full.
                        href="/approvals?all=attendance"
                        name={nameOf(person.memberId)}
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
                      <Suspense fallback={<ApprovalRowSkeletons rows={words.days} avatars />}>
                        <PreviewDays
                          missing={missing.days}
                          days={shown.days}
                          today={today}
                          waiting={waiting.days}
                          names={shortNames}
                          preview
                        />
                      </Suspense>
                    ) : null}
                    {shown.requests.length > 0 ? (
                      <Suspense fallback={<ApprovalRowSkeletons rows={words.requests} avatars />}>
                        <PreviewLeave
                          missing={missing.requests}
                          requests={shown.requests}
                          waiting={waiting.requests}
                          names={shortNames}
                          today={today}
                          preview
                        />
                      </Suspense>
                    ) : null}
                    {shown.notes.length > 0 ? (
                      <Suspense fallback={<ApprovalRowSkeletons rows={words.notes} avatars />}>
                        <PreviewNotes
                          missing={missing.notes}
                          notes={shown.notes}
                          today={today}
                          waiting={waiting.notes}
                          names={shortNames}
                          preview
                        />
                      </Suspense>
                    ) : null}
                    {shown.claims.length > 0 ? (
                      <Suspense fallback={<ApprovalRowSkeletons rows={words.claims} avatars />}>
                        <PreviewClaims
                          missing={missing.claims}
                          claims={shown.claims}
                          today={today}
                          waiting={waiting.claims}
                          names={shortNames}
                          preview
                        />
                      </Suspense>
                    ) : null}
                    {tasks.length > 0 ? (
                      <Suspense fallback={<ApprovalRowSkeletons rows={words.tasks} avatars />}>
                        <PreviewTasks
                          missing={missing.tasks}
                          tasks={tasks}
                          heading="Tasks"
                          waiting={waiting.tasks}
                          layout="rows"
                        />
                      </Suspense>
                    ) : null}
                    {/* The Owner's own tasks due today (owner amendment 1 Dec): open, not decide.
                        The Owner's photo says whose they are. */}
                    {mine.rows.map((row) => (
                      <FactRow
                        key={row.id}
                        slot="today-my-task-row"
                        href={`/tasks/${row.id}`}
                        waitForTab={TASKS_TAB}
                        person={faces[viewer.id]}
                        title={row.title}
                        fact={ownTaskFact(row, today)}
                      />
                    ))}
                    {/* "+n more" only when the list is cut, the card's last row. */}
                    {more > 0 ? (
                      <MoreRow href={APPROVALS_IN_FULL} slot="today-see-all-approvals" tab>
                        +{more} more
                      </MoreRow>
                    ) : null}
                    {mine.total > mine.rows.length ? (
                      <MoreRow
                        href={`/tasks/all?person=${viewer.id}`}
                        slot="today-see-all-my-tasks"
                        tab
                      >
                        +{mine.total - mine.rows.length} more of your own tasks
                      </MoreRow>
                    ) : null}
                  </ul>
                </div>
              </DashSection>
            )}

            {/* 2. Attention: only when something is red. */}
            {attention ? (
              <DashSection title="Attention" slot="today-attention">
                <AttentionRows
                  ownerId={viewer.id}
                  behind={behind}
                  risks={risks}
                  held={held}
                  nameOf={nameOf}
                  faceOf={(id) => faces[id]}
                  today={today}
                  now={now}
                  waitForTab={TASKS_TAB}
                />
              </DashSection>
            ) : null}

            {/* Team today on a phone: after what needs the Owner and what is late (beside them on a
                laptop). */}
            <TeamTodayColumn viewerId={viewer.id} today={today} forOwner narrow />

            {/* 3. One line each: who is in, and the month's revenue (the Owner's alone, masked until
                Show; v2.5 R5). */}
            <RowList label="Attendance and revenue" slot="today-glance">
              <TodayAttendanceRow summary={summary} late={lateToday(hoursToday)} />
              {revenue ? <TodayRevenueLine today={today} /> : null}
            </RowList>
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
}) {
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
    due: day.due.map((task) => ({ id: task.id, title: task.title, dueAt: task.dueAt })),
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
