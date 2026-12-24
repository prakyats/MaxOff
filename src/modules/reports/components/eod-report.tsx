import { CalendarDaysIcon, CheckCheckIcon, ChevronRightIcon, PalmtreeIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { CARD_ROW_TITLE, CARD_ROW_TRAILING } from "@/core/ui/composites/row-metrics";
import { attendanceStatus, StatusDot } from "@/core/ui/composites/status-badge";
import { APPROVALS_IN_FULL } from "@/core/ui/navigation/deep-link";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import type { ISODate } from "@/core/time";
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
  attendanceDots,
  attendanceRow,
  decisionLines,
  type EodDot,
  type EodClientAdmin,
  type EodPace,
  type EodReport,
  type EodTaskGroup,
  eodStrip,
  CLIENT_WORK_GROUPS,
  clientAdminName,
  clientItemDetail,
  daysLateWords,
  eventDetail,
  groupCount,
  isQuietDay,
  personDetail,
  personStatus,
  PACE_WORDS,
  taskBoxes,
  taskDetail,
  tasksRow,
} from "../domain/eod";
import { EodSheetRow } from "./eod-sheet-row";
import { PartsBar } from "./glance";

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
      <p className="text-muted-foreground -mt-1 text-xs">{groupCount(value, group.key)}</p>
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
 * One row whose details open in a sheet (locked drawing "End of day · a day"; owner 10 Dec 2026):
 * the row at least 48 px tall, the sheet a layer that back closes (§14.2 a).
 */
function FoldRow({
  slot,
  title,
  sheetTitle,
  line,
  chip,
  lineSlot,
  extra,
  trailing,
  children,
}: {
  slot: string;
  title: string;
  /** The sheet's title, when it is not the row's ("Attendance" for "The team"). */
  sheetTitle?: string;
  line: string;
  chip?: ReactNode;
  /** The line's own slot (the attendance line keeps `eod-attendance-line`). */
  lineSlot?: string;
  /** Between the title and the line (Attendance's dots). */
  extra?: ReactNode;
  /** Before the chevron (an Admin's mini bar). */
  trailing?: ReactNode;
  children: ReactNode;
}) {
  return (
    <EodSheetRow
      slot={slot}
      title={sheetTitle ?? title}
      face={
        <span className="flex min-h-12 items-center gap-3 px-4 py-2.5 text-sm">
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-medium break-words">{title}</span>
              {chip}
            </span>
            {extra}
            <span
              data-slot={lineSlot ?? `${slot}-line`}
              className="text-muted-foreground text-xs break-words"
            >
              {line}
            </span>
          </span>
          {trailing}
          <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
        </span>
      }
    >
      {children}
    </EodSheetRow>
  );
}

/** An Admin's day as a mini bar (as on By Admin): done and overdue, the two the saved day holds. */
function AdminMiniBar({ admin }: { admin: EodClientAdmin }) {
  return (
    <span className="w-14 shrink-0 sm:w-20" data-slot="eod-admin-bar">
      <PartsBar
        bar={{
          done: admin.done.count,
          overdue: admin.overdue.count,
          noDate: 0,
          onTrack: 0,
          held: 0,
        }}
        className="h-1.5"
        label={`${admin.done.count} done, ${admin.overdue.count} overdue`}
      />
    </span>
  );
}

const DOT_CLASS: Record<EodDot, string> = {
  in: "bg-success",
  late: "bg-attention",
  leave: "bg-neutral/40",
  absent: "bg-danger",
  undecided: "border-attention border bg-transparent",
  none: "border-border border bg-transparent",
};

/** A dot per person (locked drawing): in green, late amber, leave grey, absent red, not decided outlined. */
function AttendanceDots({ people }: { people: EodReport["attendance"]["people"] }) {
  const dots = attendanceDots(people);
  if (dots.length === 0) return null;
  return (
    <span className="flex flex-wrap items-center gap-1 py-0.5" aria-hidden data-slot="eod-dots">
      {dots.map((dot, index) => (
        <span key={index} className={cn("size-2 rounded-full", DOT_CLASS[dot])} data-dot={dot} />
      ))}
    </span>
  );
}

/**
 * The five task boxes: 3 + 2 on a phone (six columns), five across from `md`. In a card narrower
 * than 17rem (large text on a phone, §14.2 i) they reflow, as many as fit at 5rem each, so a label
 * keeps its whole word ("Handed in") instead of "H…" (fix-taps-text, 22 Dec 2026); a 320 px phone
 * at the normal size stays wider. The card's face is the container (`TASK_BOXES_CARD`).
 */
const TASK_BOXES_CARD = "@container/task-boxes";
const TASK_BOXES_CLASS =
  "grid grid-cols-6 gap-2 md:grid-cols-5 @max-[17rem]/task-boxes:grid-cols-[repeat(auto-fit,minmax(5rem,1fr))]";
const TASK_BOX_SPAN = [
  "col-span-2 md:col-span-1 @max-[17rem]/task-boxes:col-span-1",
  "col-span-2 md:col-span-1 @max-[17rem]/task-boxes:col-span-1",
  "col-span-2 md:col-span-1 @max-[17rem]/task-boxes:col-span-1",
  "col-span-3 md:col-span-1 @max-[17rem]/task-boxes:col-span-1",
  "col-span-3 md:col-span-1 @max-[17rem]/task-boxes:col-span-1",
] as const;

/**
 * The day's tasks (locked drawing): five boxes (Done, Handed in, Created, Overdue in red, Cancelled)
 * and "n handed in, waiting for you" under them; the lists open in a sheet (owner 10 Dec 2026).
 */
function TasksFold({ tasks, children }: { tasks: EodReport["tasks"]; children: ReactNode }) {
  const waiting = tasks.handed_in.count;
  return (
    <EodSheetRow
      slot="eod-tasks-row"
      title="Tasks"
      face={
        <span className={cn(TASK_BOXES_CARD, "flex flex-col text-sm")}>
          {/* Five across on a laptop; 3 + 2 on a phone (owner, 10 Dec 2026), never hyphenated. */}
          <span className={cn(TASK_BOXES_CLASS, "px-4 pt-4 pb-3")} data-slot="eod-task-boxes">
            {taskBoxes(tasks).map((box, index) => (
              <span
                key={box.key}
                data-slot="eod-task-box"
                data-box={box.key}
                className={cn(
                  "bg-muted/60 text-muted-foreground rounded-tile h-14 min-w-0 px-2.5 py-2 text-xs md:px-1.5",
                  TASK_BOX_SPAN[index],
                )}
              >
                <b
                  className={cn(
                    "block text-base leading-tight font-semibold tabular-nums",
                    box.tone === "danger" && box.value > 0 ? "text-danger" : "text-foreground",
                  )}
                >
                  {box.value}
                </b>
                <span className="block truncate">{box.label}</span>
              </span>
            ))}
          </span>
          <span className="border-border text-muted-foreground flex min-h-12 items-center gap-3 border-t px-4 py-2">
            <span className="min-w-0 flex-1" data-slot="eod-tasks-row-line">
              {/* v3.15 E1: what they are, then that they wait for the Owner. */}
              {waiting} handed in, waiting for you
            </span>
            <ChevronRightIcon className="size-4 shrink-0" aria-hidden />
          </span>
        </span>
      }
    >
      {children}
    </EodSheetRow>
  );
}

function ClientItems({ admin, day }: { admin: EodClientAdmin; day: ISODate }) {
  const groups = CLIENT_WORK_GROUPS.filter((group) => admin[group.key].count > 0);
  if (groups.length === 0)
    return <QuietText slot="eod-client-admin-empty">Nothing moved this day.</QuietText>;
  return groups.map((group) => {
    const overdue = group.key === "overdue";
    // v3.15 E3 (owner, 10 Dec 2026): overdue rows oldest first ("Reel 2 · Yamuna" and, on the
    // right in red, "43 days late"); a report saved before v3.15 has no dates and keeps its order.
    const items = overdue
      ? [...admin[group.key].items].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""))
      : admin[group.key].items;
    return (
      <div key={group.key} className="flex min-w-0 flex-col gap-1">
        <p className="text-muted-foreground text-xs">
          {group.title} · {admin[group.key].count}
        </p>
        <ul
          aria-label={`${clientAdminName(admin)}: ${group.title}`}
          className="divide-border flex flex-col divide-y"
        >
          {items.map((item) => {
            const late = overdue ? daysLateWords(item.date, day) : null;
            return overdue ? (
              <li
                key={item.id}
                data-slot="eod-client-item"
                className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm"
              >
                <span className="min-w-0 font-medium break-words">
                  {item.title} · {item.client}
                </span>
                {late ? (
                  <span
                    data-slot="eod-client-item-late"
                    className="text-danger shrink-0 text-xs font-medium whitespace-nowrap"
                  >
                    {late}
                  </span>
                ) : null}
              </li>
            ) : (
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
            );
          })}
        </ul>
        {admin[group.key].more > 0 ? (
          <QuietText slot="eod-client-more">and {admin[group.key].more} more</QuietText>
        ) : null}
      </div>
    );
  });
}

export function EodReportView({
  report,
  saved = false,
}: {
  report: EodReport;
  /** A saved day (not live): a day still waiting then reads "waiting at close". */
  saved?: boolean;
}) {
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
              // v3.15 E1 (owner, 10 Dec 2026): say where they wait.
              label="Waiting in Approvals"
              value={strip.waitForYou}
              href={APPROVALS_IN_FULL}
            />
          </section>

          {/* Locked drawing "End of day · a day": two columns on a laptop, the day on one screen. */}
          <div
            data-slot="eod-columns"
            className="grid min-w-0 grid-cols-1 items-start gap-6 lg:grid-cols-2"
          >
            <div className="flex min-w-0 flex-col gap-6">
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
                        trailing={<AdminMiniBar admin={admin} />}
                      >
                        <ClientItems admin={admin} day={report.date as ISODate} />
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
                  sheetTitle="Attendance"
                  lineSlot="eod-attendance-line"
                  line={attendanceRow(report.attendance.counts, report.attendance.people)}
                  extra={<AttendanceDots people={report.attendance.people} />}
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
                              label={personStatus(person, saved)}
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
            </div>
            <div className="flex min-w-0 flex-col gap-6">
              <DashSection title="Tasks" slot="eod-tasks">
                {tasksEmpty ? (
                  <QuietText slot="eod-tasks-empty">{tasksRow(report.tasks)}.</QuietText>
                ) : (
                  <TasksFold tasks={report.tasks}>
                    {TASK_GROUPS.map((group) => (
                      <TaskGroupRows
                        key={group.key}
                        group={group}
                        value={report.tasks[group.key]}
                      />
                    ))}
                  </TasksFold>
                )}
              </DashSection>

              <DashSection title="Decisions that day" slot="eod-decisions">
                {decisions.length > 0 || report.approvals.length > 0 ? (
                  <FoldRow
                    slot="eod-decisions-row"
                    title="Decisions"
                    sheetTitle="Decisions that day"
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
                            <span
                              className={cn("text-muted-foreground text-xs", CARD_ROW_TRAILING)}
                            >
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
            </div>
          </div>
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
function FoldRowSkeleton({
  chip = false,
  bar = false,
  dots = false,
}: {
  chip?: boolean;
  /** An Admin's mini bar before the chevron. */
  bar?: boolean;
  /** Attendance's line of dots under the title. */
  dots?: boolean;
}) {
  return (
    <div className="border-border bg-card shadow-raised flex min-h-12 items-center gap-3 rounded-lg border px-4 py-2.5">
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="flex items-center gap-2">
          <Skeleton className="h-3.5 w-20" />
          {chip ? <Skeleton className="h-4 w-14 rounded-full" /> : null}
        </span>
        {dots ? <Skeleton className="h-3 w-24 max-w-full" /> : null}
        <Skeleton className="h-3 w-32 max-w-full" />
      </span>
      {bar ? <Skeleton className="h-1.5 w-14 shrink-0 rounded-full sm:w-20" /> : null}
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
      <div className="grid min-w-0 grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-6">
          <section className="flex min-w-0 flex-col gap-2">
            <DashSectionHeadingSkeleton width="w-40" />
            <div className="flex min-w-0 flex-col gap-3">
              <FoldRowSkeleton chip bar />
              <FoldRowSkeleton chip bar />
            </div>
          </section>
          <section className="flex min-w-0 flex-col gap-2">
            <DashSectionHeadingSkeleton width="w-24" />
            <FoldRowSkeleton dots />
          </section>
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          {/* Tasks: the five boxes and "n handed in, waiting for you" under them. */}
          <section className="flex min-w-0 flex-col gap-2">
            <DashSectionHeadingSkeleton width="w-14" />
            <div
              className={cn(
                TASK_BOXES_CARD,
                "border-border bg-card shadow-raised min-w-0 rounded-lg border",
              )}
            >
              <div className={cn(TASK_BOXES_CLASS, "px-4 pt-4 pb-3")}>
                {TASK_BOX_SPAN.map((span, box) => (
                  <Skeleton key={box} className={cn("h-14 rounded-lg", span)} />
                ))}
              </div>
              <div className="border-border flex min-h-12 items-center border-t px-4">
                <Skeleton className="h-3.5 w-32" />
              </div>
            </div>
          </section>
          <section className="flex min-w-0 flex-col gap-2">
            <DashSectionHeadingSkeleton width="w-32" />
            <FoldRowSkeleton />
          </section>
        </div>
      </div>
      <span className="sr-only">Loading the report</span>
    </div>
  );
}
