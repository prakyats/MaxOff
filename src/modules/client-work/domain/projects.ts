import type { ISODate } from "@/core/time";

import { progressOf, shortDate } from "./items";
import { cycleMeter, type CycleMeter, type MeterItem } from "./progress";
import {
  PROJECT_STATE_LABELS,
  RECURRENCE_LABELS,
  type ClientWorkSummary,
  type Cycle,
  type ItemState,
  type Project,
} from "./types";

/**
 * A client's projects (7.3; PRODUCT §4.5, kickoff 7 decisions 18, 26; one line each since the calm
 * Clients, 23 Dec 2026): how each repeats, its delivery date and the current cycle's meter; working
 * projects first, finished ones after. Pure, unit-tested.
 */

export type ProjectSummary = {
  id: string;
  name: string;
  state: Project["state"];
  stateLabel: string;
  /** "Monthly", "Weekly", "One-time". */
  repeats: string;
  /** A one-time project's delivery date, "20 Oct"; null for the others, or with none yet. */
  delivery: string | null;
  /**
   * The current cycle's meter (6b.11 (5)): the row's "1/5" and its bar; null when the cycle has
   * nothing to count, or there is no cycle now.
   */
  meter: CycleMeter | null;
  finished: boolean;
  /**
   * PP-client-2: a working one-time project whose deliverables are all done (none open, none
   * waiting), so Complete would go through (WORKFLOWS §5 item 14): it reads "Ready to complete".
   * Never a repeating one: its next cycle comes on its own, and completing it is a choice.
   */
  readyToComplete: boolean;
  /**
   * v2.0 X1: a working project on hold (ADR-0016). Its row reads the amber **On hold** in place
   * of its state, so whoever opens the client sees it at once (the owner's walk, 2026-11-04).
   */
  held: boolean;
};

/**
 * A project's one fact on its client's page (the calm Clients, owner 23 Dec 2026): the Owner reads a
 * one-time project's delivery date, an Admin (`how`) also how it repeats ("Monthly", "One-time · 3
 * Jan"); both, when its current month or week has nothing in it, that nothing is planned, and how many
 * are still open from another one (`elsewhere`; the Owner's audit, 19 Dec 2026). How far it is stands
 * beside it as its bar, and what is wrong as a dot and words (`projectAlert`).
 */
export function projectFact(
  project: ProjectSummary,
  how: boolean,
  elsewhere = 0,
): string | undefined {
  if (project.finished) return project.stateLabel;
  const quiet = !project.held && !project.readyToComplete;
  const parts = [
    how ? project.repeats : null,
    project.delivery,
    quiet && project.meter === null ? "Nothing planned" : null,
    quiet && project.meter === null && elsewhere > 0
      ? `${elsewhere} open from another ${project.repeats === RECURRENCE_LABELS.weekly ? "week" : "month"}`
      : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

/** What a working project says is up, a dot and words: on hold, or every deliverable done. */
export function projectAlert(project: ProjectSummary): { label: string; tone: "attention" } | null {
  if (project.held) return { label: "On hold", tone: "attention" };
  if (project.readyToComplete) return { label: "Ready to complete", tone: "attention" };
  return null;
}

/**
 * A working project's current cycle with its items' states (the data layer's `listCurrentCycles`:
 * open or in-progress projects, the period covering today, or a one-time cycle).
 */
export type CurrentCycleStates = Pick<Cycle, "id" | "projectId" | "label"> & {
  clientId: string;
  states: readonly ItemState[];
  /** The items with their dates and ticks (`listCurrentCycleMeters`), for the meter. */
  items?: readonly MeterItem[];
  /** Each item's planned date in `states`' order (`listCurrentCycles`), for a client's Due. */
  plannedDates?: readonly (string | null)[];
};

export function projectSummaries(
  projects: readonly Project[],
  current: readonly CurrentCycleStates[],
): ProjectSummary[] {
  const cycleOf = new Map(current.map((cycle) => [cycle.projectId, cycle]));
  const summaries = projects.map((project) => {
    const finished = project.state === "completed" || project.state === "cancelled";
    const cycle = finished ? undefined : cycleOf.get(project.id);
    return {
      id: project.id,
      name: project.name,
      state: project.state,
      stateLabel: PROJECT_STATE_LABELS[project.state],
      repeats: RECURRENCE_LABELS[project.recurrence],
      delivery:
        project.recurrence === "one_time" && project.deliveryDate
          ? shortDate(project.deliveryDate)
          : null,
      meter: meterOf(cycle),
      finished,
      readyToComplete: !finished && readyToComplete(project.recurrence, cycle?.states ?? []),
      held: !finished && project.heldAt !== null,
    };
  });
  return summaries.sort(
    (a, b) => Number(a.finished) - Number(b.finished) || a.name.localeCompare(b.name),
  );
}

/**
 * Whether a working project reads "Ready to complete" (PP-client-2) from its cycle's deliverable
 * states: one-time only, at least one done and none open or waiting (`project_complete` refuses
 * while any is open or done, WORKFLOWS §5 item 14; a one-time project has the one cycle).
 */
export function readyToComplete(
  recurrence: Project["recurrence"],
  states: readonly ItemState[],
): boolean {
  if (recurrence !== "one_time") return false;
  const done = states.some((state) => state === "approved");
  return done && !states.some((state) => state === "open" || state === "done");
}

/** What the two rules below read of a project: its repeat, its state and whether it is on hold. */
export type CompletableProject = Pick<Project, "recurrence" | "state"> & { held: boolean };

/**
 * Kickoff 9 R1 (v2.1; WORKFLOWS §6 "One-time projects"): whether marking `itemId` done would leave
 * a **one-time** project with nothing open, so its Mark done offers "Mark done and complete
 * project" (`item_mark_done_and_complete`). True only when the project is working (open or in
 * progress) and not on hold, the deliverable itself is open, and no other deliverable of the
 * project is open or waiting (`done`): every other one is done, closed or carried, which
 * `project_complete` accepts. `items` are the project's deliverables (its unfinished ones are
 * enough). Never a repeating project: completing that is a choice, never a last step.
 */
export function isLastOpenOfOneTime(
  project: CompletableProject,
  itemId: string,
  items: readonly { id: string; state: ItemState }[],
): boolean {
  if (project.recurrence !== "one_time" || project.held) return false;
  if (project.state !== "open" && project.state !== "in_progress") return false;
  if (!items.some((item) => item.id === itemId && item.state === "open")) return false;
  return !items.some(
    (item) => item.id !== itemId && (item.state === "open" || item.state === "done"),
  );
}

/**
 * A one-time project that reads "Ready to complete" right after a Mark done that did not complete
 * it ("Mark done only", Today, a bulk tick): what the "All deliverables done" toast needs, and
 * nothing else (never an amount).
 */
export type ReadyProject = { id: string; name: string; href: string };

/** The projects among `projects` that now read "Ready to complete", as the toast's rows. */
export function readyProjects(
  projects: readonly (CompletableProject & {
    id: string;
    clientId: string;
    name: string;
    states: readonly ItemState[];
  })[],
): ReadyProject[] {
  return projects
    .filter(
      (project) =>
        !project.held &&
        (project.state === "open" || project.state === "in_progress") &&
        readyToComplete(project.recurrence, project.states),
    )
    .map((project) => ({
      id: project.id,
      name: project.name,
      href: `/clients/${project.clientId}/projects/${project.id}`,
    }));
}

function meterOf(cycle: CurrentCycleStates | undefined): CycleMeter | null {
  if (!cycle?.items) return null;
  const meter = cycleMeter(cycle.items);
  return meter.units > 0 ? meter : null;
}

/**
 * Each client's current cycles, added up (the Admin's Today "My clients", kickoff 6 decision 9 /
 * kickoff 7: "cycle progress joins its counts"): the working projects' running cycles.
 */
export function progressByClient(
  current: readonly CurrentCycleStates[],
): Map<string, ReturnType<typeof progressOf>> {
  const result = new Map<string, ReturnType<typeof progressOf>>();
  for (const cycle of current) {
    const progress = progressOf(cycle.states.map((state) => ({ state })));
    const sum = result.get(cycle.clientId) ?? { total: 0, done: 0, closed: 0 };
    result.set(cycle.clientId, {
      total: sum.total + progress.total,
      done: sum.done + progress.done,
      closed: sum.closed + progress.closed,
    });
  }
  return result;
}

/**
 * An Admin's quiet line beside a client (N4, UX review 2026-10-21; the calm Clients, 23 Dec 2026; never
 * money, invariant 2): "7 open · 1 of 6 done", null when the client has nothing now. Open is every open
 * deliverable of its running projects in any cycle (`openItems`, v4.7.2), as the project's unfinished
 * count; done and total are this cycle's. Without `openItems`, the current cycles' total − done: `total`
 * already leaves out the cancelled ones (the Owner's audit, 19 Dec 2026: subtracting `closed` too
 * counted them twice).
 */
export function clientWorkLine(
  progress: (ReturnType<typeof progressOf> & { openItems?: number }) | undefined,
): string | null {
  if (!progress) return null;
  const open = progress.openItems ?? progress.total - progress.done;
  if (progress.total === 0) return open > 0 ? `${open} open` : null;
  return `${open} open · ${progress.done} of ${progress.total} done`;
}

/** "Deliverables 9/12 done" (amendment D3; 6b wording), or null when the client has none now. */
export function clientProgressLine(
  progress: ReturnType<typeof progressOf> | undefined,
): string | null {
  if (!progress || progress.total === 0) return null;
  return `Deliverables ${progress.done}/${progress.total} done`;
}

/** A client's open deliverables by date (PP-admin-10): how many are late, and the next one due. */
export type ClientDue = { late: number; next: ISODate | null };

/**
 * Each client's Due across its running cycles (PP-admin-10, the Clients list's column): the open
 * deliverables past their planned date (IST, as `isOverdue`), and the earliest planned date from
 * today on. A client with nothing open and dated is left out.
 */
export function dueByClient(
  current: readonly CurrentCycleStates[],
  today: ISODate,
): Map<string, ClientDue> {
  const due = new Map<string, ClientDue>();
  for (const cycle of current) {
    cycle.states.forEach((state, index) => {
      const planned = cycle.plannedDates?.[index] ?? null;
      if (state !== "open" || planned === null) return;
      const sum = due.get(cycle.clientId) ?? { late: 0, next: null };
      if (planned < today) sum.late += 1;
      else if (sum.next === null || planned < sum.next) sum.next = planned;
      due.set(cycle.clientId, sum);
    });
  }
  return due;
}

/**
 * A client's Due from its summed open deliverables (`client_work_counts()`, the Clients list): late
 * is every open item `app.deliverable_status` calls overdue in any cycle (an undated item takes its
 * cycle's end as its date, the Overview's and the reports' rule, v4.7.2), next the earliest such date
 * from today on; null when nothing open is late or due.
 */
export function clientDueOf(summary: Pick<ClientWorkSummary, "late" | "next">): ClientDue | null {
  if (summary.late === 0 && summary.next === null) return null;
  return { late: summary.late, next: summary.next };
}
