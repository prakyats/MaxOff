import { ChevronRightIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { type ReactNode, Suspense } from "react";

import {
  CustomFieldCells,
  CustomFieldsView,
} from "@/core/custom-fields/components/custom-fields-view";
import { describeValue } from "@/core/custom-fields";
import { checkThenRead, startEarly } from "@/core/lib/start-early";
import { cn } from "@/core/lib/utils";
import { can } from "@/core/permissions";
import { formatIST, todayIST } from "@/core/time";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { FactRowSkeleton } from "@/core/ui/composites/fact-row";
import { ListRows } from "@/core/ui/composites/list-row";
import { DetailHeader } from "@/core/ui/composites/page-header";
import { PanelRow } from "@/core/ui/composites/panel-row";
import { OnHoldBadge, StatusBadge } from "@/core/ui/composites/status-badge";
import { ViewLink } from "@/core/ui/composites/view-link";
import { ProgressRing } from "@/core/ui/progress/segmented-meter";
import {
  activeStages,
  currentCycle,
  cycleEnded,
  cycleExtras,
  extrasCycles,
  extrasQuestion,
  getProjectTitle,
  itemListPeriods,
  itemView,
  listCyclesById,
  needsDate,
  listItems,
  listItemStages,
  listResumeRows,
  listReviews,
  meterLine,
  nextStartable,
  readyToComplete,
  cycleMeter,
  PROJECT_STATE_LABELS,
  RECURRENCE_LABELS,
  scheduleText,
  shortDate,
  sortCycles,
  sortItems,
  readProjectPage,
} from "@/modules/client-work";
import { CycleCompleteMoment } from "@/modules/client-work/components/cycle-complete";
import { CycleItems } from "@/modules/client-work/components/cycle-items";
import { KeepExtrasPrompt } from "@/modules/client-work/components/keep-extras-prompt";
import { ProjectHoldBanner } from "@/modules/client-work/components/project-hold-banner";
import { ProjectActivityButton } from "@/modules/client-work/components/project-activity";
import { ProjectMenu } from "@/modules/client-work/components/project-menu";
import { NeedsDateSection } from "@/modules/client-work/components/needs-date-section";
import { RecordReadReceipt } from "@/modules/notifications-center";
import { BillingRow, readClosedMonths, readProjectBilling } from "@/modules/revenue";
import { stagePresetsFrom } from "@/modules/settings";

import { assertClientId, loadClientWork, loadPeople } from "../../client";
import { PROJECT_ORIGINS } from "./back";

/**
 * The tab names the project ("Monthly reels · MaxOff") from its name alone (`getProjectTitle`, one
 * column under RLS, this client's only): Next resolves metadata on a prefetch too, which must
 * stay the loading boundary, never the page's reads (P2 item 6). One the reader may not see is
 * "Project".
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; projectId: string }>;
}): Promise<Metadata> {
  const { id, projectId } = await params;
  return { title: (await getProjectTitle(id, projectId)) ?? "Project" };
}

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A project's page (7.3; PRODUCT §4.5, WORKFLOWS §5, kickoff 7 decisions 3, 7–9, 12, 14, 16, 18,
 * 26; amendments A, C and D; Q5–Q7; the calm Clients, owner 23 Dec 2026), a drill-down from the client,
 * and where every client-work notification lands (`/clients/<client>/projects/<project>`, 7A mechanics
 * (4)). `projects.manage` on a visible client: the Owner, the client's Admin (another Admin's client is
 * a 404, Crew are sent to /forbidden). **First glance:** the small ring beside the name (6b.11 (5):
 * every stage ticked across the month's deliverables), the month with its pager (a view control:
 * `?cycle=` replaces, never history) and one row a deliverable, late first. The state is said only when
 * it changes something (on hold, completed, cancelled, ready to complete), and a held project, an ended
 * month still to decide and the month-end question keep their notices. An Admin's controls stand beside
 * the month; the Owner's are in ⋯ with everything else (details, default stages, item list, next cycle,
 * complete / cancel / reopen). The header's clock is the project's history, a row opens its panel, and
 * **Details** and the Owner's **Billing** are one line each, a panel behind them. **Money is only in
 * the Owner-only Billing** (9.2, v2.1), read from `modules/revenue`: its read starts only once the
 * viewer is known to hold `finance.view`, so an Admin's page has neither the line nor its request
 * (invariant 2; amendment C keeps every amount out of the Admin's page).
 */
export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; projectId: string }>;
  searchParams: Promise<{ cycle?: string; item?: string }>;
}) {
  const [{ id, projectId }, { cycle: cycleParam, item: itemParam }] = await Promise.all([
    params,
    searchParams,
  ]);
  assertClientId(id);
  if (!ID.test(projectId)) notFound();
  // The reads keyed by the URL alone start in the first wave (§19, P2): the project's unfinished
  // items and its custom fields, and the items of the cycle the pager asked for (`?cycle=`, every
  // tap on it), which are dropped when that cycle is not this project's. Only the current cycle's
  // items (which cycle is current needs the cycles) and what is keyed by the items stay later.
  const askedItems = cycleParam && ID.test(cycleParam) ? listItems(cycleParam) : null;
  // v2.0 X3: the project, its cycles, stages and blueprints, its unfinished items, the project
  // fields and the stage presets are one read (`project_page()`), so the first wave is six.
  const pageRead = readProjectPage(projectId);
  const unfinishedRead = pageRead.then((read) => read.unfinished);
  const fieldsRead = pageRead.then((read) => read.fields);
  // Details' Client contact and Template cells (the v1.8 sample) come embedded in the project
  // read (`getProject`), not as reads of their own: the first wave stays within a Worker's
  // ~6 concurrent connections (v1.8 speed fix 2).
  startEarly(...(askedItems ? [askedItems] : []), pageRead);
  const [{ viewer, client }, [project, cycles, stages, blueprints, people, presetRows]] =
    await checkThenRead(
      loadClientWork(id),
      Promise.all([
        pageRead.then((read) => read.project),
        pageRead.then((read) => read.cycles),
        pageRead.then((read) => read.stages),
        pageRead.then((read) => read.blueprints),
        loadPeople(),
        pageRead.then((read) => stagePresetsFrom(read.presetRows)),
      ]),
    );
  if (!project || project.clientId !== client.id) notFound();

  const today = todayIST();
  const ordered = sortCycles(cycles);
  const chosen =
    ordered.find((cycle) => cycle.id === cycleParam) ?? currentCycle(ordered, today) ?? null;
  const index = chosen ? ordered.indexOf(chosen) : -1;
  const previous = index > 0 ? ordered[index - 1] : undefined;
  const next = index >= 0 ? ordered[index + 1] : undefined;
  // 9.2: the Owner's Billing section, one read (`project_billing_read`), streamed after the page.
  // Started here, never with the first wave (`startEarly` before the session answers): the role
  // is not in the JWT, so an early start would send a money read on every Admin's request
  // (ARCHITECTURE §19; the function would refuse it, and it would be a seventh first read).
  const billing = can(viewer.role, "finance.view")
    ? readProjectBilling(project.id, chosen?.id ?? null)
    : null;
  // v3.5 U5: the closed months (their first days only, never a snapshot) for the money sheets'
  // "September is closed." line, beside the Billing read and under the same check.
  const closedMonths = billing ? readClosedMonths() : null;
  if (billing && closedMonths) startEarly(billing, closedMonths);

  const working = project.state === "open" || project.state === "in_progress";
  // v1.9 W8 (ADR-0016): a held project keeps its state; its deliverables read On hold and wait.
  const held = working && project.heldAt !== null;
  const canComplete = can(viewer.role, "projects.complete");
  const canManage = can(viewer.role, "projects.manage");
  // 6b.16 (d): the cycle whose extras are asked about at the month's end (whichever is shown):
  // the month ending or the one just ended, the latest that has extras.
  // No month-end question while held (the sample §2: no "decide these" nag; the resume asks).
  const asking =
    working && canManage && project.heldAt === null
      ? extrasCycles(project.recurrence, cycles, today)
      : [];
  const [items, ...askingItems] = await Promise.all([
    chosen
      ? (askedItems && chosen.id === cycleParam ? askedItems : listItems(chosen.id)).then(sortItems)
      : Promise.resolve([]),
    ...asking.map((cycle) =>
      cycle.id === chosen?.id ? Promise.resolve(null) : listItems(cycle.id),
    ),
  ]);
  // v3.6 (owner, 3 Dec 2026): a retainer's cycle says its On hold and Closed, not achieved apart from
  // Remaining when the project is held or the cycle has a cancelled deliverable.
  const billingParts =
    project.recurrence !== "one_time" &&
    chosen !== null &&
    (project.heldAt !== null || items.some((item) => item.state === "cancelled"));

  const listTitles = blueprints.filter((line) => !line.archived).map((line) => line.title);
  const extrasOf = asking
    .map((cycle, index) => ({
      cycle,
      extras: cycleExtras(cycle.id, askingItems[index] ?? items, listTitles),
    }))
    .find((entry) => entry.extras.length > 0);
  const itemIds = items.map((item) => item.id);
  const originIds = [
    ...new Set(
      items.flatMap((item) => (item.originCycleId !== item.cycleId ? [item.originCycleId] : [])),
    ),
  ];
  const [itemStages, reviews, origins, unfinished, projectFields, resumeRows] = await Promise.all([
    listItemStages(itemIds),
    listReviews(itemIds),
    listCyclesById(originIds),
    unfinishedRead,
    fieldsRead,
    // The resume sheet's list, read only while held and for whoever may resume (v1.9 W8).
    held && canComplete ? listResumeRows(project.id) : Promise.resolve(null),
  ]);
  const { contactName, templateName } = project;

  const permissions = {
    manage: canManage && working,
    // While held nothing is ticked, marked done or sent back (each view's rules say so too).
    tick: can(viewer.role, "items.tick") && working && !held,
    // Amendment D3: items.approve is the send-back (the Owner) or reopen (the client's Admin).
    reopen: can(viewer.role, "items.approve") && working && !held,
    owner: viewer.role === "owner",
  };
  const active = activeStages(stages);
  const presets = presetRows
    .filter((preset) => !preset.archived)
    .map((preset) => ({ id: preset.id, name: preset.name, stages: preset.stages }));
  const views = items.map((item) =>
    itemView(item, {
      today,
      names: people.names,
      ownerId: people.ownerId,
      stages: itemStages,
      reviews,
      cycleLabels: Object.fromEntries(origins.map((cycle) => [cycle.id, cycle.label])),
      cycleLabel: chosen?.label ?? null,
      periodDate: chosen?.periodEnd ?? project.deliveryDate,
      recurrence: project.recurrence,
      held,
    }),
  );
  const ended = chosen ? cycleEnded(chosen, today) : false;
  // v3.16 "Dates first": the shown cycle's deliverables with no planned date, a list of its own on top:
  // the client's Admin always, the Owner on a client he runs (never while the project is held).
  const owner = viewer.role === "owner";
  const runsIt = !owner || client.adminId === null || client.adminId === people.ownerId;
  // The same buttons on the page for whoever runs the client; the Owner reads the others' (23 Dec 2026).
  const reading = !runsIt;
  const undated =
    chosen && permissions.manage && !held && runsIt
      ? items
          .filter((item) =>
            needsDate(item, {
              periodDate: chosen.periodEnd ?? project.deliveryDate,
              working,
              today,
            }),
          )
          .map((item) => ({ id: item.id, title: item.title }))
      : [];
  // A held project's ended months are settled by its resume, never the carry screen (W7).
  const toDecide = ended && !held ? items.filter((item) => item.state === "open").length : 0;
  const nextCycle = nextStartable(
    project.recurrence,
    today,
    cycles.map((cycle) => cycle.periodStart),
  );
  // Amendment D4: the Item list names the period a new line starts from and the running cycle.
  const itemList = itemListPeriods(
    project.recurrence,
    today,
    cycles,
    working && client.state !== "inactive",
  );
  const definitions = projectFields.filter((definition) => definition.archivedAt === null);
  const base = `/clients/${client.id}/projects/${project.id}`;
  // Said only when it changes something. PP-client-2: a working one-time project with every
  // deliverable done reads "Ready to complete".
  const stateChip = held ? (
    <OnHoldBadge />
  ) : !working ? (
    <StatusBadge status={project.state} label={PROJECT_STATE_LABELS[project.state]} />
  ) : readyToComplete(
      project.recurrence,
      items.map((item) => item.state),
    ) ? (
    <StatusBadge status="ready" tone="attention" label="Ready to complete" />
  ) : null;
  const cancelled = project.state === "cancelled";
  const meter = chosen ? cycleMeter(views) : null;
  const ring =
    meter && meter.units > 0 ? (
      <ProgressRing
        counts={{ done: meter.done, next: 0, total: meter.units }}
        label={`${meter.percent}%: ${meterLine(meter, cancelled ? project.cancelledAt : null)}`}
        slot="cycle-ring"
        className="size-11 md:size-13"
      >
        <span data-slot="cycle-percent" className="text-xs font-semibold tabular-nums">
          {meter.percent}%
        </span>
      </ProgressRing>
    ) : null;
  const cycleHref = (cycleId: string) => `${base}?cycle=${cycleId}`;
  const resume =
    held && resumeRows
      ? {
          projectId: project.id,
          projectName: project.name,
          rows: resumeRows,
          today,
          recurrence: project.recurrence,
          deliveryDate: project.deliveryDate,
        }
      : null;
  // Whose project it is and how it repeats: under the name on a laptop, the first line on a phone.
  const whose = [
    client.name,
    RECURRENCE_LABELS[project.recurrence],
    project.deliveryDate ? `Delivery ${shortDate(project.deliveryDate)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const canAdd = working && !ended && client.state !== "inactive";

  return (
    <>
      <Suspense fallback={null}>
        <RecordReadReceipt entity="projects" id={project.id} />
      </Suspense>
      <DetailHeader
        title={project.name}
        description={whose}
        // From md, beside the title; a phone has both beside the month.
        status={
          ring || stateChip ? (
            <span className="flex items-center gap-3">
              {ring}
              {stateChip}
            </span>
          ) : undefined
        }
        back={{ href: `/clients/${client.id}`, label: client.name, from: PROJECT_ORIGINS }}
        // Two header buttons (Activity and ⋯) beside the bell: at very large text (200%) the bell
        // wraps to a second row rather than pushing the bar past the screen's edge.
        className="flex-wrap"
        menu={
          <>
            <ProjectActivityButton projectId={project.id} />
            <ProjectMenu
              project={{
                id: project.id,
                name: project.name,
                description: project.description,
                recurrence: project.recurrence,
                state: project.state,
                deliveryDate: project.deliveryDate,
                customFields: project.customFields,
              }}
              stages={active.map((stage) => ({
                id: stage.id,
                name: stage.name,
                position: stage.position,
                groupLabel: stage.groupLabel,
                groupPosition: stage.groupPosition,
              }))}
              blueprints={sortItems(blueprints.filter((row) => !row.archived)).map((row) => ({
                id: row.id,
                name: row.title,
                position: row.position,
                stageGroups: row.stageGroups,
              }))}
              presets={presets}
              definitions={definitions}
              canManage={canManage}
              canComplete={canComplete}
              held={held}
              resume={resume}
              unfinished={unfinished.length}
              nextCycleLabel={nextCycle?.label ?? null}
              itemList={itemList}
              // A page for reading (the Owner's, of a client an Admin runs) has Select and Add deliverable
              // here, not on it.
              deliverables={
                reading && chosen
                  ? {
                      cycleId: chosen.id,
                      add: canAdd && permissions.manage,
                      select: permissions.manage && items.some((item) => item.state === "open"),
                    }
                  : null
              }
              schedule={
                chosen
                  ? scheduleText({ projectName: project.name, cycleLabel: chosen.label, items })
                  : null
              }
            />
          </>
        }
      />
      <div className="flex min-w-0 flex-col gap-6" data-slot="project-page">
        <p
          className="text-muted-foreground -mb-3 text-sm break-words md:hidden"
          data-slot="project-whose"
        >
          {whose}
        </p>
        {held && project.heldAt ? (
          <ProjectHoldBanner
            since={`On hold since ${formatIST(project.heldAt, "d MMM")}`}
            reason={project.holdReason}
            resume={resume}
          />
        ) : null}
        {!working ? (
          <p
            role="status"
            data-slot="project-read-only"
            className="border-border bg-muted/50 rounded-lg border px-3 py-2.5 text-sm"
          >
            {project.state === "completed" ? "Completed" : "Cancelled"}
            {cancelled && project.cancelledAt ? ` ${formatIST(project.cancelledAt, "d MMM")}` : ""}:
            read-only.{project.cancelledReason ? ` ${project.cancelledReason}.` : ""}{" "}
            <span className="text-muted-foreground">
              {can(viewer.role, "projects.complete")
                ? "Reopen it from ⋯ to change anything."
                : "Only the Owner or the client's Admin can reopen it."}
            </span>
          </p>
        ) : null}
        {toDecide > 0 && can(viewer.role, "cycles.carry_decide") ? (
          <DrillLink
            href={`/clients/items/decide?project=${project.id}`}
            data-slot="cycle-decide"
            className="border-border bg-card flex min-h-11 items-center gap-3 rounded-lg border px-4 py-2 text-sm font-medium"
          >
            <span className="min-w-0 flex-1">
              {chosen?.label} has ended: {toDecide} unfinished{" "}
              {toDecide === 1 ? "deliverable" : "deliverables"} to decide
            </span>
            <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
          </DrillLink>
        ) : null}
        {extrasOf ? (
          <KeepExtrasPrompt
            key={extrasOf.cycle.id}
            cycleId={extrasOf.cycle.id}
            question={extrasQuestion(project.recurrence, extrasOf.cycle.label)}
            titles={extrasOf.extras.map((item) => item.title)}
            from={itemList?.from ?? null}
          />
        ) : null}

        {chosen && (previous || next) ? (
          <CycleTabs chosen={chosen} previous={previous} next={next} href={cycleHref} />
        ) : chosen ? (
          // One month: its name, as tall as the tabs, so the page sits where the outline drew it.
          <p className="flex min-h-13 items-center text-sm font-medium" data-slot="cycle-single">
            <span className="break-words" data-slot="cycle-label">
              {chosen.label ?? "The project's deliverables"}
            </span>
          </p>
        ) : null}
        <NeedsDateSection rows={undated} />

        {chosen ? (
          <CycleItems
            cycleId={chosen.id}
            heading={
              <span className="flex min-w-0 flex-wrap items-center gap-x-2">
                <h2 id="cycle-items-title" className="text-group min-w-0 font-semibold break-words">
                  Deliverables
                </h2>
                {ring || stateChip ? (
                  <span className="flex items-center gap-2 md:hidden">
                    {ring}
                    {stateChip}
                  </span>
                ) : null}
                {meter?.complete && !cancelled ? (
                  <CycleCompleteMoment cycleId={chosen.id} words="All done" />
                ) : null}
              </span>
            }
            items={views}
            solidAllowed={!extrasOf}
            permissions={permissions}
            reading={reading}
            canAdd={canAdd}
            defaultStages={active.length}
            presets={presets}
            projectName={project.name}
            openItemId={items.some((item) => item.id === itemParam) ? (itemParam ?? null) : null}
            // Kickoff 9 R1: the last deliverable's "Mark done and complete project", for whoever
            // may complete the project (the Owner, the client's Admin). Client work, never money.
            completion={
              canComplete
                ? {
                    projectId: project.id,
                    projectName: project.name,
                    project: { recurrence: project.recurrence, state: project.state, held },
                    unfinished: unfinished.map((item) => ({ id: item.id, state: item.state })),
                  }
                : null
            }
          />
        ) : (
          <p className="text-muted-foreground border-border rounded-lg border border-dashed px-4 py-3 text-sm">
            No cycle yet. The current period&apos;s cycle starts once the client is Active.
          </p>
        )}

        <ListRows label="More about the project" slot="project-more">
          {/* 9.2: the Owner's alone. Its read arrives on its own; never in `loading.tsx`. */}
          {billing ? (
            <Suspense fallback={<FactRowSkeleton lead="none" />}>
              <BillingRow
                projectName={project.name}
                read={billing}
                today={today}
                closedMonths={closedMonths}
                held={project.heldAt !== null}
                parts={billingParts}
              />
            </Suspense>
          ) : null}
          <PanelRow
            slot="project-details-row"
            title="Details"
            fact={contactName ?? undefined}
            about={project.name}
          >
            <ProjectDetails
              facts={[
                ["Client contact", contactName],
                ["Repeats", RECURRENCE_LABELS[project.recurrence]],
                ["Delivery date", project.deliveryDate ? shortDate(project.deliveryDate) : null],
                ["Template", templateName],
              ]}
              notes={project.description}
            >
              <CustomFieldCells
                definitions={projectFields.filter(
                  (field) => describeValue(field, project.customFields[field.key]) !== null,
                )}
                values={project.customFields}
                cellClassName={DETAIL_CELL}
              />
            </ProjectDetails>
            {/* Archived fields that still hold a value stay apart, under the cells. */}
            <CustomFieldsView
              definitions={projectFields}
              values={project.customFields}
              archivedOnly
              className="mt-4"
            />
          </PanelRow>
        </ListRows>
      </div>
    </>
  );
}

/** A month tab: the segmented control's cell, 44 px, one line (§14.1). */
const CYCLE_TAB =
  "pressable text-muted-foreground focus-visible:ring-ring rounded-segment flex min-h-11 min-w-0 items-center justify-center px-2 text-sm font-medium outline-none focus-visible:ring-2";

/**
 * A neighbouring tab's label: the cycle's own, without the year it shares with the chosen one
 * ("September" beside "October 2026", as in the sample), so three tabs fit a 375 px phone.
 */
function tabLabel(label: string | null, chosenLabel: string | null): string {
  if (!label) return "Cycle";
  const year = /\s(\d{4})$/.exec(chosenLabel ?? "")?.[1];
  return year && label.endsWith(` ${year}`) ? label.slice(0, -5) : label;
}

/**
 * **The months as tabs** (owner 21 Oct 2026, kept 23 Dec): the previous, this and the next in one
 * segmented control, a view control (`?cycle=` replaces, never history, §14.2 d). A project with one
 * month just names it in their place.
 */
function CycleTabs({
  chosen,
  previous,
  next,
  href,
}: {
  chosen: { label: string | null };
  previous: { id: string; label: string | null } | undefined;
  next: { id: string; label: string | null } | undefined;
  href: (cycleId: string) => string;
}) {
  const other = (
    cycle: { id: string; label: string | null } | undefined,
    which: "Previous" | "Next",
  ) =>
    cycle ? (
      <ViewLink
        href={href(cycle.id)}
        scroll={false}
        aria-label={`${which}: ${cycle.label ?? "cycle"}`}
        className={CYCLE_TAB}
        data-slot="cycle-tab"
      >
        <span className="max-w-full truncate">{tabLabel(cycle.label, chosen.label)}</span>
      </ViewLink>
    ) : (
      <span aria-hidden className={CYCLE_TAB} />
    );
  return (
    <nav
      aria-label="Cycles"
      className="bg-muted soft:rounded-control soft:[--segment-bar:var(--control-radius)] grid grid-cols-3 gap-1 rounded-lg p-1"
      data-slot="cycle-switcher"
    >
      {other(previous, "Previous")}
      <span
        aria-current="page"
        className={cn(CYCLE_TAB, "bg-segment text-foreground shadow-raised")}
        data-slot="cycle-tab"
      >
        {/* The chosen tab opens nothing: its label wraps (the truncation rule). */}
        <span className="max-w-full text-center break-words" data-slot="cycle-label">
          {chosen.label ?? "The project's deliverables"}
        </span>
      </span>
      {other(next, "Next")}
    </nav>
  );
}

/** A Details cell: its small label over its value, as a client's About. */
const DETAIL_CELL = "flex min-w-0 flex-col gap-0.5";

/** The Details panel: only what is filled in, two to a line; the notes across both. */
function ProjectDetails({
  facts,
  notes,
  children,
}: {
  facts: readonly (readonly [string, string | null])[];
  notes: string | null;
  /** The project's own fields, as cells after these. */
  children: ReactNode;
}) {
  return (
    <dl data-slot="project-details" className="grid grid-cols-2 gap-x-4 gap-y-3">
      {facts
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label} className={DETAIL_CELL}>
            <dt className="text-muted-foreground text-xs">{label}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
      {children}
      {notes ? (
        <div className={`${DETAIL_CELL} col-span-2`}>
          <dt className="text-muted-foreground text-xs">Notes</dt>
          <dd className="break-words whitespace-pre-wrap">{notes}</dd>
        </div>
      ) : null}
    </dl>
  );
}
