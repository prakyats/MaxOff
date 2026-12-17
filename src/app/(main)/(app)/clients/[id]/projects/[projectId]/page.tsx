import { ChevronRightIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { cn } from "@/core/lib/utils";
import {
  CustomFieldCells,
  CustomFieldsView,
} from "@/core/custom-fields/components/custom-fields-view";
import { checkThenRead, startEarly } from "@/core/lib/start-early";
import { can } from "@/core/permissions";
import { formatIST, todayIST } from "@/core/time";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { DetailHeader } from "@/core/ui/composites/page-header";
import { OnHoldBadge, StatusBadge } from "@/core/ui/composites/status-badge";
import { ViewLink } from "@/core/ui/composites/view-link";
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
  lastChangeOf,
  listCyclesById,
  needsDate,
  listItems,
  listItemStages,
  listLastChanges,
  listResumeRows,
  listReviews,
  needsYouPills,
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
import { CycleItems } from "@/modules/client-work/components/cycle-items";
import { CycleProgress } from "@/modules/client-work/components/cycle-progress";
import { KeepExtrasPrompt } from "@/modules/client-work/components/keep-extras-prompt";
import { NeedsDateSection } from "@/modules/client-work/components/needs-date-section";
import { ProjectHoldBanner } from "@/modules/client-work/components/project-hold-banner";
import { ProjectActivityButton } from "@/modules/client-work/components/project-activity";
import { ProjectMenu } from "@/modules/client-work/components/project-menu";
import { RecordReadReceipt } from "@/modules/notifications-center";
import {
  BillingSection,
  BillingSkeleton,
  oneTimeStatusExpected,
  readClosedMonths,
  readProjectBilling,
} from "@/modules/revenue";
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
 * 26; amendments A, C and D; Q5–Q7), a drill-down from the client's Projects tab, and where every
 * client-work notification lands (`/clients/<client>/projects/<project>`, 7A mechanics (4)).
 * `projects.manage` on a visible client: the Owner, the client's Admin (another Admin's client is
 * a 404, Crew are sent to /forbidden). **First glance** answers "where is this cycle?": the repeat
 * and state, the cycle with its pager (a view control: `?cycle=` replaces, never history), its
 * progress ring (6b.11 (5): every stage ticked across its deliverables, the pace from the planned
 * dates, the 100% moment), an ended cycle's "decide N unfinished items", then the deliverables, open
 * ones first, with their one action (Mark done, which is the approval since D3). Everything else is
 * under ⋯ (details, default stages, item list, next cycle, complete / cancel / reopen), the
 * header's **Activity** (the project's history in a panel, paged; never inline) or one tap deeper
 * (the item sheet: its own stages, send back / reopen, its last change and history). **Money is only in the
 * Owner-only Billing section** (9.2, v2.1), read from `modules/revenue` and drawn last: its read
 * starts only once the viewer is known to hold `finance.view`, so an Admin's page has neither the
 * section nor its request (invariant 2; amendment C keeps every amount out of the Admin's page).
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
  ]); // v3.6 (owner, 3 Dec 2026): a retainer's cycle says its On hold and Closed, not achieved apart from
  // Remaining when the project is held or the cycle has a cancelled deliverable; known here without
  // the money read, so the Billing skeleton draws the same line.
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
  const [itemStages, reviews, origins, unfinished, projectFields, changes, resumeRows] =
    await Promise.all([
      listItemStages(itemIds),
      listReviews(itemIds),
      listCyclesById(originIds),
      unfinishedRead,
      fieldsRead,
      listLastChanges(itemIds),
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
  const activityContext = {
    names: people.names,
    items: Object.fromEntries(items.map((item) => [item.id, item.title])),
    stages: Object.fromEntries(stages.map((stage) => [stage.id, stage.name])),
  };
  const lastChanges = Object.fromEntries(
    changes.flatMap((entry) => {
      const change = lastChangeOf(entry, activityContext);
      return change ? [[entry.entityId, change] as const] : [];
    }),
  );
  const views = items.map((item) =>
    itemView(item, {
      today,
      names: people.names,
      ownerId: people.ownerId,
      stages: itemStages,
      lastChanges,
      reviews,
      cycleLabels: Object.fromEntries(origins.map((cycle) => [cycle.id, cycle.label])),
      cycleLabel: chosen?.label ?? null,
      recurrence: project.recurrence,
      held,
    }),
  );
  const ended = chosen ? cycleEnded(chosen, today) : false;
  // v3.16 "Dates first": the shown cycle's deliverables with no planned date, first above the list,
  // for whoever may edit the project (never while it is held).
  const undated =
    chosen && permissions.manage && !held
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
  // PP-client-2: a working one-time project with every deliverable done reads "Ready to complete".
  const stateChip = held ? (
    <OnHoldBadge />
  ) : working &&
    readyToComplete(
      project.recurrence,
      items.map((item) => item.state),
    ) ? (
    <StatusBadge status="ready" tone="attention" label="Ready to complete" />
  ) : (
    <StatusBadge status={project.state} label={PROJECT_STATE_LABELS[project.state]} />
  );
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
  const meta = [
    client.name,
    RECURRENCE_LABELS[project.recurrence],
    project.deliveryDate ? `Delivery ${shortDate(project.deliveryDate)}` : null,
  ].filter(Boolean);

  return (
    <>
      <Suspense fallback={null}>
        <RecordReadReceipt entity="projects" id={project.id} />
      </Suspense>
      <DetailHeader
        title={project.name}
        description={meta.join(" · ")}
        // FINAL 6: back · title · status chip (from md; a phone reads it on the glance line).
        status={stateChip}
        back={{ href: `/clients/${client.id}/projects`, label: client.name, from: PROJECT_ORIGINS }}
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
              schedule={
                chosen
                  ? scheduleText({ projectName: project.name, cycleLabel: chosen.label, items })
                  : null
              }
            />
          </>
        }
      />
      {/* One page grid (L1, the v1.8 sample (G)): every section shares the deliverables' width. */}
      <div className="flex min-w-0 flex-col gap-4" data-slot="project-page">
        <div className="flex min-w-0 flex-col gap-2" data-slot="project-glance">
          {/* A phone's glance line: the state and "client · repeat" (the header's from md). */}
          <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-sm md:hidden">
            {stateChip}
            <span>{meta.join(" · ")}</span>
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
              {project.state === "completed" ? "Completed" : "Cancelled"}: read-only.
              {project.cancelledReason ? ` ${project.cancelledReason}.` : ""}{" "}
              <span className="text-muted-foreground">
                {can(viewer.role, "projects.complete")
                  ? "Reopen it from ⋯ to change anything."
                  : "Only the Owner or the client's Admin can reopen it."}
              </span>
            </p>
          ) : null}
          {chosen && !previous && !next ? (
            // PP-project-1 / PP-phone-7: a single cycle is a plain month label; the switcher
            // shows only with two or more. It keeps the switcher's height (a 44 px tab inside its
            // 4 px frame, 52 px), so the page below sits where the loading screen drew it.
            <p className="flex min-h-13 items-center text-sm font-medium" data-slot="cycle-single">
              <span className="break-words" data-slot="cycle-label">
                {chosen.label ?? "The project's deliverables"}
              </span>
            </p>
          ) : chosen ? (
            // Months as tabs (the v1.8 sample, 08): the previous · this · the next cycle in one
            // segmented control. A view control: each tab replaces the address (`?cycle=`),
            // never adds history (§14.2).
            <nav
              aria-label="Cycles"
              className="bg-muted rounded-control grid grid-cols-3 gap-1 p-1"
              data-slot="cycle-switcher"
            >
              {previous ? (
                <ViewLink
                  href={cycleHref(previous.id)}
                  scroll={false}
                  aria-label={`Previous: ${previous.label ?? "cycle"}`}
                  className={CYCLE_TAB}
                  data-slot="cycle-tab"
                >
                  <span className="max-w-full truncate">
                    {tabLabel(previous.label, chosen.label)}
                  </span>
                </ViewLink>
              ) : (
                <span aria-hidden className={CYCLE_TAB} />
              )}
              <span
                aria-current="page"
                className={cn(CYCLE_TAB, "bg-background text-foreground shadow-raised")}
                data-slot="cycle-tab"
              >
                {/* The chosen tab opens nothing: its label wraps (the truncation rule). */}
                <span className="max-w-full text-center break-words" data-slot="cycle-label">
                  {chosen.label ?? "The project's deliverables"}
                </span>
              </span>
              {next ? (
                <ViewLink
                  href={cycleHref(next.id)}
                  scroll={false}
                  aria-label={`Next: ${next.label ?? "cycle"}`}
                  className={CYCLE_TAB}
                  data-slot="cycle-tab"
                >
                  <span className="max-w-full truncate">{tabLabel(next.label, chosen.label)}</span>
                </ViewLink>
              ) : (
                <span aria-hidden className={CYCLE_TAB} />
              )}
            </nav>
          ) : (
            <p className="text-muted-foreground border-border rounded-lg border border-dashed px-4 py-3 text-sm">
              No cycle yet. The current period&apos;s cycle starts once the client is Active.
            </p>
          )}
          {chosen ? (
            <CycleProgress
              cycleId={chosen.id}
              label={chosen.label}
              // A held project's clock is stopped: never "behind plan" (v1.9 W8).
              meter={held ? { ...cycleMeter(views, today), behind: 0 } : cycleMeter(views, today)}
              cancelledAt={project.state === "cancelled" ? project.cancelledAt : null}
              held={held}
              // Owner and Admin only (the page's roles); never Crew, who never see client work.
              needsYou={working && canManage && !held ? needsYouPills(views, today) : null}
            />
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
        </div>

        <NeedsDateSection rows={undated} />

        {chosen ? (
          <CycleItems
            cycleId={chosen.id}
            items={views}
            permissions={permissions}
            canAdd={working && !ended && client.state !== "inactive"}
            defaultStages={active.length}
            presets={presets}
            openItemId={items.some((item) => item.id === itemParam) ? (itemParam ?? null) : null}
            // The Keep-extras card's solid Yes owns the screen's one solid button while it shows.
            solidAllowed={!extrasOf}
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
        ) : null}

        {/* Details as the approved sample's full-width field grid (owner 2026-10-21): a cell a
            field, its small label over its value; the project fields follow in the same card. */}
        <section aria-labelledby="project-details" className="flex min-w-0 flex-col gap-2">
          <h2 id="project-details" className="text-sm font-medium">
            Details
          </h2>
          <div className="border-border bg-card shadow-raised overflow-hidden rounded-lg border text-sm">
            <dl
              data-slot="project-details-grid"
              // Each cell draws its right and bottom hairline; the grid sits a pixel past the card's
              // clipped edge, so only the lines between cells show, however the cells wrap.
              className="-mr-px -mb-px grid grid-cols-[repeat(auto-fit,minmax(min(11rem,100%),1fr))]"
            >
              <div className={DETAIL_CELL} data-slot="detail-contact">
                <dt className="text-muted-foreground text-xs">Client contact</dt>
                <dd className={cn("break-words", !contactName && "text-muted-foreground")}>
                  {contactName ?? "Not added"}
                </dd>
              </div>
              <div className={DETAIL_CELL}>
                <dt className="text-muted-foreground text-xs">Repeats</dt>
                <dd>{RECURRENCE_LABELS[project.recurrence]}</dd>
              </div>
              {project.deliveryDate ? (
                <div className={DETAIL_CELL}>
                  <dt className="text-muted-foreground text-xs">Delivery date</dt>
                  <dd className="tabular-nums">{shortDate(project.deliveryDate)}</dd>
                </div>
              ) : null}
              {/* A template the viewer may not read (RLS) leaves the cell out. */}
              {templateName || !project.templateId ? (
                <div className={DETAIL_CELL} data-slot="detail-template">
                  <dt className="text-muted-foreground text-xs">Template</dt>
                  <dd className={cn("break-words", !templateName && "text-muted-foreground")}>
                    {templateName ?? "Not added"}
                  </dd>
                </div>
              ) : null}
              <div className={DETAIL_CELL}>
                <dt className="text-muted-foreground text-xs">Notes</dt>
                <dd
                  className={cn(
                    "break-words whitespace-pre-wrap",
                    !project.description && "text-muted-foreground",
                  )}
                >
                  {project.description ?? "Not added"}
                </dd>
              </div>
              {/* PP-project-2: the project's fields flow into the same cells. */}
              <CustomFieldCells
                definitions={projectFields}
                values={project.customFields}
                cellClassName={DETAIL_CELL}
              />
            </dl>
            {/* Archived fields that still hold a value stay apart, under the grid. */}
            <CustomFieldsView
              definitions={projectFields}
              values={project.customFields}
              archivedOnly
              className="border-border border-t px-4 py-3"
            />
          </div>
        </section>

        {/* Billing (9.2): the Owner's alone, and the page's last section, so it only grows
            downward when its read arrives behind its own skeleton. Never in `loading.tsx`. */}
        {billing ? (
          <Suspense
            fallback={
              <BillingSkeleton
                retainer={project.recurrence !== "one_time"}
                // A one-time project's Billed row needs its one cycle (v2.5); a retainer's figures,
                // Billed, Adjust and planned list need a cycle in view.
                cycle={project.recurrence === "one_time" ? ordered.length > 0 : chosen !== null}
                completed={project.recurrence === "one_time" && project.state === "completed"}
                parts={billingParts}
                status={
                  project.recurrence === "one_time" &&
                  oneTimeStatusExpected({
                    working,
                    deliveryDate: project.deliveryDate,
                    today,
                    itemStates: items.map((item) => item.state),
                  })
                }
              />
            }
          >
            <BillingSection
              read={billing}
              today={today}
              closedMonths={closedMonths}
              held={project.heldAt !== null}
              parts={billingParts}
            />
          </Suspense>
        ) : null}
      </div>
    </>
  );
}

/** A Details cell: its small label over its value (the approved field grid). */
const DETAIL_CELL = "border-border flex min-w-0 flex-col gap-0.5 border-r border-b px-4 py-3";

/** A month tab: the segmented control's cell, 44 px, one line (§14.1). */
const CYCLE_TAB =
  "pressable text-muted-foreground focus-visible:ring-ring rounded-control flex min-h-11 min-w-0 items-center justify-center px-2 text-sm font-medium outline-none focus-visible:ring-2";

/**
 * A neighbouring tab's label: the cycle's own, without the year it shares with the chosen one
 * ("September" beside "October 2026", as in the sample), so three tabs fit a 375 px phone.
 */
function tabLabel(label: string | null, chosenLabel: string | null): string {
  if (!label) return "Cycle";
  const year = /\s(\d{4})$/.exec(chosenLabel ?? "")?.[1];
  return year && label.endsWith(` ${year}`) ? label.slice(0, -5) : label;
}
