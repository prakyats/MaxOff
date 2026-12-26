import type { Metadata } from "next";
import { Fragment, type ReactNode, Suspense } from "react";

import { checkThenRead, startEarly } from "@/core/lib/start-early";
import { can } from "@/core/permissions";
import { todayIST } from "@/core/time";
import { ErrorText } from "@/core/ui/composites/error-text";
import { FactRow, FactRowSkeleton, FoldedRows, MoreRow } from "@/core/ui/composites/fact-row";
import { ListRows } from "@/core/ui/composites/list-row";
import { PageSection, SectionCard } from "@/core/ui/composites/page-section";
import { ReadAgain } from "@/core/ui/composites/read-again";
import { MoreViewRow } from "@/core/ui/composites/view-row";
import {
  clientUndated,
  dueAlert,
  type ItemView,
  itemView,
  listClientOpenItems,
  listClientProjects,
  listCurrentCycleMeters,
  otherMonth,
  projectAlert,
  projectFact,
  projectSummaries,
  type ProjectSummary,
  sortByDue,
  StageProgress,
  waitingWords,
} from "@/modules/client-work";
import { ClientNeedsDates } from "@/modules/client-work/components/client-needs-dates";
import { ClientWorkRows } from "@/modules/client-work/components/client-work-rows";
import { NewProjectButton } from "@/modules/client-work/components/new-project-button";
import { type Client, type ClientContact, ContactRow, readClientOverview } from "@/modules/clients";
import {
  ClientDeliverablesSkeleton,
  type ClientSummary,
  getClientSummary,
  getMyClientSummary,
  monthFact,
  monthOf,
  monthTitle,
  type Period,
  previousPeriod,
} from "@/modules/reports";
import { ClientRevenueLine } from "@/modules/revenue";

import { assertClientId, loadClient, loadPeople } from "../../client";
import { ClientMonthRow } from "../../client-month";
import { ClientSummarySection } from "../../client-summary";
import { WORK_COLUMNS_CLASS, WORK_ROWS_SHOWN } from "../../shape";

/**
 * **The page's order, in this one place** (owner 17 and 23 Dec 2026). The Owner reads the month's
 * numbers first (`numbers`, their card); an Admin the missing dates, while there are any, then what is
 * late and next. Two columns from `lg`; on a phone one, in this order.
 */
const COLUMNS = {
  work: ["numbers", "dates", "deliverables", "projects"],
  client: ["contact", "asked", "more"],
} as const;
type Section = (typeof COLUMNS)["work" | "client"][number];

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
 * **A client's Work** (3.4, PRODUCT §4.4; the calm Clients, owner 23 Dec 2026). **First glance:** for
 * the **Owner** the month's numbers card, then the five deliverables that matter most, late first, by
 * name and one fact ("32 days late", "24 Dec"), and each project on one line. The client's **Admin**
 * starts with the deliverables that need a date, while there are any (the Owner too, on a client they
 * run, under the card), and also reads when and where a deliverable belongs, how far it is, its next
 * step in one tap, and what the client asked for. Beside them whom to call, an Admin's month ("December
 * · 1 of 6 done", the same numbers in a panel), the client's tasks and, for the Owner alone, the money
 * line, hidden until Show. Everything to look up is on About.
 *
 * **No more reads than before:** the client, the people, its overview, its projects, their current
 * cycles and its open deliverables, then the month's figures in a stream of their own; New project's
 * lists are read as its button is reached, the money on Show.
 */
export default async function ClientWorkPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Everything is keyed by the client id in the URL, so it is read together with the client
  // and the session (ARCHITECTURE §19): RLS decides each read, `loadClient` still decides the
  // page (404 for a client this viewer may not see).
  assertClientId(id);
  // v2.0 X3: the contacts and the open labelled tasks are one read (`client_overview()`).
  const overview = readClientOverview(id);
  startEarly(overview);
  const today = todayIST();
  const [{ viewer, client }, [people, { contacts, openTasks }]] = await checkThenRead(
    loadClient(id),
    Promise.all([loadPeople(), overview]),
  );
  const owner = viewer.role === "owner";
  // The month (owner 30 Nov 2026): read only after the permission check; it streams in its own
  // boundary, so nothing here waits. An Admin's reads only the clients they run (v3.14).
  const month = monthOf(today);
  const figures = readMonth(viewer.role, id, month);
  if (figures) startEarly(figures);
  const [projects, current, open] = await Promise.all([
    listClientProjects(id),
    listCurrentCycleMeters(today, id),
    // This one read alone may fail: its place says so, and the rest of the page stands.
    listClientOpenItems(id).catch(() => null),
  ]);

  const items = sortByDue(
    (open?.items ?? []).map((item) => {
      const view = itemView(item, {
        today,
        names: people.names,
        ownerId: people.ownerId,
        stages: open?.stages ?? [],
        // The row opens the deliverable on its project page (its panel reads these there).
        reviews: [],
        cycleLabels: {},
        cycleLabel: item.cycleLabel,
        periodDate: item.cyclePeriodEnd ?? item.deliveryDate,
        recurrence: item.recurrence,
        held: item.projectHeldAt !== null,
      });
      return {
        id: item.id,
        title: item.title,
        due: view.due,
        plannedDate: item.plannedDate,
        periodDate: item.cyclePeriodEnd ?? item.deliveryDate,
        view,
        project: item.projectName,
        month: otherMonth(item.cycleLabel, today),
        href: `/clients/${client.id}/projects/${item.projectId}?cycle=${item.cycleId}&item=${item.id}`,
      };
    }),
  );
  // v3.16 "Dates first": the client's Admin always; the Owner only on a client he runs. Only an
  // Active client is chased.
  const runsIt = owner
    ? client.adminId === null || client.adminId === people.ownerId
    : client.adminId === viewer.id;
  const undated =
    open && runsIt && client.state === "active"
      ? clientUndated(open.items, today).map((item) => ({
          id: item.id,
          title: item.title,
          meta: `${item.projectName} · ${waitingWords(item.undatedSince, today)}`,
        }))
      : [];
  const live = contacts.filter((contact) => contact.archivedAt === null);

  // How many are open in another month or week than the running one: said on the project's row.
  const running = new Set(current.map((cycle) => cycle.id));
  const elsewhere = new Map<string, number>();
  for (const item of open?.items ?? []) {
    if (running.has(item.cycleId)) continue;
    elsewhere.set(item.projectId, (elsewhere.get(item.projectId) ?? 0) + 1);
  }

  const sections: Record<Section, ReactNode> = {
    numbers:
      owner && figures ? (
        <Suspense fallback={<ClientDeliverablesSkeleton slot="client-deliverables-loading" />}>
          <Numbers clientId={client.id} today={today} period={month} figures={figures} />
        </Suspense>
      ) : null,
    dates: undated.length > 0 ? <ClientNeedsDates rows={undated} /> : null,
    deliverables: (
      <Deliverables
        clientId={client.id}
        items={open ? items : null}
        // The Owner has an Admin's rows, with their buttons, on a client they run (23 Dec 2026).
        reading={owner && !runsIt}
        canTick={can(viewer.role, "items.tick")}
      />
    ),
    projects: (
      <Projects
        client={client}
        projects={projectSummaries(projects, current)}
        elsewhere={elsewhere}
        owner={owner}
        // Never on an Inactive client (kickoff 7 decision 1; its banner says so).
        canCreate={can(viewer.role, "projects.manage") && client.state !== "inactive"}
        today={today}
      />
    ),
    contact: <Contact client={client} contacts={live} />,
    asked:
      !owner && client.requirements ? (
        <PageSection title="What they asked for" slot="client-asked" level>
          <SectionCard className="break-words whitespace-pre-wrap">
            {client.requirements}
          </SectionCard>
        </PageSection>
      ) : null,
    more: (
      <ListRows label="The month and the tasks" slot="client-more">
        {figures && !owner ? (
          <Suspense fallback={<FactRowSkeleton lead="none" />}>
            <Month client={client} today={today} period={month} figures={figures} />
          </Suspense>
        ) : null}
        {/* Kickoff 7 decision 20: no tasks tab; the count opens All tasks, filtered to the client. */}
        <FactRow
          slot="client-tasks"
          {...(openTasks > 0 ? { href: `/tasks/all?client=${client.id}` } : {})}
          title="Tasks"
          fact={openTasks > 0 ? `${openTasks} open` : "None open"}
        />
        {can(viewer.role, "finance.view") ? <ClientRevenueLine clientId={client.id} /> : null}
      </ListRows>
    ),
  };

  return (
    <div className={WORK_COLUMNS_CLASS} data-slot="client-work">
      {(["work", "client"] as const).map((column) => (
        <div
          key={column}
          className="flex min-w-0 flex-col gap-6"
          data-slot={`client-work-${column}`}
        >
          {COLUMNS[column].map((section) => (
            <Fragment key={section}>{sections[section]}</Fragment>
          ))}
        </div>
      ))}
    </div>
  );
}

/** This client's month: the Owner's read, or an Admin's own clients'; null when the read failed. */
function readMonth(
  role: Parameters<typeof can>[0],
  id: string,
  month: Period,
): Promise<ClientSummary | null> | null {
  const read = can(role, "reports.all")
    ? getClientSummary
    : can(role, "reports.scoped")
      ? getMyClientSummary
      : null;
  if (!read) return null;
  const before = previousPeriod(month);
  return read(id, month.from, month.to, before.from, before.to).catch(() => null);
}

type OpenRow = { view: ItemView; project: string; month: string | null; href: string };

/** What needs them now, late first: five, then "All 7 open" on All deliverables. */
function Deliverables({
  clientId,
  items,
  reading,
  canTick,
}: {
  clientId: string;
  /** Null when that read failed: its place says so. */
  items: readonly OpenRow[] | null;
  /** The Owner's rows on a client an Admin runs: a name and one fact, no button. */
  reading: boolean;
  canTick: boolean;
}) {
  if (items === null) {
    return (
      <PageSection title="Deliverables" slot="client-open-items" level>
        <SectionCard slot="client-open-items-error">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <ErrorText>Couldn&apos;t load the deliverables.</ErrorText>
            <ReadAgain slot="client-open-items-retry" />
          </div>
        </SectionCard>
      </PageSection>
    );
  }
  // "All 7 open" takes a row's height itself, so it comes only when it hides two or more.
  const shown = items.length > WORK_ROWS_SHOWN + 1 ? items.slice(0, WORK_ROWS_SHOWN) : items;
  const more =
    shown.length < items.length ? (
      <MoreRow slot="client-open-items-all" href={`/clients/items?client=${clientId}`}>
        All {items.length} open
      </MoreRow>
    ) : null;
  return (
    <PageSection title="Deliverables" slot="client-open-items" count={items.length} level>
      {items.length === 0 ? (
        <SectionCard slot="client-open-items-empty">
          <span className="text-muted-foreground">Nothing open.</span>
        </SectionCard>
      ) : reading ? (
        <ListRows label="Deliverables" slot="client-deliverable-rows">
          {shown.map(({ view, month, href }) => {
            const alert = dueAlert(view.due);
            return (
              <FactRow
                key={view.id}
                slot="client-deliverable"
                tall
                data={{ "data-item": view.id }}
                href={href}
                title={view.title}
                note={month}
                fact={alert ? undefined : (view.due.when ?? undefined)}
                alert={alert}
              />
            );
          })}
          {more}
        </ListRows>
      ) : (
        <ClientWorkRows
          items={shown.map(({ view, project, month, href }) => ({
            view,
            where: month ? `${project} · ${month}` : project,
            href,
          }))}
          canTick={canTick}
          more={more}
        />
      )}
    </PageSection>
  );
}

/** Each project on one line, how far its month is; the finished ones folded under them. */
function Projects({
  client,
  projects,
  elsewhere,
  owner,
  canCreate,
  today,
}: {
  client: Client;
  projects: readonly ProjectSummary[];
  /** Open deliverables from another month or week, by project. */
  elsewhere: ReadonlyMap<string, number>;
  owner: boolean;
  canCreate: boolean;
  today: string;
}) {
  const working = projects.filter((project) => !project.finished);
  const finished = projects.filter((project) => project.finished);
  const row = (project: ProjectSummary) => (
    <FactRow
      key={project.id}
      slot="client-project"
      data={{ "data-project": project.id }}
      href={`/clients/${client.id}/projects/${project.id}`}
      title={project.name}
      fact={projectFact(project, !owner, elsewhere.get(project.id))}
      alert={projectAlert(project)}
      trailing={
        project.meter ? (
          <StageProgress
            done={project.meter.deliverables.done}
            total={project.meter.deliverables.total}
            what="deliverables"
          />
        ) : undefined
      }
    />
  );
  return (
    <PageSection
      title="Projects"
      slot="client-projects"
      action={
        canCreate ? (
          <NewProjectButton clientId={client.id} clientName={client.name} today={today} />
        ) : undefined
      }
      level
    >
      {projects.length === 0 ? (
        <SectionCard slot="client-projects-empty">
          <span className="text-muted-foreground">
            No projects yet. A project is a monthly or weekly retainer, or a one-time job.
          </span>
        </SectionCard>
      ) : (
        <ListRows label="Projects" slot="client-project-rows">
          {working.map(row)}
          {finished.length > 0 ? (
            <FoldedRows
              slot="client-projects-finished"
              words={`${finished.length} finished`}
              label="Finished projects"
            >
              {finished.map(row)}
            </FoldedRows>
          ) : null}
        </ListRows>
      )}
    </PageSection>
  );
}

/** Whom to call, one tap to phone, every other contact on About, and the client's Drive folder. */
function Contact({ client, contacts }: { client: Client; contacts: readonly ClientContact[] }) {
  const primary = contacts.find((contact) => contact.isPrimary) ?? contacts[0];
  const about = `/clients/${client.id}/about`;
  return (
    <PageSection title="Contact" slot="client-contact" level>
      <ListRows label="Contact" slot="client-contact-rows">
        {primary ? <ContactRow contact={primary} /> : null}
        {primary === undefined ? (
          <MoreViewRow slot="client-contacts-all" href={about}>
            No contacts yet
          </MoreViewRow>
        ) : contacts.length > 1 ? (
          <MoreViewRow slot="client-contacts-all" href={about}>
            All {contacts.length} contacts
          </MoreViewRow>
        ) : null}
        {client.driveUrl ? (
          <FactRow slot="client-drive" href={client.driveUrl} external title="Drive folder" />
        ) : null}
      </ListRows>
    </PageSection>
  );
}

/** The Owner's card of the month's numbers, once its read is in (as on the page since 30 Nov 2026). */
async function Numbers({
  clientId,
  today,
  period,
  figures,
}: {
  clientId: string;
  today: string;
  period: Period;
  figures: Promise<ClientSummary | null>;
}) {
  return (
    <ClientSummarySection
      clientId={clientId}
      today={today}
      initialPeriod={period}
      initial={await figures}
    />
  );
}

/** An Admin's "December · 1 of 6 done" once its read is in; a tap opens the same numbers. */
async function Month({
  client,
  today,
  period,
  figures,
}: {
  client: Client;
  today: string;
  period: Period;
  figures: Promise<ClientSummary | null>;
}) {
  const initial = await figures;
  return (
    <ClientMonthRow
      title={monthTitle(period, today)}
      fact={monthFact(initial)}
      clientId={client.id}
      clientName={client.name}
      today={today}
      period={period}
      initial={initial}
    />
  );
}
