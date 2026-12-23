import { notFound, redirect } from "next/navigation";
import { cache } from "react";

import { startEarly } from "@/core/lib/start-early";
import { can } from "@/core/permissions";
import { requirePermission } from "@/core/permissions/server";
import { getPersonStay } from "@/modules/attendance";
import { getPerson, hasAttendance, listDirectory, type TeamMember } from "@/modules/team";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A 404 for anything that is not a member id, before a page starts reads keyed by it. */
export function assertMemberId(id: string): void {
  if (!ID.test(id)) notFound();
}

/**
 * A person's page (kickoff 3): anyone with `team.view` opens a member's Profile; `team.manage`
 * reads the full row (email, dates), everyone else the directory (PERMISSIONS §2). The Owner's
 * own row lives on /me, so it goes there. An unknown id is a 404, not an empty page. Cached per
 * request: the layout's header and the page both ask. Both shapes of the row are read together
 * with the session (ARCHITECTURE §19): which one the viewer gets waits for the role, the reads
 * do not, and RLS decides what each returns (the full row comes back empty for an Admin).
 */
/**
 * The directory, once per request (v2.0 X3): the Profile names everyone from it, and a person's
 * directory row is its row there (the same view, columns and mapping as `getPerson(id, false)`),
 * so a person's page reads `member_directory` once, not twice.
 */
export const readPersonDirectory = cache(listDirectory);

/** The days ahead a person is asked to stay (v7.2), once per request: the ⋯ and the line share it. */
export const readStay = cache(getPersonStay);

export const loadPerson = cache(async (id: string) => {
  if (!ID.test(id)) notFound();
  const full = getPerson(id, true);
  const directory = readPersonDirectory().then(
    (members) => members.find((member) => member.id === id) ?? null,
  );
  startEarly(full, directory);
  const viewer = await requirePermission("team.view");
  const person = await (can(viewer.role, "team.manage") ? full : directory);
  if (!person) notFound();
  if (person.id === viewer.id && person.role === "owner") redirect("/me");
  return { viewer, person };
});

/**
 * Whether the viewer sees this person's leave, attendance and month (2.4, 3b.4): the Owner, once
 * an employee has joined. Never a freelancer's (ADR-0013: no attendance or leave; 4A later item
 * (e)).
 */
export function showsHistory(viewer: { role: Parameters<typeof can>[0] }, person: TeamMember) {
  return can(viewer.role, "attendance.view_all") && hasAttendance(person);
}

/**
 * The Leave and Attendance tabs (2.4): `attendance.view_all` (the Owner), for someone who has
 * joined and is not the Owner; anything else is a 404.
 */
export const loadHistoryPerson = cache(async (id: string): Promise<TeamMember> => {
  const viewer = await requirePermission("attendance.view_all");
  const { person } = await loadPerson(id);
  if (!showsHistory(viewer, person)) notFound();
  return person;
});
