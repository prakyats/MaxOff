import {
  ChevronRightIcon,
  ExternalLinkIcon,
  FolderKanbanIcon,
  ListTodoIcon,
  PhoneIcon,
} from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { cn } from "@/core/lib/utils";
import { checkThenRead, startEarly } from "@/core/lib/start-early";
import { can } from "@/core/permissions";
import { todayIST } from "@/core/time";
import {
  CARD_ROW_MIN_H,
  CARD_ROW_PADDING,
  CARD_ROW_TITLE,
  CARD_ROW_TRAILING,
} from "@/core/ui/composites/row-metrics";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { PersonAvatar } from "@/core/ui/composites/person-avatar";
import { StatusDot } from "@/core/ui/composites/status-badge";
import { Button } from "@/core/ui/primitives/button";
import { Card, CardContent } from "@/core/ui/primitives/card";
import {
  clientUndated,
  itemView,
  lastChangeOf,
  listClientOpenItems,
  listClientProjects,
  listCurrentCycleMeters,
  listItemStages,
  listLastChanges,
  listReviews,
  nextUpByProject,
  projectSummaries,
  waitingWords,
  type ClientOpenItem,
  type ProjectSummary,
} from "@/modules/client-work";
import { ClientNeedsDates } from "@/modules/client-work/components/client-needs-dates";
import type { ItemPermissions } from "@/modules/client-work/components/item-sheet";
import { NextUpRow } from "@/modules/client-work/components/next-up-row";
import type { TodayItem } from "@/modules/client-work/components/today-client-work";
import { readClientOverview } from "@/modules/clients";
import {
  type ClientSummary,
  ClientDeliverablesSkeleton,
  getClientSummary,
  getMyClientSummary,
  monthOf,
  type Period,
  previousPeriod,
} from "@/modules/reports";
import { AddContactDialog } from "@/modules/clients/components/add-contact-dialog";
import { ArchivedContacts } from "@/modules/clients/components/archived-contacts";
import {
  ClientDetails,
  ClientNotes,
  OwnerNotes,
} from "@/modules/clients/components/client-details";
import { AddClientFieldButton } from "@/modules/settings/components/add-client-field-button";

import { assertClientId, loadClient, loadPeople } from "../client";
import { ProjectList } from "../project-list";
import { ClientSummarySection } from "../client-summary";

/**
 * The tab names the client ("Shetty · MaxOff") from `loadClient`, the layout's own read.
 * Next resolves metadata on a prefetch too; the layout's header makes this same `cache()`d read
 * on it (it always has), so the title adds no read to a prefetch (P2 item 6).
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { client } = await loadClient((await params).id);
  return { title: client.name };
}

/**
 * A client's Overview (3.4, PRODUCT §4.4). **First glance** (PRODUCT §2; L6, UX review
 * 2026-10-21): the **active projects with their progress** first (for whoever runs client work:
 * the Owner, the client's Admin), then who runs it, whom to call (the primary contact, one tap to
 * phone) and the Drive folder, then the contacts, then the details, requirements and notes through
 * the edit pattern, each listing only what is filled in (the empty fields fold into "Add details"), and the Owner's private notes for
 * the Owner only (never read for an Admin, PERMISSIONS §2). A contact opens one tap deeper. The
 * client's tasks are one line, "N open tasks labelled ‹client›", opening All tasks filtered to it
 * (kickoff 7 decision 20: no tasks tab; copy says "tasks").
 */
export default async function ClientOverviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Everything is keyed by the client id in the URL, so it is read together with the client
  // and the session (ARCHITECTURE §19): RLS decides each read, `loadClient` still decides the
  // page (404 for a client this viewer may not see), and an Admin's owner notes are dropped.
  assertClientId(id);
  // v2.0 X3: the contacts, the Owner's notes, the open labelled tasks and both sets of fields are
  // one read (`client_overview()`), so the first wave is six.
  const overview = readClientOverview(id);
  // The revised Overview (owner 17 Dec 2026): the client's open deliverables, for each project's
  // next one and "Needs a date" (RLS: the Owner, the client's Admin; nothing for anyone else).
  const openItems = listClientOpenItems(id).catch(() => null);
  startEarly(overview, openItems);
  const today = todayIST();
  const [
    { viewer, client, canEdit },
    [people, { contacts, clientFields, contactFields, openTasks }],
  ] = await checkThenRead(loadClient(id), Promise.all([loadPeople(), overview]));
  // The deliverable summary (owner 30 Nov 2026): read only after the permission check; it streams in its own boundary, so nothing here waits.
  const summaryPeriod = monthOf(today);
  const summaryBefore = previousPeriod(summaryPeriod);
  // v3.14 (locked page 4: "An Admin sees this card for their own clients, without the money
  // line"): an Admin's reads only the clients they run (`report_my_client_board`).
  const summaryRead = can(viewer.role, "reports.all")
    ? getClientSummary
    : can(viewer.role, "reports.scoped")
      ? getMyClientSummary
      : null;
  const summary = summaryRead
    ? summaryRead(
        id,
        summaryPeriod.from,
        summaryPeriod.to,
        summaryBefore.from,
        summaryBefore.to,
      ).catch(() => null)
    : null;
  if (summary) startEarly(summary);
  const manages = can(viewer.role, "projects.manage");
  const [ownerNotes, active, work] = await Promise.all([
    can(viewer.role, "clients.private_notes")
      ? overview.then((read) => read.ownerNotes)
      : Promise.resolve(null),
    manages ? readActiveProjects(id, today) : Promise.resolve(null),
    manages ? openItems.then((items) => readOpenWork(items, today)) : Promise.resolve(null),
  ]);
  const ownerView = can(viewer.role, "reports.all");
  // v3.16 "Needs a date": the client's Admin always; the Owner only on a client he runs (on an
  // Admin's client the summary's No date count says it). Only an Active client is chased.
  const runsIt = client.adminId === null || client.adminId === people.ownerId;
  const needsRows =
    work && client.state === "active" && (ownerView ? runsIt : client.adminId === viewer.id)
      ? work.undated.map((item) => ({
          id: item.id,
          title: item.title,
          meta: `${item.projectName} · ${waitingWords(item.undatedSince, today)}`,
        }))
      : [];
  const nextUp = work
    ? Object.fromEntries(
        work.next.map((item) => {
          const view = itemView(item, {
            today,
            names: people.names,
            ownerId: people.ownerId,
            stages: work.stages,
            lastChanges: work.lastChanges(people.names),
            reviews: work.reviews,
            cycleLabels: {},
            cycleLabel: item.cycleLabel,
            recurrence: item.recurrence,
          });
          const entry: TodayItem = {
            view,
            where: item.projectName,
            href: `/clients/${client.id}/projects/${item.projectId}?cycle=${item.cycleId}`,
          };
          return [item.projectId, entry] as const;
        }),
      )
    : {};
  const itemPermissions: ItemPermissions = {
    manage: manages,
    tick: can(viewer.role, "items.tick"),
    reopen: can(viewer.role, "items.approve"),
    owner: viewer.role === "owner",
  };
  const live = contacts.filter((contact) => contact.archivedAt === null);
  const archived = contacts.filter((contact) => contact.archivedAt !== null);
  const primary = live.find((contact) => contact.isPrimary) ?? null;
  // The Owner, when he runs it himself, reads "‹Name› (Owner)" (v3.0.1).
  const adminName = client.adminId ? (people.runnerNames[client.adminId] ?? "An Admin") : null;
  const adminFace = client.adminId ? people.faces[client.adminId] : undefined;

  // "Key people" heads the client's column (the revised Overview, owner 17 Dec 2026).
  const keyPeople = (
    <>
      {/* PP-client-3: "Key people", one compact two-column strip: who runs it and whom to call,
          with Call and the Drive folder under them. */}
      <section
        aria-labelledby="key-people"
        data-slot="client-glance"
        className="border-border bg-card shadow-raised flex flex-col gap-3 rounded-lg border px-4 py-3 text-sm"
      >
        <h2 id="key-people" className="text-muted-foreground text-xs font-medium">
          Key people
        </h2>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
          <div className="flex min-w-0 flex-col gap-0.5" data-slot="key-admin">
            <dt className="text-muted-foreground text-xs">Admin</dt>
            <dd
              className={cn(
                "flex min-w-0 items-center gap-1.5",
                adminName ? "font-medium" : "text-muted-foreground",
              )}
            >
              {/* Their photo beside the name (#89); the name says who it is. */}
              {adminFace ? <PersonAvatar person={adminFace} size={20} /> : null}
              <span className="min-w-0 break-words">{adminName ?? "No Admin yet"}</span>
            </dd>
          </div>
          <div className="flex min-w-0 flex-col gap-0.5" data-slot="key-contact">
            <dt className="text-muted-foreground text-xs">Primary contact</dt>
            {primary ? (
              <dd className="flex min-w-0 flex-col">
                <span className="font-medium break-words">{primary.name}</span>
                {primary.designation ? (
                  <span className="text-muted-foreground text-xs break-words">
                    {primary.designation}
                  </span>
                ) : null}
              </dd>
            ) : (
              <dd className="text-muted-foreground">No contacts yet</dd>
            )}
          </div>
        </dl>
        {primary?.phone || client.driveUrl ? (
          <div className="flex flex-wrap gap-2">
            {primary?.phone ? (
              // A long name at large text wraps inside the button, never past the screen's edge.
              <Button
                variant="secondary"
                className="h-auto max-w-full py-1.5 text-left break-words whitespace-normal"
                asChild
              >
                <a href={`tel:${primary.phone.replace(/\s+/g, "")}`} data-slot="call-primary">
                  <PhoneIcon aria-hidden />
                  Call {primary.name}
                </a>
              </Button>
            ) : null}
            {client.driveUrl ? (
              <Button variant="secondary" asChild>
                <a
                  href={client.driveUrl}
                  target="_blank"
                  rel="noreferrer"
                  data-slot="drive-link"
                  aria-label="Drive folder (opens in a new tab)"
                >
                  <ExternalLinkIcon aria-hidden />
                  Drive folder
                </a>
              </Button>
            ) : null}
          </div>
        ) : null}
      </section>
    </>
  );
  const summarySection = summary ? (
    <Suspense fallback={<ClientDeliverablesSkeleton slot="client-deliverables-loading" />}>
      <DeliverablesSummary
        clientId={client.id}
        today={today}
        period={summaryPeriod}
        facts={summary}
        stuckOpens={can(viewer.role, "reports.all")}
      />
    </Suspense>
  ) : null;
  const needsSection = needsRows.length > 0 ? <ClientNeedsDates rows={needsRows} /> : null;
  const activeSection = active ? (
    <ActiveProjects
      clientId={client.id}
      projects={active}
      below={(projectId) => {
        const next = nextUp[projectId];
        return next ? <NextUpRow item={next} permissions={itemPermissions} /> : null;
      }}
    />
  ) : null;
  const tasksLine = (
    <ClientTasksLine clientId={client.id} clientName={client.name} count={openTasks} />
  );
  const contactsSection = (
    <section aria-labelledby="contacts-title" className="flex flex-col gap-2">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
        <h2 id="contacts-title" className="text-sm font-medium">
          Contacts
        </h2>
        {canEdit ? (
          <AddContactDialog
            clientId={client.id}
            clientName={client.name}
            definitions={contactFields}
            members={people.options}
          />
        ) : null}
      </div>
      {live.length === 0 ? (
        <p className="text-muted-foreground border-border rounded-lg border border-dashed px-4 py-6 text-center text-sm">
          {archived.length === 0
            ? "No contacts yet. The first one added becomes the primary contact."
            : "No active contacts. The next one added becomes the primary contact."}
        </p>
      ) : (
        <ul
          data-slot="contact-list"
          aria-label="Contacts"
          className="border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border"
        >
          {live.map((contact) => (
            <li key={contact.id}>
              <DrillLink
                href={`/clients/${client.id}/contacts/${contact.id}`}
                data-slot="contact-row"
                className={cn(
                  "active:bg-muted/60 focus-visible:ring-ring flex flex-wrap items-center gap-3 outline-none focus-visible:ring-2 focus-visible:ring-inset",
                  CARD_ROW_MIN_H,
                  CARD_ROW_PADDING,
                )}
              >
                {/* The DataTable card metrics: at large text the chip wraps under the name. */}
                <span className={cn("flex flex-col gap-0.5", CARD_ROW_TITLE)}>
                  <span className="truncate text-sm font-medium">{contact.name}</span>
                  <span className="text-muted-foreground truncate text-xs">
                    {[contact.designation, contact.phone ?? contact.email]
                      .filter(Boolean)
                      .join(" · ") || "No details yet"}
                  </span>
                </span>
                <span className={cn("flex items-center gap-3", CARD_ROW_TRAILING)}>
                  {contact.isPrimary ? <StatusDot status="active" label="Primary" /> : null}
                  <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
                </span>
              </DrillLink>
            </li>
          ))}
        </ul>
      )}
      {/* Archived contacts wait under the shared collapsed "Archived (n)", as on every list
            with Archive: Restore for whoever edits the client, Delete for the Owner. */}
      <ArchivedContacts
        contacts={archived}
        canRestore={canEdit}
        canDelete={canEdit && viewer.role === "owner"}
      />
    </section>
  );
  const detailsCard = (
    <Card>
      <CardContent>
        <ClientDetails
          client={client}
          definitions={clientFields}
          members={people.options}
          canEdit={canEdit}
          addField={
            // Whoever edits this client and defines fields (the Owner, its Admin) adds one
            // here; every client is the Owner's (PERMISSIONS ²). Settings manages them all.
            canEdit && can(viewer.role, "lists.manage") ? (
              <AddClientFieldButton
                client={{ id: client.id, name: client.name }}
                canGlobal={viewer.role === "owner"}
              />
            ) : undefined
          }
        />
      </CardContent>
    </Card>
  );
  const notesCard = (
    <Card>
      <CardContent>
        <ClientNotes client={client} canEdit={canEdit} />
      </CardContent>
    </Card>
  );
  const ownerNotesCard = (
    <>
      {can(viewer.role, "clients.private_notes") ? (
        <Card>
          <CardContent>
            <OwnerNotes client={client} notes={ownerNotes} />
          </CardContent>
        </Card>
      ) : null}
    </>
  );
  // The revised Overview (owner 17 Dec 2026, on proposal B): two columns from lg, the work on the
  // left and the client on the right; one column on a phone, in the order each role reads it.
  // The Owner: the summary first, then (on a client he runs) what needs a date, then Active
  // projects. The client's Admin: what needs a date, Active projects, then the summary.
  const order = ownerView
    ? { summary: 1, needs: 2, active: 3, key: 4, tasks: 5 }
    : { needs: 1, active: 2, key: 3, summary: 4, tasks: 5 };
  const workSections = ownerView
    ? [
        ["summary", summarySection],
        ["needs", needsSection],
        ["active", activeSection],
        ["tasks", tasksLine],
      ]
    : [
        ["needs", needsSection],
        ["active", activeSection],
        ["summary", summarySection],
        ["tasks", tasksLine],
      ];
  return (
    <div
      className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start"
      data-slot="client-overview"
    >
      <div
        className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4"
        data-slot="client-overview-work"
      >
        {workSections.map(([key, node]) =>
          node ? (
            <Placed key={key as string} order={order[key as keyof typeof order]}>
              {node}
            </Placed>
          ) : null,
        )}
      </div>
      <div
        className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4"
        data-slot="client-overview-client"
      >
        <Placed order={order.key}>{keyPeople}</Placed>
        <Placed order={6}>{contactsSection}</Placed>
        <Placed order={7}>{detailsCard}</Placed>
        <Placed order={8}>{notesCard}</Placed>
        {can(viewer.role, "clients.private_notes") ? (
          <Placed order={9}>{ownerNotesCard}</Placed>
        ) : null}
      </div>
    </div>
  );
}

/** Tailwind needs the class names whole: a section's place on a phone (one column). */
const ORDER: Record<number, string> = {
  1: "order-1",
  2: "order-2",
  3: "order-3",
  4: "order-4",
  5: "order-5",
  6: "order-6",
  7: "order-7",
  8: "order-8",
  9: "order-9",
};

/** A section at its place in the phone's one column; in its column, in turn, from lg. */
function Placed({ order, children }: { order: number; children: React.ReactNode }) {
  return <div className={cn("min-w-0 lg:order-none", ORDER[order])}>{children}</div>;
}

/**
 * "3 open tasks labelled Sharma Weddings" → All tasks filtered to the client (kickoff 7 decision
 * 20). With none it stays a quiet line of the same height, so the page never moves.
 */
function ClientTasksLine({
  clientId,
  clientName,
  count,
}: {
  clientId: string;
  clientName: string;
  count: number;
}) {
  const text =
    count === 0
      ? `No open tasks labelled ${clientName}`
      : `${count} open ${count === 1 ? "task" : "tasks"} labelled ${clientName}`;
  const inner = (
    <>
      <ListTodoIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 break-words">{text}</span>
    </>
  );
  const box =
    "border-border bg-card flex min-h-11 items-center gap-3 rounded-lg border px-4 py-2 text-sm";
  return count === 0 ? (
    <p data-slot="client-tasks-line" className={cn(box, "text-muted-foreground")}>
      {inner}
    </p>
  ) : (
    <DrillLink
      href={`/tasks/all?client=${clientId}`}
      data-slot="client-tasks-line"
      className={cn(box, "font-medium")}
    >
      {inner}
      <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
    </DrillLink>
  );
}

/** The client's working projects with their current cycle's progress (L6), oldest state first. */
async function readActiveProjects(clientId: string, today: string): Promise<ProjectSummary[]> {
  const [projects, current] = await Promise.all([
    listClientProjects(clientId),
    listCurrentCycleMeters(today, clientId),
  ]);
  return projectSummaries(projects, current, today).filter((summary) => !summary.finished);
}

/**
 * The client's open deliverables for the revised Overview (owner 17 Dec 2026): what needs a date
 * (v3.16's one truth) and each working project's next deliverable, with that one's own stages,
 * reviews and last change (the item sheet's), read together. `null`: the first read failed, and
 * the Overview shows the projects without them.
 */
async function readOpenWork(items: ClientOpenItem[] | null, today: string) {
  if (!items) return null;
  const next = [...nextUpByProject(items).values()];
  const ids = next.map((item) => item.id);
  const [stages, reviews, changes] = await Promise.all([
    listItemStages(ids),
    listReviews(ids),
    listLastChanges(ids),
  ]);
  const titles = Object.fromEntries(next.map((item) => [item.id, item.title]));
  return {
    undated: clientUndated(items, today),
    next,
    stages,
    reviews,
    lastChanges: (names: Readonly<Record<string, string>>) =>
      Object.fromEntries(
        changes.flatMap((entry) => {
          const change = lastChangeOf(entry, { names, items: titles, stages: {} });
          return change ? [[entry.entityId, change] as const] : [];
        }),
      ),
  };
}

/**
 * "Active projects" at the top of the Overview (L6): each working project's row as on the Projects
 * tab (its meter, percent and progress line), or one quiet line pointing to the Projects tab.
 */
function ActiveProjects({
  clientId,
  projects,
  below,
}: {
  clientId: string;
  projects: readonly ProjectSummary[];
  /** Each project's next deliverable, under its row (owner 17 Dec 2026). */
  below: (projectId: string) => React.ReactNode;
}) {
  return (
    <section
      aria-labelledby="active-projects"
      className="flex flex-col gap-2"
      data-slot="client-active-projects"
    >
      <h2 id="active-projects" className="flex min-h-11 items-center text-sm font-medium">
        Active projects
      </h2>
      {projects.length === 0 ? (
        <DrillLink
          href={`/clients/${clientId}/projects`}
          data-slot="client-no-projects"
          className="border-border bg-card text-muted-foreground flex min-h-11 items-center gap-3 rounded-lg border px-4 py-2 text-sm"
        >
          <FolderKanbanIcon className="size-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 break-words">
            No active projects. Projects lists the finished ones and starts a new one.
          </span>
          <ChevronRightIcon className="size-4 shrink-0" aria-hidden />
        </DrillLink>
      ) : (
        <ProjectList
          clientId={clientId}
          projects={projects}
          label="Active projects"
          below={below}
        />
      )}
    </section>
  );
}

/** The Owner's summary once its first read is in (`null`: that read failed; the section says so). */
async function DeliverablesSummary({
  clientId,
  today,
  period,
  facts,
  stuckOpens,
}: {
  clientId: string;
  today: string;
  period: Period;
  facts: Promise<ClientSummary | null>;
  stuckOpens: boolean;
}) {
  return (
    <ClientSummarySection
      clientId={clientId}
      today={today}
      initialPeriod={period}
      initial={await facts}
      stuckOpens={stuckOpens}
    />
  );
}
