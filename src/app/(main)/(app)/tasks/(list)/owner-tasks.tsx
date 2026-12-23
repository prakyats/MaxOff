import { InboxIcon, ListChecksIcon } from "lucide-react";

import { cn } from "@/core/lib/utils";
import type { ISODate } from "@/core/time";
import { RowMark } from "@/core/ui/composites/compact-line";
import { EmptyRow, EmptyState } from "@/core/ui/composites/empty-state";
import type { AvatarPerson } from "@/core/ui/composites/person-avatar";
import {
  AgendaDay,
  AgendaSkeleton,
  AgendaTask,
  dayWord,
  DashSection,
  DashSectionHeadingSkeleton,
  FactRow,
  FactRowsSkeleton,
  LinkRow,
  LinkRowsSkeleton,
  RowList,
} from "@/modules/dashboards";
import {
  lateLabel,
  type NeedsYouItem,
  type NeedsYouSummary,
  needsYouFact,
  openByDay,
  PRIORITY_LABELS,
  stateLabel,
  type TaskListRow,
  UnreadMarker,
  waitedLabel,
} from "@/modules/tasks";

import { toApproveLine } from "./words";

/**
 * The Owner's Tasks (owner, 22 Dec 2026: calm; "a task name is enough"), two parts: **Needs you**, a
 * name, its deadline (a shoot still to come, its day and start) and why it needs them; **Open tasks**,
 * by day, when and the name, as This week on Today. The place, the client, who is on it and the state
 * are on the task's page, one tap in; every filter is in All tasks. Only a task already handed in whose
 * day has gone by says so on its line, or it would read as late. From a 56 rem content width the two stand side by side, as Today's
 * columns; narrower, one after the other, the links last.
 */
export function OwnerTasks({
  needs,
  summary,
  requests,
  open,
  shown,
  held,
  today,
  now,
  unread,
  faceOf,
}: {
  needs: readonly NeedsYouItem[];
  summary: NeedsYouSummary;
  /** Suggested tasks waiting for a decision. */
  requests: number;
  open: readonly TaskListRow[];
  /** How many open tasks the screen lists before All tasks. */
  shown: number;
  /** "On hold · 2", or null. */
  held: string | null;
  today: ISODate;
  now: Date;
  unread: Readonly<Record<string, number>>;
  faceOf: (id: string) => AvatarPerson | undefined;
}) {
  const nothing = summary.count === 0;
  const both = !nothing && open.length > 0;
  const more = open.length - shown;
  const marker = (row: TaskListRow) => <UnreadMarker count={unread[row.id] ?? 0} />;
  return (
    <div className="@container min-w-0" data-slot="tasks-team">
      <div className={cn("flex min-w-0 flex-col gap-6", both ? TWO_COLUMNS : ONE_COLUMN)}>
        {nothing ? (
          <EmptyRow slot="tasks-needs-nothing">Nothing needs you right now.</EmptyRow>
        ) : (
          <DashSection title="Needs you" slot="tasks-needs-you" count={summary.count}>
            <RowList label="Needs you" slot="tasks-needs-rows">
              {/* Only what is no row below: a held task still waiting for the final approval. */}
              {summary.approvalsLink > 0 ? (
                <FactRow
                  slot="tasks-to-approve"
                  href="/approvals"
                  lead={
                    <RowMark>
                      <ListChecksIcon className="size-4" />
                    </RowMark>
                  }
                  title={toApproveLine(summary.approvalsLink)}
                />
              ) : null}
              {requests > 0 ? (
                <FactRow
                  slot="tasks-requests-waiting"
                  href="/tasks/requests"
                  lead={
                    <RowMark>
                      <InboxIcon className="size-4" />
                    </RowMark>
                  }
                  title={requests === 1 ? "1 suggested task" : `${requests} suggested tasks`}
                  alert={{ label: "To decide", tone: "attention" }}
                />
              ) : null}
              {needs.map((item) => {
                const fact = needFact(item, today);
                return (
                  <FactRow
                    key={item.row.id}
                    slot="task-row"
                    data={{ "data-task": item.row.id }}
                    kind={item.reason}
                    href={`/tasks/${item.row.id}`}
                    person={faceOf(aboutWhom(item))}
                    title={item.row.title}
                    marker={marker(item.row)}
                    {...(fact ? { fact } : {})}
                    alert={needAlert(item, now)}
                  />
                );
              })}
            </RowList>
          </DashSection>
        )}

        {open.length > 0 ? (
          <div className={cn("min-w-0", both && "@min-[56rem]:row-span-2")}>
            <DashSection title="Open tasks" slot="tasks-open" count={open.length}>
              <RowList label="Open tasks by day" slot="tasks-open-days">
                {openByDay(open, today, shown).map((day) => (
                  <AgendaDay key={day.date} date={day.date} label={dayWord(day.date, today)}>
                    {day.tasks.map(({ row, when }) => (
                      <AgendaTask
                        key={row.id}
                        id={row.id}
                        when={when}
                        title={row.title}
                        who={faceOf(row.primaryOwnerId)?.name}
                        marker={marker(row)}
                        flag={
                          row.priority === "urgent" || row.priority === "high"
                            ? PRIORITY_LABELS[row.priority]
                            : null
                        }
                        state={
                          row.state === "submitted" && day.date < today ? stateLabel(row) : null
                        }
                      />
                    ))}
                  </AgendaDay>
                ))}
              </RowList>
            </DashSection>
          </div>
        ) : needs.length === 0 ? (
          <EmptyState
            title="No open tasks"
            description="Give out work with New task. Each one opens on its own page, where people note it and you approve it."
            size="compact"
          />
        ) : null}

        <nav aria-label="More tasks" data-slot="tasks-more" className="min-w-0">
          <RowList label="More tasks">
            {held ? (
              <LinkRow href="/tasks/all?state=on_hold" slot="tasks-on-hold" title={held} />
            ) : null}
            <LinkRow
              href="/tasks/all"
              slot="tasks-see-all"
              title={more > 0 ? `All tasks, ${more} more open` : "All tasks"}
            />
            <LinkRow href="/tasks/requests" slot="tasks-requests" title="Suggested tasks" />
          </RowList>
        </nav>
      </div>
    </div>
  );
}

/**
 * The same screen while it loads (ARCHITECTURE §14.1): Needs you, the open tasks by day and the
 * links, in the same two columns.
 */
export function OwnerTasksSkeleton() {
  return (
    <div className="@container min-w-0">
      <div className={cn("flex min-w-0 flex-col gap-6", TWO_COLUMNS)}>
        <div className="flex min-w-0 flex-col gap-2" data-slot="loading-needs-you">
          <DashSectionHeadingSkeleton />
          <FactRowsSkeleton rows={3} />
        </div>
        <div
          className="flex min-w-0 flex-col gap-2 @min-[56rem]:row-span-2"
          data-slot="loading-open-tasks"
        >
          <DashSectionHeadingSkeleton />
          <AgendaSkeleton days={[3, 2]} />
        </div>
        <LinkRowsSkeleton rows={2} />
      </div>
    </div>
  );
}

/** Needs you and the links on the left, Open tasks on the right down both rows. */
const TWO_COLUMNS =
  "@min-[56rem]:grid @min-[56rem]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @min-[56rem]:grid-rows-[auto_1fr] @min-[56rem]:items-start @min-[56rem]:gap-x-8";
/** One part only: a line no wider than it reads. */
const ONE_COLUMN = "max-w-[43rem]";

/** Whose photo leads the row: whoever has waited longest to note it, as on Today; else who marks it done. */
function aboutWhom(item: NeedsYouItem): string {
  return item.waitingOn[0]?.memberId ?? item.row.primaryOwnerId;
}

/** Why it needs the Owner, in a dot and a word or two. */
function needAlert(item: NeedsYouItem, now: Date) {
  switch (item.reason) {
    case "to_approve":
      return { label: "To approve", tone: "attention" as const };
    case "overdue":
      return { label: lateLabel(item.row, now) ?? "Late", tone: "danger" as const };
    case "not_noted": {
      const first = item.waitingOn[0];
      return {
        label: first ? `Not noted · ${waitedLabel(first.hours)}` : "Not noted",
        tone: "attention" as const,
      };
    }
    case "your_note":
      return { label: "Note it", tone: "attention" as const };
    case "changes_requested":
      return { label: "Back with you", tone: "attention" as const };
  }
}

/** When it is, or its deadline (`needsYouFact`). A late one says how late instead. */
function needFact(item: NeedsYouItem, today: ISODate): string | null {
  if (item.reason === "overdue") return null;
  return needsYouFact(item.row, today, { own: item.part.self });
}
