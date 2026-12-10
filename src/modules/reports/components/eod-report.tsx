import { CalendarDaysIcon, CheckCheckIcon, ChevronRightIcon, PalmtreeIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { CARD_ROW_TITLE, CARD_ROW_TRAILING } from "@/core/ui/composites/row-metrics";
import { attendanceStatus, StatusDot } from "@/core/ui/composites/status-badge";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import {
  DashSection,
  DashSectionHeadingSkeleton,
  LinkRow,
  QuietText,
  RowList,
} from "@/modules/dashboards";

import {
  adminRowLine,
  approvalDetail,
  attendanceRow,
  decisionLines,
  type EodClientAdmin,
  type EodPace,
  type EodReport,
  type EodTaskGroup,
  eodStrip,
  CLIENT_WORK_GROUPS,
  clientAdminName,
  clientItemDetail,
  eventDetail,
  groupCount,
  isQuietDay,
  personDetail,
  personStatus,
  PACE_WORDS,
  taskDetail,
  tasksRow,
} from "../domain/eod";

/** Reports → Client work, By Admin (v3.0): the home of "how is each Admin doing". */
const BY_ADMIN_HREF = "/reports/client-work?view=admin";

/**
 * The end-of-day report as a screen (6.5; PRODUCT §4.7, WORKFLOWS §8a): the day off line,
 * attendance (the counts line, then each employee's row: status, times, flags), the decisions made
 * that day, the tasks (completed, handed in, overdue with the late reason, cancelled, created;
 * freelancers counted apart), approvals per approver and step, and tomorrow's events. The same
 * component for the live view and a saved row. Server components only; a task row is a
 * drill-down into its task, a person's row into their history. No money anywhere.
 */

const TASK_GROUPS: {
  key: keyof EodReport["tasks"];
  title: string;
  slot: string;
}[] = [
  { key: "completed", title: "Completed", slot: "eod-completed" },
  { key: "handed_in", title: "Handed in, waiting for you", slot: "eod-handed-in" },
  { key: "overdue", title: "Overdue", slot: "eod-overdue" },
  { key: "cancelled", title: "Cancelled", slot: "eod-cancelled" },
  { key: "created", title: "Created", slot: "eod-created" },
];

function Line({ slot, icon, children }: { slot: string; icon: ReactNode; children: ReactNode }) {
  return (
    <p data-slot={slot} className="flex items-start gap-2 text-sm">
      <span className="text-muted-foreground mt-0.5 shrink-0">{icon}</span>
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}

function TaskGroupRows({
  group,
  value,
}: {
  group: (typeof TASK_GROUPS)[number];
  value: EodTaskGroup;
}) {
  if (value.count === 0) return null;
  return (
    <DashSection title={group.title} slot={group.slot}>
      <p className="text-muted-foreground -mt-1 text-xs">{groupCount(value)}</p>
      <RowList label={group.title} slot={`${group.slot}-rows`}>
        {value.items.map((item) => (
          <LinkRow
            key={item.id}
            href={`/tasks/${item.id}`}
            slot="eod-task"
            title={item.title}
            detail={taskDetail(group.key, item)}
          />
        ))}
      </RowList>
      {value.more > 0 ? (
        <QuietText slot={`${group.slot}-more`}>and {value.more} more</QuietText>
      ) : null}
    </DashSection>
  );
}

/** A tile of the top strip: the figure, its label, and where a tap goes. */
function StripTile({
  slot,
  label,
  value,
  href,
  tone,
}: {
  slot: string;
  label: string;
  value: number | null;
  href: string | null;
  tone?: "danger";
}) {
  const figure = (
    <>
      <span
        className={cn(
          "text-2xl leading-8 font-semibold tabular-nums",
          tone === "danger" && value ? "text-danger" : "text-foreground",
        )}
      >
        {value ?? "–"}
      </span>
      <span className="text-muted-foreground text-xs leading-4">{label}</span>
    </>
  );
  const box =
    "border-border bg-card shadow-raised flex min-h-[4.5rem] min-w-0 flex-col justify-center gap-0.5 rounded-lg border px-4 py-3";
  return href && value !== null ? (
    <Link
      href={href}
      data-slot={slot}
      className={cn(box, "pressable-row focus-visible:ring-ring outline-none focus-visible:ring-2")}
    >
      {figure}
    </Link>
  ) : (
    <div data-slot={slot} className={box}>
      {figure}
    </div>
  );
}

const PACE_CHIP: Record<EodPace, string> = {
  behind: "bg-danger/10 text-danger",
  at_risk: "bg-attention-soft text-attention",
  on_track: "bg-muted text-muted-foreground",
};

function PaceChip({ status }: { status: EodPace }) {
  return (
    <span
      data-slot="pace-status"
      data-status={status}
      className={cn(
        "rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        PACE_CHIP[status],
      )}
    >
      {PACE_WORDS[status]}
    </span>
  );
}

/**
 * One row whose details fold under it (spec §C): a native `<details>` (a view control: no history,
 * no script; ARCHITECTURE §14.2), the summary at least 48 px tall.
 */
function FoldRow({
  slot,
  title,
  line,
  chip,
  lineSlot,
  children,
}: {
  slot: string;
  title: string;
  line: string;
  chip?: ReactNode;
  /** The line's own slot (the attendance line keeps `eod-attendance-line`). */
  lineSlot?: string;
  children: ReactNode;
}) {
  return (
    <details
      data-slot={slot}
      className="group border-border bg-card shadow-raised min-w-0 rounded-lg border"
    >
      <summary className="pressable-row focus-visible:ring-ring flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-lg px-4 py-2.5 text-sm outline-none focus-visible:ring-2 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-medium break-words">{title}</span>
            {chip}
          </span>
          <span
            data-slot={lineSlot ?? `${slot}-line`}
            className="text-muted-foreground text-xs break-words"
          >
            {line}
          </span>
        </span>
        <ChevronRightIcon
          className="text-muted-foreground size-4 shrink-0 transition-transform group-open:rotate-90"
          aria-hidden
        />
      </summary>
      <div className="border-border flex min-w-0 flex-col gap-3 border-t px-4 py-3">{children}</div>
    </details>
  );
}

function ClientItems({ admin }: { admin: EodClientAdmin }) {
  const groups = CLIENT_WORK_GROUPS.filter((group) => admin[group.key].count > 0);
  if (groups.length === 0)
    return <QuietText slot="eod-client-admin-empty">Nothing moved this day.</QuietText>;
  return groups.map((group) => (
    <div key={group.key} className="flex min-w-0 flex-col gap-1">
      <p className="text-muted-foreground text-xs">
        {group.title} · {admin[group.key].count}
      </p>
      <ul
        aria-label={`${clientAdminName(admin)}: ${group.title}`}
        className="divide-border flex flex-col divide-y"
      >
        {admin[group.key].items.map((item) => (
          <li
            key={item.id}
            data-slot="eod-client-item"
            className="flex min-h-11 flex-col justify-center gap-0.5 py-2 text-sm"
          >
            <span className="font-medium break-words">{item.title}</span>
            <span className="text-muted-foreground text-xs break-words">
              {clientItemDetail(item)}
            </span>
          </li>
        ))}
      </ul>
      {admin[group.key].more > 0 ? (
        <QuietText slot="eod-client-more">and {admin[group.key].more} more</QuietText>
      ) : null}
    </div>
  ));
}

export function EodReportView({ report }: { report: EodReport }) {
  const quiet = isQuietDay(report);
  const decisions = decisionLines(report.decisions);
  const strip = eodStrip(report);
  const tasksEmpty = Object.values(report.tasks).every((group) => group.count === 0);
  return (
    <div data-slot="eod-report" className="flex min-w-0 flex-col gap-6">
      {report.day_off.holiday || report.day_off.weekly_off ? (
        <Line slot="eod-day-off" icon={<CalendarDaysIcon className="size-4" aria-hidden />}>
          {report.day_off.holiday ? `Holiday: ${report.day_off.holiday}` : "Weekly off"}
        </Line>
      ) : null}

      {quiet ? (
        <QuietText slot="eod-quiet">Nothing happened on this day.</QuietText>
      ) : (
        <>
          <section
            aria-label="The day in numbers"
            data-slot="eod-strip"
            className="grid grid-cols-2 gap-3 md:grid-cols-4"
          >
            <StripTile
              slot="eod-strip-done"
              label="Deliverables done"
              value={strip.deliverablesDone}
              href={BY_ADMIN_HREF}
            />
            <StripTile
              slot="eod-strip-overdue"
              label="Overdue now"
              value={strip.overdueNow}
              href={BY_ADMIN_HREF}
              tone="danger"
            />
            <StripTile
              slot="eod-strip-tasks"
              label="Tasks completed"
              value={strip.tasksCompleted}
              href="/tasks/all?state=completed"
            />
            <StripTile
              slot="eod-strip-wait"
              label="Wait for you"
              value={strip.waitForYou}
              href="/approvals"
            />
          </section>

          <DashSection title="Deliverables by Admin" slot="eod-client-work">
            {report.client_work.admins.length > 0 ? (
              <div data-slot="eod-client-admins" className="flex min-w-0 flex-col gap-3">
                {report.client_work.admins.map((admin) => (
                  <FoldRow
                    key={admin.admin_id ?? "none"}
                    slot="eod-client-admin"
                    title={clientAdminName(admin)}
                    line={adminRowLine(admin)}
                    chip={admin.status ? <PaceChip status={admin.status} /> : undefined}
                  >
                    <ClientItems admin={admin} />
                    <Link
                      href={BY_ADMIN_HREF}
                      data-slot="eod-by-admin-link"
                      className="pressable text-foreground focus-visible:ring-ring inline-flex min-h-11 items-center gap-1 self-start text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2"
                    >
                      Open By Admin
                      <ChevronRightIcon className="size-4" aria-hidden />
                    </Link>
                  </FoldRow>
                ))}
              </div>
            ) : (
              <QuietText slot="eod-client-work-empty">No deliverables that day.</QuietText>
            )}
          </DashSection>

          <DashSection title="Attendance" slot="eod-attendance">
            <FoldRow
              slot="eod-attendance-row"
              title="The team"
              lineSlot="eod-attendance-line"
              line={attendanceRow(report.attendance.counts)}
            >
              {report.attendance.people.length > 0 ? (
                <RowList label="Everyone's day" slot="eod-people">
                  {report.attendance.people.map((person) => (
                    <LinkRow
                      key={person.member_id}
                      href={`/people/${person.member_id}/attendance`}
                      slot="eod-person"
                      title={person.name}
                      detail={personDetail(person) || undefined}
                      trailing={
                        <StatusDot
                          status={attendanceStatus({
                            status: person.status,
                            undecided: person.proposed || person.waiting,
                          })}
                          label={personStatus(person)}
                        />
                      }
                    />
                  ))}
                </RowList>
              ) : (
                <QuietText slot="eod-people-empty">Nobody had a day recorded.</QuietText>
              )}
            </FoldRow>
          </DashSection>

          <DashSection title="Tasks" slot="eod-tasks">
            {tasksEmpty ? (
              <QuietText slot="eod-tasks-empty">{tasksRow(report.tasks)}.</QuietText>
            ) : (
              <FoldRow slot="eod-tasks-row" title="The day's tasks" line={tasksRow(report.tasks)}>
                {TASK_GROUPS.map((group) => (
                  <TaskGroupRows key={group.key} group={group} value={report.tasks[group.key]} />
                ))}
              </FoldRow>
            )}
          </DashSection>

          <DashSection title="Decisions that day" slot="eod-decisions">
            {decisions.length > 0 || report.approvals.length > 0 ? (
              <FoldRow
                slot="eod-decisions-row"
                title="Decisions"
                line={[
                  ...decisions,
                  ...report.approvals.map((row) => `${row.name}: ${approvalDetail(row)}`),
                ].join(" · ")}
              >
                {decisions.length > 0 ? (
                  <ul data-slot="eod-decision-lines" className="flex flex-col gap-1.5">
                    {decisions.map((line) => (
                      <li key={line}>
                        <Line
                          slot="eod-decision"
                          icon={<CheckCheckIcon className="size-4" aria-hidden />}
                        >
                          {line}
                        </Line>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {report.approvals.length > 0 ? (
                  <ul
                    aria-label="Approvals per approver"
                    data-slot="eod-approval-rows"
                    className="divide-border flex flex-col divide-y"
                  >
                    {report.approvals.map((row) => (
                      <li
                        key={`${row.reviewer_id ?? row.name}-${row.step}`}
                        data-slot="eod-approval"
                        className="flex min-h-11 flex-wrap items-center gap-3 py-2 text-sm"
                      >
                        <span className={cn("flex flex-col gap-0.5", CARD_ROW_TITLE)}>
                          <span className="font-medium">{row.name}</span>
                          <span className="text-muted-foreground text-xs">
                            {approvalDetail(row)}
                          </span>
                        </span>
                        <span className={cn("text-muted-foreground text-xs", CARD_ROW_TRAILING)}>
                          {row.step === "owner" ? "Owner step" : "Admin step"}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </FoldRow>
            ) : (
              <QuietText slot="eod-decisions-empty">No decisions that day.</QuietText>
            )}
          </DashSection>

          <DashSection
            title="Tomorrow's events"
            slot="eod-tomorrow"
            count={report.tomorrow.events.length}
          >
            {report.tomorrow.events.length > 0 ? (
              <RowList label="Tomorrow's events" slot="eod-events">
                {report.tomorrow.events.map((event) => (
                  <LinkRow
                    key={event.id}
                    href={`/tasks/${event.id}`}
                    slot="eod-event"
                    icon={<PalmtreeIcon className="size-4" aria-hidden />}
                    title={event.title}
                    detail={eventDetail(event)}
                  />
                ))}
              </RowList>
            ) : (
              <QuietText slot="eod-tomorrow-empty">No events tomorrow.</QuietText>
            )}
          </DashSection>
        </>
      )}
    </div>
  );
}

/**
 * The report's skeleton (v3.1), tracing the screen: the strip's four tiles (2 × 2 on a phone, 4 across
 * on a laptop, the same height), then "Deliverables by Admin" with two fold rows (title, chip, line,
 * chevron), and "Attendance" with its one fold row.
 */
function FoldRowSkeleton({ chip = false }: { chip?: boolean }) {
  return (
    <div className="border-border bg-card shadow-raised flex min-h-12 items-center gap-3 rounded-lg border px-4 py-2.5">
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="flex items-center gap-2">
          <Skeleton className="h-3.5 w-20" />
          {chip ? <Skeleton className="h-4 w-14 rounded-full" /> : null}
        </span>
        <Skeleton className="h-3 w-32 max-w-full" />
      </span>
      <Skeleton className="size-4 shrink-0 rounded-sm" />
    </div>
  );
}

export function EodReportSkeleton() {
  return (
    <div aria-hidden data-slot="loading-eod-report" className="flex min-w-0 flex-col gap-6">
      <div data-slot="loading-eod-strip" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[0, 1, 2, 3].map((n) => (
          <div
            key={n}
            className="border-border bg-card shadow-raised flex min-h-[4.5rem] flex-col justify-center gap-1.5 rounded-lg border px-4 py-3"
          >
            <Skeleton className="h-6 w-8" />
            <Skeleton className="h-3 w-24 max-w-full" />
          </div>
        ))}
      </div>
      <section className="flex min-w-0 flex-col gap-2">
        <DashSectionHeadingSkeleton width="w-40" />
        <div className="flex min-w-0 flex-col gap-3">
          <FoldRowSkeleton chip />
          <FoldRowSkeleton chip />
        </div>
      </section>
      <section className="flex min-w-0 flex-col gap-2">
        <DashSectionHeadingSkeleton width="w-24" />
        <FoldRowSkeleton />
      </section>
      <span className="sr-only">Loading the report</span>
    </div>
  );
}
