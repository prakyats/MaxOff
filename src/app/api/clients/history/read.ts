import "server-only";

import { z } from "zod";

import { ACTIVITY_LIMIT } from "@/core/activity";
import { AppError } from "@/core/errors";
import { can } from "@/core/permissions";
import { assertPermission } from "@/core/permissions/server";
import { addISTDays, isISODate, istDayStart } from "@/core/time";
import {
  describeProjectActivity,
  listClientProjects,
  listProjectsActivity,
  listSendBacks,
} from "@/modules/client-work";
import {
  type ActivityLine,
  describeClientActivity,
  getClient,
  listClientActivity,
  listContacts,
} from "@/modules/clients";
import { listDirectory } from "@/modules/team";

/** What the client page's History sheet shows: the newest lines, and the cap when more were cut. */
export type ClientHistoryData = { lines: ActivityLine[]; limitedTo: number | null };

const isoDate = z.string().refine(isISODate);
const inputSchema = z
  .object({ clientId: z.uuid(), from: isoDate.optional(), to: isoDate.optional() })
  .refine(
    (input) =>
      (input.from === undefined) === (input.to === undefined) &&
      (input.from === undefined || input.to === undefined || input.from <= input.to),
  );

/**
 * A client's history (3.4, PRODUCT §4.4; the header's History sheet since the v1.8 consistency
 * sweep): the latest changes to the client, its brand, its contacts, (for the Owner) its private
 * notes and its projects, newest first, one sentence each, read from the audit log under RLS.
 * **Read only when the sheet opens** (a background call, ARCHITECTURE §4.4), never with the
 * client's layout: a row's prefetch reads the layout's few reads alone (P2 item 6). The Owner and
 * the client's Admin (another Admin's client reads as not found under RLS); Crew never. The close
 * reason is the Owner's: it lives in an Owner-only table, and is shown to clients.manage only.
 */
export async function readClientHistory(input: unknown): Promise<ClientHistoryData> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) throw new AppError("VALIDATION");
  const { clientId, from, to } = parsed.data;
  const viewer = await assertPermission(["clients.manage", "clients.edit_assigned"]);
  const [client, members, contacts, projects] = await Promise.all([
    getClient(clientId),
    listDirectory(),
    listContacts(clientId),
    listClientProjects(clientId),
  ]);
  if (!client) throw new AppError("NOT_FOUND");
  if (from !== undefined && to !== undefined) {
    // v3.9: the Deliverables summary's "Sent back n times" opens this: the client's deliverables
    // sent back in that IST period (the window `report_client_board_v3` counts), newest first.
    const names = Object.fromEntries(members.map((member) => [member.id, member.fullName]));
    const projectNames = Object.fromEntries(projects.map((project) => [project.id, project.name]));
    const rows = await listSendBacks(
      projects.map((project) => project.id),
      istDayStart(from),
      istDayStart(addISTDays(to, 1)),
    );
    const lines = rows.slice(0, ACTIVITY_LIMIT).map((row, index) => ({
      id: index,
      at: row.at,
      actor: names[row.reviewerId] ?? "Someone",
      text: `sent back ${row.title} (${projectNames[row.projectId] ?? "a project"})`,
      ...(row.reason ? { note: row.reason } : {}),
    }));
    return { lines, limitedTo: rows.length > ACTIVITY_LIMIT ? ACTIVITY_LIMIT : null };
  }
  // The client's projects' own entries (7.3): created, started, completed, cancelled, reopened,
  // their details; an item's history lives on its project's page. Merged newest first.
  const [clientEntries, projectEntries] = await Promise.all([
    listClientActivity(
      client.id,
      contacts.map((contact) => contact.id),
    ),
    listProjectsActivity(projects.map((project) => project.id)),
  ]);
  const names = Object.fromEntries(members.map((member) => [member.id, member.fullName]));
  const projectNames = Object.fromEntries(projects.map((project) => [project.id, project.name]));
  const context = {
    names,
    contacts: Object.fromEntries(contacts.map((contact) => [contact.id, contact.name])),
    showCloseReason: can(viewer.role, "clients.manage"),
    viewerId: viewer.id,
  };
  const lines = [
    ...clientEntries.flatMap((entry) => {
      const line = describeClientActivity(entry, context);
      return line ? [line] : [];
    }),
    ...projectEntries.flatMap((entry) => {
      const line = describeProjectActivity(entry, {
        names,
        items: {},
        stages: {},
        projects: projectNames,
        viewerId: viewer.id,
      });
      return line ? [line] : [];
    }),
  ]
    .sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id)
    .slice(0, ACTIVITY_LIMIT);
  return {
    lines,
    limitedTo:
      clientEntries.length + projectEntries.length >= ACTIVITY_LIMIT ? ACTIVITY_LIMIT : null,
  };
}
