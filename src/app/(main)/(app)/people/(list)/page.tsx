import type { Metadata } from "next";

import { listItems } from "@/core/lists/server";
import { startEarly } from "@/core/lib/start-early";
import { can } from "@/core/permissions";
import { requirePermission } from "@/core/permissions/server";
import { systemClock, todayIST } from "@/core/time";
import { PageHeader } from "@/core/ui/composites/page-header";
import { ViewLink } from "@/core/ui/composites/view-link";
import {
  coordinatorOptions,
  listCurrentCoordinators,
  listDirectory,
  listMembers,
  sortMembers,
} from "@/modules/team";
import { AddPersonDialog } from "@/modules/team/components/add-person-dialog";
import { type PeopleDay, TeamTable } from "@/modules/team/components/team-table";
import { listAvailability, listPeopleGlance } from "@/modules/calendar";
import { taskTypeColor } from "@/modules/tasks";

import { readTaskTypes } from "../../tasks/reads";

import { peopleDays } from "./people-days";

export const metadata: Metadata = { title: "People" };

/**
 * The Team screen (task 1.3, PRODUCT §4.16 "Team"). `team.view` opens it (Owner and Admins);
 * `team.manage` (the Owner) gets the email column and every action, and "Add person": an
 * employee (invite) or a freelancer with a coordinator (4C, ADR-0013). Every person opens their
 * page (`/people/[id]`, kickoff 3): the Profile, and for the Owner their leave and attendance.
 */
export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Both shapes of the list and the titles start with the session read (ARCHITECTURE §19); the
  // role picks one, and RLS decides what each returns.
  const full = listMembers();
  const directory = listDirectory();
  const titles = listItems("job_title");
  const coordinatorIds = listCurrentCoordinators();
  startEarly(full, directory, titles, coordinatorIds);
  const [viewer, params] = await Promise.all([requirePermission("team.view"), searchParams]);
  const canManage = can(viewer.role, "team.manage");
  // v6.5 S3 (plan unit 13, approved 20 Dec 2026): an Admin's Today in words and Next booked, from
  // member_availability() for today (as the Team today card), member_people_glance() (the next
  // booking however far ahead, and the day someone on leave is back) and the task types (a
  // booking's colour), read with the list in one wave (availability.view: never a title, client
  // or location). The Owner's People page is unchanged and reads none of them.
  const wantsToday = !canManage && can(viewer.role, "availability.view");
  const day = todayIST();
  const [allMembers, jobTitleOptions, currentCoordinators, availability, glance, types] =
    await Promise.all([
      canManage ? full : directory,
      titles,
      coordinatorIds,
      wantsToday ? listAvailability(day, day, null) : Promise.resolve([]),
      wantsToday ? listPeopleGlance(day) : Promise.resolve([]),
      wantsToday ? readTaskTypes() : Promise.resolve([]),
    ]);
  // PP-admin-11: an Admin's list opens on the active people, "Show all" one quiet tap away (a view
  // control: the address is replaced, never history). The Owner's shows everyone, as before.
  const showAll = canManage || params.all === "1";
  const members = showAll ? allMembers : allMembers.filter((member) => member.status === "active");
  const hidden = allMembers.length - members.length;
  const days: Record<string, PeopleDay> | null = wantsToday
    ? peopleDays({
        members: allMembers,
        viewerId: viewer.id,
        today: day,
        now: systemClock(),
        types: types.map((type) => ({
          id: type.id,
          name: type.name,
          color: taskTypeColor(type.color),
        })),
        availability,
        glance,
      })
    : null;
  // A freelancer is named with their coordinator (ADR-0013); `team.view` reads every current row.
  const names = new Map(members.map((member) => [member.id, member.fullName]));
  const coordinators = Object.fromEntries(
    Object.entries(currentCoordinators).flatMap(([freelancer, coordinator]) => {
      const name = names.get(coordinator);
      return name ? [[freelancer, name]] : [];
    }),
  );
  const jobTitles = jobTitleOptions.map(({ id, name, archived_at }) => ({
    id,
    name,
    archived: archived_at !== null,
  }));

  const description = canManage
    ? "Add employees and freelancers, set roles and job titles, deactivate or reactivate."
    : "Everyone on the team, with their role and job title.";

  return (
    <>
      <PageHeader
        title="People"
        description={description}
        help={description}
        actions={
          canManage ? (
            <AddPersonDialog jobTitles={jobTitles} coordinators={coordinatorOptions(members)} />
          ) : undefined
        }
      />
      <TeamTable
        members={sortMembers(members)}
        viewer={{ id: viewer.id, canManage }}
        coordinators={coordinators}
        days={days}
      />
      {canManage || (hidden === 0 && !showAll) ? null : (
        <p className="mt-2 flex justify-center">
          <ViewLink
            href={showAll ? "/people" : "/people?all=1"}
            scroll={false}
            data-slot="people-show-all"
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex min-h-11 items-center rounded-md px-3 text-sm underline-offset-4 outline-none hover:underline focus-visible:ring-2"
          >
            {showAll ? "Show active only" : `Show all · ${hidden} more`}
          </ViewLink>
        </p>
      )}
    </>
  );
}
