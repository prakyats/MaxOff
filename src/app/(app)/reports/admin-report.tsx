import type { CurrentMember } from "@/core/auth/server";
import { formatIST, istDayStart, systemClock, todayIST } from "@/core/time";
import { PageHeader } from "@/core/ui/composites/page-header";
import {
  ackLagHours,
  boardByAdmin,
  clippedWords,
  clockWords,
  comparedPeriod,
  CUSTOM_MAX_DAYS,
  DeliverablesSit,
  getMyAdminFacts,
  handedInOnTime,
  higherIsBetterWords,
  hoursWords,
  listMyClientRows,
  LOAD_GROUPS,
  loadThisWeek,
  LoadThisWeek,
  lowerIsBetterWords,
  MyClientsCard,
  onTimeTrendWords,
  oldestStuckClient,
  overdueByOwner,
  overdueNamesWords,
  percentWords,
  PeriodControls,
  type Period,
  previousPeriod,
  reworkShare,
  shortHours,
  sumBoard,
  TaskTiles,
} from "@/modules/reports";
import { listItemRows, listItemStages, sitLongest } from "@/modules/client-work";
import { getSettings, listHolidays } from "@/modules/settings";
import { activeAssignees, listKpiFacts } from "@/modules/tasks";

import { readDirectory, readOpenTasks } from "../tasks/reads";
import { readClientProgress } from "../today/reads";

import { ADMIN_REPORT_DESCRIPTION } from "./copy";
import { CustomRange } from "./custom-range";
import {
  ADMIN_COLUMN_CLASS,
  ADMIN_GRID_CLASS,
  adminPeriodName,
  tasksVersusWords,
} from "./admin-layout";

/**
 * The Admin's Reports (v3.14, locked 3 Dec 2026, page 13; `reports.scoped`): work on the Admin's
 * own scope only. "Your clients" is the card the Owner sees for this Admin on By Admin (one
 * picture for both sides of the conversation), counted by the same rules on the clients this
 * Admin runs (`report_my_client_board`, `report_my_admin_facts`); then where those deliverables
 * sit by next stage, the tasks the Admin sees against the same point last period, and who is
 * loaded this week. Never money, attendance, leave or another Admin's clients.
 */
export async function AdminReport({ period }: { viewer: CurrentMember; period: Period }) {
  const today = todayIST();
  // Owner, 10 Dec 2026 ("working days everywhere"): while a month runs, the period before is its
  // same point in working days, as the Owner's By Admin compares (`comparedPeriod`, reports
  // parity), so the Admin's card and the Owner's card for that Admin read one picture. The
  // business calendar is two small reads, only while the period runs.
  const running = today >= period.from && today <= period.to;
  const calendar = running
    ? await Promise.all([getSettings(), listHolidays()]).then(([settings, holidays]) => ({
        weeklyOffDays: settings.weeklyOffDays,
        holidays: holidays.map((holiday) => holiday.date),
      }))
    : null;
  const before = calendar ? comparedPeriod(period, today, calendar).before : previousPeriod(period);
  const [rows, facts, kpi, open, directory, current, openItems] = await Promise.all([
    listMyClientRows(period.from, period.to, before.from, before.to),
    getMyAdminFacts(period.from, period.to, before.from, before.to),
    listKpiFacts(before.from, period.to),
    readOpenTasks(),
    readDirectory(),
    readClientProgress(today),
    listItemRows({ states: ["open"] }),
  ]);
  // The tiles compare with the same window.
  const same = { from: before.from, to: before.to };
  const now = systemClock();
  const people = new Map(directory.map((member) => [member.id, member]));
  const nameOf = (id: string) => people.get(id)?.fullName ?? "Someone";

  // Your clients: the By Admin card's group, from the Admin's own rows.
  const totals = sumBoard(rows);
  const group = boardByAdmin(rows, () => "", null)[0];
  const status = group?.status ?? "on-track";
  const daysLeft =
    today >= period.from && today <= period.to
      ? Math.max(0, facts.workingDays - facts.workingDaysGone)
      : null;
  const share =
    facts.workingDays > 0 ? Math.round((facts.workingDaysGone / facts.workingDays) * 100) : 100;
  const versus = formatIST(istDayStart(before.from), period.kind === "month" ? "MMM" : "d MMM");
  const oldest = oldestStuckClient(rows);

  // Where the deliverables sit: the open items of the current cycles, by next stage.
  const currentIds = new Set(current.map((cycle) => cycle.id));
  const waiting = openItems.filter((item) => currentIds.has(item.cycleId));
  const stages = await listItemStages(waiting.map((item) => item.id));
  const sits = sitLongest({ items: waiting, stages, cycles: current, now });

  // Tasks you can see, against the same point last period.
  const openTasks = open.map((row) => ({
    id: row.id,
    state: row.state,
    dueAt: row.dueAt,
    primaryOwnerId: row.primaryOwnerId,
    assigneeIds: activeAssignees(row.assignees).map((a) => a.memberId),
    heldAt: row.heldAt ?? null,
  }));
  const reworkNow = reworkShare(kpi, period);
  const reworkBefore = reworkShare(kpi, same);
  const ackNow = ackLagHours(kpi, period);
  const ackBefore = ackLagHours(kpi, same);
  const onTimeNow = handedInOnTime(kpi, period);
  const onTimeBefore = handedInOnTime(kpi, same);
  const overdue = overdueByOwner(openTasks, now, nameOf);
  const pct = (value: number) => `${value}%`;

  // Who is loaded this week.
  const load = loadThisWeek(
    openTasks,
    today,
    now,
    (id) => people.get(id)?.engagement ?? "permanent",
    nameOf,
  );

  return (
    <>
      <PageHeader title="Reports" description={ADMIN_REPORT_DESCRIPTION} />
      <PeriodControls period={period} today={today} />
      {period.kind === "custom" ? (
        <div className="mb-4">
          <CustomRange
            from={period.from}
            to={period.to}
            today={today}
            note={clippedWords(period, CUSTOM_MAX_DAYS)}
          />
        </div>
      ) : null}
      <div className={ADMIN_GRID_CLASS} data-slot="admin-reports">
        <div className={ADMIN_COLUMN_CLASS}>
          <MyClientsCard
            periodName={adminPeriodName(period, today)}
            rows={rows}
            totals={totals}
            status={status}
            facts={facts}
            share={share}
            daysLeft={daysLeft}
            clockWords={clockWords(period, today)}
            today={today}
            stuckLink={
              oldest ? { href: `/clients/${oldest.clientId}`, page: oldest.clientName } : null
            }
            approveNote={lowerIsBetterWords(
              facts.approveMedianHours,
              facts.prevApproveMedianHours,
              shortHours,
            )}
            onTimeNote={onTimeTrendWords(totals, versus)}
          />
          <DeliverablesSit
            rows={sits.map((sit) => ({
              stage: sit.stage,
              count: sit.count,
              longestDays: sit.longestDays,
            }))}
          />
        </div>
        <div className={ADMIN_COLUMN_CLASS}>
          <TaskTiles
            versus={tasksVersusWords(period, before, today)}
            tiles={[
              {
                slot: "admin-tile-rework",
                label: "Rework",
                value: percentWords(reworkNow),
                note:
                  lowerIsBetterWords(reworkNow, reworkBefore, pct) ??
                  (reworkNow === null ? "Nothing handed in" : "Sent back, of hand-ins"),
              },
              {
                slot: "admin-tile-ack",
                label: "Acknowledgement lag",
                value: ackNow === null ? "—" : hoursWords(ackNow),
                note: lowerIsBetterWords(ackNow, ackBefore, hoursWords) ?? "No tasks noted",
              },
              {
                slot: "admin-tile-overdue",
                label: "Overdue now",
                value: String(overdue.total),
                note: overdueNamesWords(overdue.people),
                bad: overdue.total > 0,
                href: "/tasks/all?overdue=overdue",
              },
              {
                slot: "admin-tile-on-time",
                label: "Handed in on time",
                value: percentWords(onTimeNow),
                note: higherIsBetterWords(onTimeNow, onTimeBefore, pct) ?? "Nothing handed in",
              },
            ]}
          />
          <LoadThisWeek
            groups={LOAD_GROUPS.map(({ engagement, label }) => ({
              label,
              people: load[engagement].map((row) => ({
                memberId: row.memberId,
                name: nameOf(row.memberId),
                open: row.open,
                overdue: row.overdue,
              })),
            }))}
          />
        </div>
      </div>
    </>
  );
}
