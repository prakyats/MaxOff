import { nameShortener } from "@/core/lib/short-name";
import { ChevronRightIcon, ClipboardCheckIcon, InboxIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { checkThenRead, startEarly } from "@/core/lib/start-early";
import { cn } from "@/core/lib/utils";
import { can } from "@/core/permissions";
import { getCurrentMember } from "@/core/auth/server";
import { requirePermission } from "@/core/permissions/server";
import { systemClock, todayIST } from "@/core/time";
import { DrillLink } from "@/core/ui/composites/drill-link";
import type { RowWhole } from "@/core/ui/composites/list-row";
import { EmptyRow, EmptyState } from "@/core/ui/composites/empty-state";
import type { AvatarPerson } from "@/core/ui/composites/person-avatar";
import { PageHeader } from "@/core/ui/composites/page-header";
import { DayColumns, ThisWeek } from "@/modules/dashboards";
import {
  countTasks,
  eventLead,
  forLabel,
  heldOpen,
  lateLabel,
  listTaskBriefs,
  listUnreadCounts,
  MY_GROUP_TITLES,
  MY_LIST_GROUPS,
  myTaskGroups,
  needsYou,
  needsYouSummary,
  type NeedsYouItem,
  onHoldLine,
  openByDeadline,
  ownPart,
  PRIORITY_LABELS,
  rowMeta,
  stateLabel,
  type TaskListRow,
  TaskRow,
  TaskRowList,
  type UpcomingEvent,
  upcomingBesides,
  upcomingFromRows,
  upcomingIds,
  upcomingLine,
  waitedLabel,
  withoutUpcoming,
  withPeople,
} from "@/modules/tasks";
import { NewTaskButton } from "@/modules/tasks/components/new-task-button";
import { SuggestTaskButton } from "@/modules/tasks/components/suggest-task-button";
import { TasksFreshOnReturn } from "@/modules/tasks/components/tasks-fresh-on-return";
import { TaskTapSkeletonLazy } from "@/modules/tasks/components/task-tap-skeleton-lazy";

import {
  ownWeek,
  readOwnWeek,
  readOwnWeekEscalation,
  readOwnWeekFreelancers,
  readOwnWeekRequests,
} from "../own-week";
import { loadTaskFormSetup } from "../task-form-setup";
import { readClientLabels, readDirectory, readOpenTasks } from "../reads";
import { OwnerTasks } from "./owner-tasks";
import { Section } from "./section";
import { toApproveLine } from "./words";

export const metadata: Metadata = { title: "Tasks" };

/** Where "On hold · n" leads: the full list on its On hold state (v1.9 W8, a drill-down). */
const ON_HOLD_HREF = "/tasks/all?state=on_hold";

/** The open tasks shown on the first screen before "See all tasks" (PRODUCT §2: depth one tap). */
const OPEN_ON_FIRST_SCREEN = 15;

/**
 * The Tasks tab (4.5; PRODUCT §4.6 "Tasks tab, first glance", Kickoff 4 decision 17; one design a
 * role since the owner's approval of 22 Dec 2026). **The Owner and Admins:** "Needs you" first (their
 * own "Task Noted" and change requests, overdue work on the tasks they run, anyone who has not noted
 * past the escalation time, the tasks waiting for their approval or check, the suggested tasks to
 * decide), then the open tasks, the full filtered list one tap deeper (`/tasks/all`). The Owner's
 * rows are a name and its one fact, the open tasks by day (`OwnerTasks`); an Admin's keep every
 * detail they work with, each task listed once, and on a phone the names in full. **Staff, "My
 * tasks":** Not noted · Changes requested · Due today · Upcoming · Overdue, a coordinator's
 * freelancers mixed in "for Asha" (ADR-0013), the tasks with the reviewers as one count; a row says
 * who is with them and what to hand in, nothing cut, and This week leaves out what the list says.
 * **Admins and the Crew** (never the Owner, the approved sample S2, 19 Dec 2026) also get "Upcoming
 * shoots and visits": an Admin's between Needs you and Open tasks, the Crew's first in My tasks. An
 * event task's row leads with its day, time and place instead of "Due …". Every row opens the task (a
 * drill-down); a tab root, so pull-to-refresh fetches it again (§14.2 i). In the `(list)` group so
 * its skeleton never wraps a task (the 2.9 rule).
 */
export default async function TasksPage() {
  // Every read starts with the session read (ARCHITECTURE §19); RLS decides what each returns,
  // and the ones only managers use are cheap for Staff (their own rows, a count). "My tasks'"
  // This week starts in the same wave (startEarly) and is awaited only for the list that shows
  // it, so the Owner's and Admins' page never waits on it.
  const today = todayIST();
  const weekRead = readOwnWeek(today);
  // What to hand in, on the Crew's rows only: read beside the unread counts, once the rows and the
  // role are known, so nobody's first wave holds a seventh read and a manager's page reads none.
  const briefsRead = Promise.all([readOpenTasks(), getCurrentMember()]).then(
    ([open, member]): Promise<Readonly<Record<string, string>>> | Record<string, string> =>
      member && !can(member.role, "tasks.create") ? listTaskBriefs(open.map((row) => row.id)) : {},
  );
  startEarly(weekRead, briefsRead);
  const [viewer, [rows, directory, labels, own, counts, requests, settings, unread]] =
    await checkThenRead(
      requirePermission("tasks.work"),
      Promise.all([
        readOpenTasks(),
        readDirectory(),
        readClientLabels(),
        // The freelancers they coordinate ride in the week read (v2.0 X3).
        readOwnWeekFreelancers(today),
        countTasks(),
        // The suggestions to decide, never the viewer's own (Kickoff 4 decision 23), and Needs
        // you's thresholds: both ride in the week read (v2.0 X3).
        readOwnWeekRequests(today),
        readOwnWeekEscalation(today),
        // Each row's unread comments (Kickoff 4 decision 28), for these rows only (A-S4).
        readOpenTasks().then((open) => listUnreadCounts(open.map((row) => row.id))),
      ]),
    );
  const names = new Map(directory.map((member) => [member.id, member]));
  // The primary owner's photo on a team row, from the directory already read (#89).
  const faceOf = (id: string) => {
    const member = names.get(id);
    return member
      ? { id: member.id, name: member.fullName, avatarFileId: member.avatarFileId }
      : undefined;
  };
  const clients = new Map(labels.map((label) => [label.id, label.name]));
  // The Upcoming rows name people by first name; the last initial only on a clash (owner 20 Dec 2026).
  const shortName = nameShortener(
    directory.filter((member) => member.status === "active").map((member) => member.fullName),
  );
  const upcomingNameOf = (id: string) =>
    id === viewer.id ? "you" : shortName(names.get(id)?.fullName ?? "Someone");
  const context = {
    viewerId: viewer.id,
    nameOf: (id: string) => (id === viewer.id ? "you" : (names.get(id)?.fullName ?? "Someone")),
    engagementOf: (id: string) => names.get(id)?.engagement,
    clientName: (id: string) => clients.get(id) ?? null,
  };
  const listViewer = { id: viewer.id, role: viewer.role, coordinates: own };
  const now = systemClock();
  // The Owner reads a task waiting for them as what it asks of them (owner 2026-10-09).
  const labelViewer = { finalApprover: can(viewer.role, "tasks.approve_final") };
  // v6.5 S2: an event task's rows lead with its day, time and place (every role); the event
  // columns ride in the list read, so no read more.
  const lead = (row: TaskListRow) => eventLead(row, today);
  // Upcoming shoots and visits (Admins and the Crew; the Owner gets none, S2): the open event
  // tasks the viewer sees (RLS) from today to six days ahead, from the same rows.
  const upcoming = viewer.role === "owner" ? [] : upcomingFromRows(rows, today);
  const onUpcoming = upcomingIds(upcoming);

  if (!can(viewer.role, "tasks.create")) {
    // "Suggest a task" (4.6): a client label the suggester sees, Active or Paused (decision 22).
    const choices = labels
      .filter((label) => label.state === "active" || label.state === "paused")
      .map((label) => ({ id: label.id, name: label.name }));
    // Listed once: Upcoming's shoots leave the other groups, but stay under "Not noted" (S2).
    const groups = withoutUpcoming(myTaskGroups(rows, listViewer, now, today), onUpcoming);
    const listed = [
      ...upcoming.map((item) => item.row),
      ...MY_LIST_GROUPS.flatMap((group) => groups[group].map((item) => item.row)),
    ];
    const week = ownWeek({
      read: await weekRead,
      viewerId: viewer.id,
      own,
      groups,
      nameOf: context.nameOf,
      today,
      clientName: context.clientName,
      // Said once (owner, 22 Dec 2026, as My Day): what the list says leaves This week.
      said: new Set(listed.map((row) => row.id)),
    });
    // What they need to turn up and deliver (owner, 22 Dec 2026): who is with them, what to hand in.
    // The list stands without the briefs if they could not be read.
    const briefs: Readonly<Record<string, string>> = await briefsRead.catch(() => ({}));
    // A freelancer reads "Asha (freelancer)" wherever a person is named (ADR-0013).
    const withName = (id: string) => {
      const member = names.get(id);
      if (!member) return null;
      const name = shortName(member.fullName);
      return member.engagement === "freelance" ? `${name} (freelancer)` : name;
    };
    const crew = {
      withWhom: (row: TaskListRow, besides: readonly string[]) =>
        ownPart(row, listViewer).self
          ? withPeople(row, new Set([viewer.id, ...besides]), withName)
          : null,
      brief: (row: TaskListRow) => briefs[row.id] ?? null,
    };
    return (
      <>
        <TaskTapSkeletonLazy manages={can(viewer.role, "tasks.create")} />
        <TasksFreshOnReturn renderId={crypto.randomUUID()} />
        <MyTasks
          groups={groups}
          held={heldOpen(rows, listViewer).length}
          week={week}
          viewer={listViewer}
          context={context}
          now={now}
          clients={choices}
          unread={unread}
          lead={lead}
          crew={crew}
          upcoming={
            <Upcoming
              upcoming={upcoming}
              // The people are on the line under it.
              line={(item) => rowMeta(item.row, { ...context, peopleSaid: true }, lead(item.row))}
              note={(item) => crewNote(crew.withWhom(item.row, []), crew.brief(item.row))}
              whole
              labelOf={(row) => stateLabel(row)}
              unread={unread}
            />
          }
          hasUpcoming={upcoming.length > 0}
        />
      </>
    );
  }

  // An Admin's tasks to check are rows here, with every detail, and nowhere else (22 Dec 2026).
  const needs = needsYou(rows, listViewer, now, settings, { toCheck: true });
  const shown = new Set(needs.map((item) => item.row.id));
  // Each task stands once (owner, 22 Dec 2026): what needs the Admin is under Needs you, the other
  // shoots under Upcoming, the rest under Open tasks.
  const ahead = upcomingBesides(upcoming, shown);
  const open = openByDeadline(rows, new Set([...shown, ...onUpcoming]));
  // Upcoming's open tasks (held ones are on their own line), for "See all N".
  const aheadOpen = ahead.filter((item) => !item.row.heldAt).length;
  // B2: the heading counts the rows shown; the approvals link only for tasks not already rows (B3).
  const summary = needsYouSummary({ needs, toDecide: counts.toDecide, links: [requests] });
  const nothingNeeded = summary.count === 0;
  // v1.9 W8: held tasks leave Needs you and Open tasks; one line opens them (the sample §1).
  const held = onHoldLine(heldOpen(rows).length);
  const newTask = <NewTaskButton setup={loadTaskFormSetup(viewer).catch(() => null)} />;

  if (viewer.role === "owner") {
    return (
      <>
        <TaskTapSkeletonLazy manages />
        <TasksFreshOnReturn renderId={crypto.randomUUID()} />
        <PageHeader title="Tasks" actions={newTask} />
        <OwnerTasks
          needs={needs}
          summary={summary}
          requests={requests}
          open={open}
          shown={OPEN_ON_FIRST_SCREEN}
          held={held}
          today={today}
          now={now}
          unread={unread}
          faceOf={faceOf}
        />
      </>
    );
  }

  return (
    <>
      <TaskTapSkeletonLazy manages={can(viewer.role, "tasks.create")} />
      <TasksFreshOnReturn renderId={crypto.randomUUID()} />
      <PageHeader
        title="Tasks"
        description="What needs you, then every open task by deadline."
        actions={newTask}
      />
      <div className="flex min-w-0 flex-col gap-6" data-slot="tasks-team">
        {/* FINAL 1, PP-tasks-1: an empty section takes no heading, only one quiet line. */}
        {nothingNeeded ? (
          <EmptyRow slot="tasks-needs-nothing">Nothing needs you right now.</EmptyRow>
        ) : (
          <Section title="Needs you" slot="tasks-needs-you" count={summary.count}>
            <div className="flex flex-col gap-2">
              {summary.approvalsLink > 0 || requests > 0 ? (
                <ul className="border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border">
                  {summary.approvalsLink > 0 ? (
                    <CountRow
                      href="/approvals"
                      slot="tasks-to-approve"
                      icon={<ClipboardCheckIcon aria-hidden className="size-4" />}
                      label={toApproveLine(summary.approvalsLink)}
                      tab
                    />
                  ) : null}
                  {requests > 0 ? (
                    <CountRow
                      href="/tasks/requests"
                      slot="tasks-requests-waiting"
                      icon={<InboxIcon aria-hidden className="size-4" />}
                      label={
                        requests === 1
                          ? "1 suggested task to decide"
                          : `${requests} suggested tasks to decide`
                      }
                    />
                  ) : null}
                </ul>
              ) : null}
              {needs.length > 0 ? (
                <TaskRowList label="Needs you" slot="tasks-needs-rows">
                  {needs.map((item) => (
                    <TaskRow
                      key={item.row.id}
                      id={item.row.id}
                      title={item.row.title}
                      meta={rowMeta(item.row, context, lead(item.row))}
                      status={item.row.state}
                      statusLabel={stateLabel(item.row, labelViewer)}
                      flag={reasonFlag(item, now)}
                      note={needsNote(item, viewer.id, context.nameOf)}
                      unread={unread[item.row.id] ?? 0}
                      person={faceOf(item.row.primaryOwnerId)}
                      whole="phone"
                    />
                  ))}
                </TaskRowList>
              ) : null}
            </div>
          </Section>
        )}

        <Upcoming
          upcoming={ahead}
          line={(item) => upcomingLine(item, today, upcomingNameOf)}
          labelOf={(row) => stateLabel(row, labelViewer)}
          unread={unread}
          faceOf={faceOf}
          whole="phone"
        />

        {/* PP-tasks-1: with every open task under Needs you, Open tasks is not drawn at all. */}
        {open.length === 0 && needs.length === 0 && ahead.length === 0 ? (
          <EmptyState
            title="No open tasks"
            description="Give out work with New task. Each one opens on its own page, where people note it and you approve it."
            size="compact"
          />
        ) : open.length === 0 ? null : (
          <Section title="Open tasks" slot="tasks-open" count={open.length}>
            <TaskRowList label="Open tasks by deadline">
              {open.slice(0, OPEN_ON_FIRST_SCREEN).map((row) => (
                <TaskRow
                  key={row.id}
                  id={row.id}
                  title={row.title}
                  meta={rowMeta(row, context, lead(row))}
                  status={row.state}
                  statusLabel={stateLabel(row, labelViewer)}
                  flag={rowFlag(row, now)}
                  unread={unread[row.id] ?? 0}
                  person={faceOf(row.primaryOwnerId)}
                  whole="phone"
                />
              ))}
            </TaskRowList>
          </Section>
        )}

        <nav aria-label="More tasks" className="flex flex-col gap-2" data-slot="tasks-more">
          {held ? (
            <MoreLink href={ON_HOLD_HREF} slot="tasks-on-hold">
              {held}
            </MoreLink>
          ) : null}
          <MoreLink href="/tasks/all" slot="tasks-see-all">
            {open.length > OPEN_ON_FIRST_SCREEN
              ? `See all ${open.length + needs.length + aheadOpen} open tasks, and finished ones`
              : "All tasks, with filters"}
          </MoreLink>
          <MoreLink href="/tasks/requests" slot="tasks-requests">
            Suggested tasks
          </MoreLink>
        </nav>
      </div>
    </>
  );
}

/** Staff "My tasks" (decision 17), a coordinator's freelancers mixed in "for Asha". */
function MyTasks({
  groups,
  held,
  week,
  viewer,
  context,
  now,
  clients,
  unread,
  lead,
  crew,
  upcoming,
  hasUpcoming,
}: {
  groups: ReturnType<typeof myTaskGroups>;
  /** The viewer's own held tasks (v1.9 W8): left out of the groups, one line opens them. */
  held: number;
  week: ReturnType<typeof ownWeek>;
  viewer: { id: string; role: "owner" | "admin" | "staff"; coordinates: string[] };
  context: Parameters<typeof rowMeta>[1];
  now: Date;
  clients: { id: string; name: string }[];
  unread: Readonly<Record<string, number>>;
  /** An event task's day, time and place, in place of "Due …" (S2). */
  lead: (row: TaskListRow) => string | undefined;
  /** Who is with them on their own task, by first name, and what to hand in (22 Dec 2026). */
  crew: {
    withWhom: (row: TaskListRow, besides: readonly string[]) => string | null;
    brief: (row: TaskListRow) => string | null;
  };
  /** Their shoots and visits ahead (S2), first in the main column. */
  upcoming: ReactNode;
  hasUpcoming: boolean;
}) {
  const empty = MY_LIST_GROUPS.every((group) => groups[group].length === 0);
  const reviewing = groups.with_reviewers.length;

  return (
    <>
      <PageHeader
        title="My tasks"
        description="The work given to you, and what's due next."
        actions={<SuggestTaskButton clients={clients} />}
      />
      {/* PP-crew-7 (FINAL 8): "This week" beside the list on a laptop, under it below an 896 px
          content width; the phone keeps its one list (laptopOnly). It says only what the list
          doesn't (a holiday, their leave); most weeks have neither, and beside the list it says so
          in one quiet line ("Nothing else this week."), never under it. */}
      <DayColumns
        slot="tasks-mine"
        laptopOnly
        week={<ThisWeek blocks={week.blocks} hidden={week.hidden} slot="tasks-week" />}
        besideOnly={week.blocks.length === 0}
        main={
          <>
            {upcoming}
            {empty ? (
              hasUpcoming ? null : (
                <EmptyState
                  title={reviewing > 0 ? "Nothing to do right now" : "Nothing on your list"}
                  description="Tasks given to you appear here. Note each one when you see it."
                  size="compact"
                />
              )
            ) : (
              MY_LIST_GROUPS.map((group) =>
                groups[group].length > 0 ? (
                  <Section
                    key={group}
                    title={MY_GROUP_TITLES[group]}
                    slot={`tasks-group-${group}`}
                    count={groups[group].length}
                  >
                    <TaskRowList label={MY_GROUP_TITLES[group]}>
                      {groups[group].map(({ row, part }) => {
                        const forWhom =
                          group === "not_noted"
                            ? forNote(part.notNoted, viewer.id, context.nameOf)
                            : forNote(
                                [...(part.self ? [viewer.id] : []), ...part.forIds],
                                viewer.id,
                                context.nameOf,
                              );
                        const withWhom = crew.withWhom(row, forWhom ? part.forIds : []);
                        return (
                          <TaskRow
                            key={row.id}
                            id={row.id}
                            title={row.title}
                            meta={rowMeta(
                              row,
                              { ...context, peopleSaid: withWhom !== null },
                              lead(row),
                            )}
                            // The heading over it already says "Changes requested".
                            {...(group === "changes_requested"
                              ? {}
                              : { status: row.state, statusLabel: stateLabel(row) })}
                            flag={rowFlag(row, now)}
                            note={crewNote(forWhom, withWhom, crew.brief(row))}
                            whole
                            unread={unread[row.id] ?? 0}
                          />
                        );
                      })}
                    </TaskRowList>
                  </Section>
                ) : null,
              )
            )}
            <nav aria-label="More tasks" className="flex flex-col gap-2" data-slot="tasks-more">
              {held > 0 ? (
                <MoreLink href={ON_HOLD_HREF} slot="tasks-on-hold">
                  {onHoldLine(held)}
                </MoreLink>
              ) : null}
              {reviewing > 0 ? (
                // view-link: navigation (the full list is another page, opened on this filter)
                <MoreLink href="/tasks/all?state=review" slot="tasks-with-reviewers">
                  {reviewing === 1
                    ? "1 task with the reviewers"
                    : `${reviewing} tasks with the reviewers`}
                </MoreLink>
              ) : null}
              <MoreLink href="/tasks/all" slot="tasks-see-all">
                All my tasks
              </MoreLink>
              <MoreLink href="/tasks/requests" slot="tasks-requests">
                Your suggestions
              </MoreLink>
            </nav>
          </>
        }
      />
    </>
  );
}

/**
 * "Upcoming shoots and visits" (the approved sample S2, 19 Dec 2026): one row per open event task
 * from today to six days ahead, soonest first, its one line the day, time, place and people, no
 * deadline; a row opens the task. Nothing at all when there is none.
 */
function Upcoming({
  upcoming,
  line,
  note,
  whole = false,
  labelOf,
  unread,
  faceOf,
}: {
  upcoming: readonly UpcomingEvent[];
  line: (item: UpcomingEvent) => string;
  /** The Crew's third line: who is with them, and what to hand in. */
  note?: (item: UpcomingEvent) => string | null;
  whole?: RowWhole;
  labelOf: (row: TaskListRow) => string;
  unread: Readonly<Record<string, number>>;
  faceOf?: (id: string) => AvatarPerson | undefined;
}) {
  if (upcoming.length === 0) return null;
  return (
    <Section title="Upcoming shoots and visits" slot="tasks-upcoming" count={upcoming.length}>
      <TaskRowList label="Upcoming shoots and visits" slot="tasks-upcoming-rows">
        {upcoming.map((item) => (
          <TaskRow
            key={item.row.id}
            id={item.row.id}
            title={item.row.title}
            meta={line(item)}
            note={note?.(item) ?? null}
            whole={whole}
            status={item.row.state}
            statusLabel={labelOf(item.row)}
            onHold={Boolean(item.row.heldAt)}
            unread={unread[item.row.id] ?? 0}
            person={faceOf?.(item.row.primaryOwnerId)}
          />
        ))}
      </TaskRowList>
    </Section>
  );
}

/**
 * The Crew's third line (owner, 22 Dec 2026): for whom, who is with them, what to hand in; the row
 * keeps it to two lines (`whole`), the whole brief is on the task's page.
 */
function crewNote(...parts: readonly (string | null)[]): string | null {
  return parts.filter(Boolean).join(" · ") || null;
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Whose work a row is, when it is not only the viewer's (ADR-0013): "For Asha", or "You, and for
 * Asha" when both are on it. `ids` are the people concerned (for "Not noted": whose note is
 * missing).
 */
function forNote(
  ids: readonly string[],
  viewerId: string,
  nameOf: (id: string) => string,
): string | null {
  const others = ids.filter((id) => id !== viewerId);
  if (others.length === 0) return null;
  const forWho = forLabel(others, nameOf);
  return ids.includes(viewerId) ? `You, and ${forWho}` : capitalise(forWho);
}

function rowFlag(
  row: TaskListRow,
  now: Date,
): { label: string; tone: "danger" | "attention" } | null {
  const late = lateLabel(row, now);
  if (late) return { label: late, tone: "danger" };
  if (row.priority === "urgent" || row.priority === "high") {
    return {
      label: PRIORITY_LABELS[row.priority],
      tone: row.priority === "urgent" ? "danger" : "attention",
    };
  }
  return null;
}

function reasonFlag(
  item: NeedsYouItem,
  now: Date,
): { label: string; tone: "danger" | "attention" } | null {
  switch (item.reason) {
    case "overdue":
      return { label: lateLabel(item.row, now) ?? "Overdue", tone: "danger" };
    case "changes_requested":
      return { label: "Changes requested", tone: "attention" };
    case "to_approve":
      // Item 9 (i), v4.7.2: the state chip already says it waits for you ("Admin approved ·
      // needs you", "Waiting for your check"); a second chip and a note only repeated it.
      return null;
    case "your_note":
      // PP-admin-13: their own note to give is the same chip as every row state.
      return { label: "Note it", tone: "attention" };
    case "not_noted":
      return { label: "Not noted", tone: "attention" };
  }
}

function needsNote(
  item: NeedsYouItem,
  viewerId: string,
  nameOf: (id: string) => string,
): string | null {
  switch (item.reason) {
    case "your_note":
      // The "Note it" chip says it is theirs; a line only when it is someone else's too.
      return forNote(item.part.notNoted, viewerId, nameOf);
    case "changes_requested":
      return "Back with you to fix";
    case "to_approve":
      return null;
    case "overdue":
      // W5: the row's Overdue chip says it; no second line repeating it.
      return null;
    case "not_noted": {
      const first = item.waitingOn[0];
      if (!first) return null;
      const who = nameOf(first.memberId);
      const more = item.waitingOn.length > 1 ? ` and ${item.waitingOn.length - 1} more` : "";
      return `${capitalise(who)}${more} hasn't noted it · ${waitedLabel(first.hours)}`;
    }
  }
}

/** A row that stands for a count and opens what it counts (PRODUCT §2: every count is tappable). */
function CountRow({
  href,
  slot,
  icon,
  label,
  tab = false,
}: {
  href: string;
  slot: string;
  icon: ReactNode;
  label: string;
  /** Another tab's screen (Approvals): a plain link, as the Owner's Today card does. */
  tab?: boolean;
}) {
  const className =
    "focus-visible:ring-ring flex min-h-12 items-center gap-3 px-4 py-2.5 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-inset";
  const content = (
    <>
      <span className="text-muted-foreground">{icon}</span>
      <span className="min-w-0 flex-1 break-words">{label}</span>
      <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
    </>
  );
  return (
    <li data-slot={slot}>
      {tab ? (
        <Link href={href} className={cn("pressable-row", className)}>
          {content}
        </Link>
      ) : (
        <DrillLink href={href} className={className}>
          {content}
        </DrillLink>
      )}
    </li>
  );
}

function MoreLink({ href, slot, children }: { href: string; slot: string; children: ReactNode }) {
  return (
    <DrillLink
      href={href}
      data-slot={slot}
      className="border-border bg-card focus-visible:ring-ring flex min-h-12 items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-sm font-medium outline-none focus-visible:ring-2"
    >
      <span className="min-w-0 break-words">{children}</span>
      <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
    </DrillLink>
  );
}
