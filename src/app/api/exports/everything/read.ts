import "server-only";

import { z } from "zod";

import { listActivitySince } from "@/core/activity/server";
import { AppError } from "@/core/errors";
import { formatRupees } from "@/core/lib/rupees";
import { can } from "@/core/permissions";
import { assertPermission } from "@/core/permissions/server";
import { addISTDays, formatIST, istDayStart, systemClock, todayIST, toISTDate } from "@/core/time";
import {
  getMonthSummary,
  listEarlyLeaveRequests,
  listPendingDays,
  pendingSince,
  pendingWas,
  splitAsks,
  listPendingNotes,
  monthOf as attendanceMonthOf,
} from "@/modules/attendance";
import { listApprovedUnpaid, listPendingClaims } from "@/modules/expenses";
import {
  buildEverything,
  CHANGES_DAYS,
  type EverythingInput,
  exportFileName,
  getExportState,
  recordExport,
  SECTIONS,
  type TaskLine,
  type WaitingItem,
} from "@/modules/exports";
import { listPendingRequests } from "@/modules/leave";
import {
  getLandingWork,
  listClientBoard,
  listWorkStuck,
  monthOf,
  previewEodReport,
  previousPeriod,
} from "@/modules/reports";
import { readTodayRevenue } from "@/modules/revenue";
import { isOverdue, listOpenTaskRows, listTasksAtBothSteps } from "@/modules/tasks";
import { listDirectory } from "@/modules/team";

/** What the export card receives: the text and its facts. Never stored anywhere. */
export type EverythingExport = { text: string; fileName: string; bytes: number; asOf: string };

const inputSchema = z.object({ mode: z.enum(["full", "since_last"]) });

const TASK_STATE_WORDS: Record<string, string> = {
  todo: "To do",
  in_progress: "In progress",
  submitted: "Handed in",
  admin_approved: "Waiting for the Owner",
  changes_requested: "Changes requested",
};

/**
 * "Everything, for your AI assistant" (master export, advisor-approved plan 3 Dec 2026): built
 * **on the tap**, never with the page. `reports.all` (the Owner); revenue only with `finance.view`.
 * Every section is read by the SAME function its screen uses, so the numbers match; the reads run
 * in three waves of at most six. The text is built in memory and returned to the Owner's browser
 * only, and **nothing is recorded for a build**: what the Owner then does with it is recorded by
 * `recordEverything` (ADR-0007 amendment 2026-12-03; advisor review 3 Dec).
 */
export async function readEverything(input: unknown): Promise<EverythingExport> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) throw new AppError("VALIDATION");
  const owner = await assertPermission("reports.all");
  const { mode } = parsed.data;
  const now = systemClock();
  const asOf = now.toISOString();
  const today = todayIST();
  const period = monthOf(today);
  const before = previousPeriod(period);

  // Wave 1: today, the export's own state, and what waits on attendance and leave.
  const [eod, state, days, asks, notes, leave] = await Promise.all([
    previewEodReport(today),
    getExportState(),
    listPendingDays(),
    listEarlyLeaveRequests(),
    listPendingNotes(),
    listPendingRequests(),
  ]);
  const since =
    mode === "since_last" && state.lastAt
      ? state.lastAt
      : istDayStart(addISTDays(today, -CHANGES_DAYS)).toISOString();
  // Wave 2: claims and tasks waiting, the open tasks, the directory, the client board, the counts.
  const [claims, toDecide, openTasks, members, board, work] = await Promise.all([
    listPendingClaims(),
    listTasksAtBothSteps(owner.id),
    listOpenTaskRows(),
    listDirectory(),
    listClientBoard(period.from, period.to, before.from, before.to),
    getLandingWork(),
  ]);
  // Wave 3: the month, money (the Owner's own reads), the stuck list and the changes.
  const [summaries, unpaid, revenue, stuck, changes] = await Promise.all([
    getMonthSummary(attendanceMonthOf(today), undefined, { hours: true }),
    can(owner.role, "expenses.decide") ? listApprovedUnpaid() : Promise.resolve([]),
    can(owner.role, "finance.view") ? readTodayRevenue() : Promise.resolve(null),
    listWorkStuck(period.from, period.to),
    listActivitySince(since),
  ]);

  const names = new Map(members.map((member) => [member.id, member.fullName]));
  const nameOf = (id: string | null) => (id ? (names.get(id) ?? "Someone") : "MaxOff");
  const tomorrow = addISTDays(today, 1);

  const attendance = splitAsks(days, asks);
  const waiting: WaitingItem[] = [
    ...attendance.days.map((day) => ({
      kind: "day" as const,
      who: day.memberName,
      what: `${formatIST(istDayStart(day.workDate), "EEE d MMM")}${day.decided && day.finalStatus ? ` · ${pendingWas(day).value.toLowerCase()}` : day.proposedBySystem ? " · absence proposed" : ""}${day.asked ? ` · leaving early: ${day.asked.reason}` : ""}`,
      since: pendingSince(day),
    })),
    ...attendance.waiting.map((request) => ({
      kind: "early_leave" as const,
      who: request.memberName,
      what: request.reason,
      since: request.requestedAt,
    })),
    ...notes.map((note) => ({
      kind: "extra_work" as const,
      who: note.memberName,
      what: note.note,
      since: note.createdAt,
    })),
    ...leave.map((request) => ({
      kind: "leave" as const,
      who: request.memberName,
      what: `${request.type} ${request.startDate}${request.endDate === request.startDate ? "" : ` to ${request.endDate}`}`,
      since: request.createdAt,
    })),
    ...claims.map((claim) => ({
      kind: "claim" as const,
      who: claim.memberName,
      what: `${claim.categoryName} · ${formatRupees(claim.amount)}`,
      since: claim.createdAt,
    })),
    // Every task the Owner decides (the Approvals page's two lists, the badge's count).
    ...[...toDecide.final, ...toDecide.check].map((task) => ({
      kind: "task" as const,
      who: nameOf(task.row.primaryOwnerId),
      what: task.row.title,
      since: task.adminApprovedAt ?? task.row.submittedAt ?? task.row.createdAt,
    })),
  ];

  const tasks: TaskLine[] = openTasks.map((row) => ({
    title: row.title,
    owner: nameOf(row.primaryOwnerId),
    dueAt: row.dueAt,
    overdue: isOverdue(row, now),
    held: Boolean(row.heldAt),
    state: TASK_STATE_WORDS[row.state] ?? row.state,
    client: null,
  }));

  const counts = eod.attendance.counts;
  const strip = eod.strip;
  const everything: EverythingInput = {
    asOf,
    mode,
    since: state.lastAt,
    today: {
      isDayOff: eod.day_off.holiday ?? (eod.day_off.weekly_off ? "weekly off" : null),
      started: counts.in ?? counts.present,
      present: counts.present,
      onLeave: counts.on_leave,
      absent: counts.absent,
      waiting: counts.waiting,
      notStarted: counts.not_started,
      late: counts.late,
      leftEarly: counts.left_early,
      overtime: counts.overtime,
      tasksCompleted: strip?.tasks_completed ?? eod.tasks.completed.count,
      deliverablesDone: strip?.deliverables_done ?? 0,
      overdueNow: strip?.overdue_now ?? 0,
    },
    waiting,
    tasks,
    dueTomorrow: openTasks.filter((row) => toISTDate(row.dueAt) === tomorrow).length,
    clients: board.map((client) => ({
      name: client.clientName,
      admin: client.adminId ? nameOf(client.adminId) : null,
      planned: client.planned,
      done: client.done,
      overdue: client.overdue,
      overdueFromEarlier: client.overdueOutside,
      noDate: client.noDate,
      onHold: client.held,
    })),
    stuck: stuck.stuck.map((item) => ({
      client: item.clientName,
      project: item.projectName,
      item: item.itemTitle,
      stage: item.stageName,
      days: item.waitingDays,
      admin: item.adminName,
    })),
    stuckTotal: work.total,
    unplannedClients: work.unplanned,
    workingDays: { month: work.workingDays, soFar: work.workingDaysSoFar },
    team: summaries.map((person) => ({
      name: person.fullName,
      worked: person.daysWorked,
      leave: person.leaveDays,
      absent: person.absentDays,
      notDecided: person.pendingDays,
      late: person.hours?.lateDays ?? 0,
      overtimeNotes: person.overtimeNotes,
      compEarned: person.creditsGranted,
    })),
    expenses: unpaid.map((claim) => ({
      name: nameOf(claim.memberId),
      amount: claim.amount,
      date: claim.expenseDate,
    })),
    revenue: revenue && {
      month: revenue.month,
      potential: revenue.potential,
      achieved: revenue.achieved,
      remaining: revenue.remaining,
      onHold: revenue.onHold,
      closedNotAchieved: revenue.closedNotAchieved,
      notPriced: revenue.notPriced,
    },
    tomorrow: {
      date: eod.tomorrow.date,
      events: eod.tomorrow.events.map((event) => ({
        title: event.title,
        startAt: event.start_at,
        endAt: event.end_at,
        location: event.location,
        people: event.people,
      })),
    },
    changesCapped: changes.capped,
    changes: changes.facts.map((change) => ({
      at: change.at,
      actor: change.actorId ? nameOf(change.actorId) : null,
      entity: change.entity,
      action: change.action,
    })),
  };

  const text = buildEverything(everything);
  return {
    text,
    fileName: exportFileName(asOf),
    bytes: new TextEncoder().encode(text).length,
    asOf,
  };
}

const recordSchema = z.object({
  mode: z.enum(["full", "since_last"]),
  action: z.enum(["copy", "share", "download"]),
  bytes: z.number().int().min(0).max(50_000_000),
});

/**
 * What the Owner did with the built text (advisor review 3 Dec): one audit row per Copy for AI,
 * Share to… or Download .md, never for the build. Its time is "Last: …" and the start of the next
 * "Since my last export". `reports.all`; the section names say whether revenue was in it.
 */
export async function recordEverything(input: unknown): Promise<{ at: string }> {
  const parsed = recordSchema.safeParse(input);
  if (!parsed.success) throw new AppError("VALIDATION");
  const owner = await assertPermission("reports.all");
  const at = await recordExport({
    ...parsed.data,
    sections: can(owner.role, "finance.view")
      ? SECTIONS
      : SECTIONS.filter((name) => name !== "revenue"),
  });
  return { at };
}
