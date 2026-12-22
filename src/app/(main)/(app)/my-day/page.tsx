import { ChevronRightIcon } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { requireMember } from "@/core/auth/server";
import { nameShortener } from "@/core/lib/short-name";
import { checkThenRead, startEarly } from "@/core/lib/start-early";
import { can } from "@/core/permissions";
import { requirePermission } from "@/core/permissions/server";
import { systemClock, todayIST } from "@/core/time";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { EmptyRow } from "@/core/ui/composites/empty-state";
import { PageHeader } from "@/core/ui/composites/page-header";
import { getOwnHours, getOwnToday, TodayAttendanceStrip } from "@/modules/attendance";
import {
  dateLine,
  DashSection,
  DayColumns,
  dayContext,
  MY_DAY_EMPTY,
  MY_DAY_GROUPS,
  PhoneDateLine,
  ThisWeek,
} from "@/modules/dashboards";
import { getClaimSetup } from "@/modules/expenses";
import { EndDayClaims } from "@/modules/expenses/components/end-day-claims";
import {
  eventLead,
  forLabel,
  heldOpen,
  listOpenTaskRowsWithBriefs,
  listUnreadCounts,
  MY_GROUP_TITLES,
  myTaskGroups,
  onHoldLine,
  rowMeta,
  stateLabel,
  TaskRow,
  TaskRowList,
  withPeople,
} from "@/modules/tasks";
import { SuggestTaskButton } from "@/modules/tasks/components/suggest-task-button";
import { TaskTapSkeletonLazy } from "@/modules/tasks/components/task-tap-skeleton-lazy";

import { ownWeek, readOwnWeek, readOwnWeekFreelancers } from "../tasks/own-week";
import { readClientLabels, readDirectory } from "../tasks/reads";

import { rowFlag } from "./words";

export const metadata: Metadata = { title: "My Day" };

/**
 * Crew's home (6.1; Kickoff 6 decisions 1–3, 22; PRODUCT §4.7 "Crew: My Day"). Today's attendance
 * is one line on top (the strip, 2.3 polish; Start day / End day since 3b.1), then **the exception
 * rows** in the Tasks tab's order (Not noted · Changes requested · Overdue · Due today, a
 * coordinator's freelancers' tasks mixed in "for Asha"; never counts), then **This week** (V5b
 * major change 1, FINAL 8, PP-crew-7: the holidays, their events with the place, each of their
 * own deadlines by name and their own leave, a laptop column from an 896 px content width,
 * `DayColumns`; it replaces the Upcoming line and the Events section), and **Suggest a task** as
 * a quiet link at the foot (PP-crew-2). No sign-out row (decision 3): End day is in the strip and "Sign
 * out of this device" on Me. Whoever marks attendance opens it (`attendance.self`); the Owner has
 * no day. Every part is a server component or loads after the page (the first-load budget, 6.0);
 * it updates live through the bell's Realtime connection (`LiveUpdates`, decision 8). An event
 * task's row leads with its day, time and place instead of "Due …" (v6.5, the approved sample S2).
 * **The Crew see everything they need to turn up and deliver** (the owner's direction, 22 Dec 2026):
 * a row's third line says who is with them and what to hand in ("With Meera · 10 product photos …", two
 * lines at most, the whole brief on the task's page), and This week leaves out what the list says.
 */
export default async function MyDayPage() {
  // The strip's day and hours start with the session read, not after it (§19). End day's claim
  // setup does not join the first wave (it stays within two of the Worker's six-at-a-time batches,
  // v1.9 speed gate): it starts once the permission check has its answer (v2.0 X6, #89). Its
  // promise goes to a client component, so the response stays open until it resolves; started in
  // the render, it held the last byte one more database trip after the page's content.
  startEarly(getOwnToday(), getOwnHours());
  const today = todayIST();
  // The open tasks with each one's brief in the same read: a row says what to hand in.
  const openRows = listOpenTaskRowsWithBriefs();
  // The Owner has no day: an old link or a typed /my-day goes to Today, the Owner's home, never
  // to No access (the Owner's re-check, 19 Dec 2026). The same cached member read, nothing new.
  const allowed = requireMember().then((member) => {
    if (member.role === "owner") redirect("/today");
    return requirePermission("attendance.self");
  });
  const claimSetup = allowed.then(() => getClaimSetup()).catch(() => null);
  const [viewer, [rows, directory, labels, own, unread, weekRead]] = await checkThenRead(
    allowed,
    Promise.all([
      openRows,
      readDirectory(),
      readClientLabels(),
      // The freelancers they coordinate ride in the week read (v2.0 X3).
      readOwnWeekFreelancers(today),
      // Each row's unread comments (Kickoff 4 decision 28), for these rows only (A-S4).
      openRows.then((open) => listUnreadCounts(open.map((row) => row.id))),
      readOwnWeek(today),
    ]),
  );
  const now = systemClock();
  const names = new Map(directory.map((member) => [member.id, member]));
  const clients = new Map(labels.map((label) => [label.id, label.name]));
  // First names, the last initial only when two of the team share one (the owner's direction, 22 Dec
  // 2026); a person's page and the task's say the full name.
  const short = nameShortener(
    directory.filter((member) => member.status === "active").map((member) => member.fullName),
  );
  const firstName = (id: string) => {
    const member = names.get(id);
    return member ? short(member.fullName) : null;
  };
  // On the "With …" line a freelancer reads "Asha (freelancer)", as on the line above it (ADR-0013).
  const withName = (id: string) => {
    const name = firstName(id);
    return name && names.get(id)?.engagement === "freelance" ? `${name} (freelancer)` : name;
  };
  const context = {
    viewerId: viewer.id,
    nameOf: (id: string) => (id === viewer.id ? "you" : (firstName(id) ?? "Someone")),
    engagementOf: (id: string) => names.get(id)?.engagement,
    clientName: (id: string) => clients.get(id) ?? null,
  };
  const listViewer = { id: viewer.id, role: viewer.role, coordinates: own };
  const groups = myTaskGroups(rows, listViewer, now, today);
  const nothing = MY_DAY_GROUPS.every((group) => groups[group].length === 0);
  // v2.0 X1 (the owner's walk, 2026-11-04): a held task leaves the lists above, so My Day says so
  // in one line ("On hold · 1") that opens them, as the Tasks tab does; it never just vanishes.
  const held = onHoldLine(heldOpen(rows, listViewer).length);

  // This week (FINAL 8, major change 1, PP-crew-7), the same read and blocks as My tasks', without
  // the tasks listed beside it (owner 22 Dec 2026: nothing twice).
  const week = ownWeek({
    read: weekRead,
    viewerId: viewer.id,
    own,
    groups,
    nameOf: context.nameOf,
    today,
    clientName: context.clientName,
    said: new Set(MY_DAY_GROUPS.flatMap((group) => groups[group].map((item) => item.row.id))),
  });
  // Each task's brief, by its id (the groups carry the list's rows without it).
  const briefs = new Map(rows.map((row) => [row.id, row.brief]));
  // "Suggest a task" (4.6): a client label the suggester sees, Active or Paused (decision 22).
  const choices = labels
    .filter((label) => label.state === "active" || label.state === "paused")
    .map((label) => ({ id: label.id, name: label.name }));

  return (
    <>
      <TaskTapSkeletonLazy manages={can(viewer.role, "tasks.create")} />
      <PageHeader title="My Day" description={dayContext(today, viewer.name)} />
      <PhoneDateLine line={dateLine(today)} />
      <TodayAttendanceStrip
        endDayFollowUp={
          // End day's "Any expenses to claim today?" (3b.3): the claim form's setup is a
          // promise, read only if the person answers Yes.
          <EndDayClaims today={today} setup={claimSetup} />
        }
      />
      <DayColumns
        slot="my-day"
        week={<ThisWeek blocks={week.blocks} hidden={week.hidden} slot="my-day-events" />}
        main={
          <>
            {nothing ? (
              <EmptyRow slot="my-day-empty">{MY_DAY_EMPTY}</EmptyRow>
            ) : (
              MY_DAY_GROUPS.map((group) =>
                groups[group].length > 0 ? (
                  <DashSection
                    key={group}
                    title={MY_GROUP_TITLES[group]}
                    slot={`my-day-group-${group}`}
                    count={groups[group].length}
                  >
                    <TaskRowList label={MY_GROUP_TITLES[group]}>
                      {groups[group].map(({ row, part }) => {
                        const forWhom = forNote(
                          group === "not_noted"
                            ? part.notNoted
                            : [...(part.self ? [viewer.id] : []), ...part.forIds],
                          viewer.id,
                          context.nameOf,
                        );
                        // Who is with them on it: their own task only, never a freelancer's.
                        const withWhom = part.self
                          ? withPeople(
                              row,
                              new Set([viewer.id, ...(forWhom ? part.forIds : [])]),
                              withName,
                            )
                          : null;
                        const note = [forWhom, withWhom, briefs.get(row.id)].filter(Boolean);
                        return (
                          <TaskRow
                            key={row.id}
                            id={row.id}
                            title={row.title}
                            meta={rowMeta(
                              row,
                              { ...context, peopleSaid: withWhom !== null },
                              eventLead(row, today),
                            )}
                            wrapMeta
                            status={row.state}
                            statusLabel={stateLabel(row)}
                            flag={rowFlag(row, now)}
                            note={
                              note.length > 0 ? (
                                <span className="line-clamp-2">{note.join(" · ")}</span>
                              ) : null
                            }
                            unread={unread[row.id] ?? 0}
                          />
                        );
                      })}
                    </TaskRowList>
                  </DashSection>
                ) : null,
              )
            )}

            {held ? (
              <DrillLink
                href="/tasks/all?state=on_hold"
                data-slot="my-day-on-hold"
                className="border-border bg-card focus-visible:ring-ring flex min-h-12 items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-sm font-medium outline-none focus-visible:ring-2"
              >
                <span className="min-w-0 break-words">{held}</span>
                <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
              </DrillLink>
            ) : null}

            {/* PP-crew-2: "Suggest a task" is a quiet link at the foot, not a button. */}
            {can(viewer.role, "task_requests.create") ? (
              <div data-slot="my-day-suggest" className="flex">
                <SuggestTaskButton clients={choices} variant="quiet" />
              </div>
            ) : null}
          </>
        }
      />
    </>
  );
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Whose work a row is, when it is not only the viewer's (ADR-0013): "For Asha", "You, and for Asha". */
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
