import { getCurrentMember } from "@/core/auth/server";
import { can } from "@/core/permissions";
import { PageHeader } from "@/core/ui/composites/page-header";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import { DayColumns, ThisWeekSkeleton } from "@/modules/dashboards";
import { TaskRowsSkeleton, TaskSectionHeadingSkeleton } from "@/modules/tasks";

import { OwnerTasksSkeleton } from "./owner-tasks";

/**
 * The Tasks tab as it renders (4.5), traced per role (ARCHITECTURE §14.1; one design a role since the
 * owner's approval of 22 Dec 2026). **The Owner:** Needs you's one-fact rows and the open tasks by
 * day, in the page's own two columns (`OwnerTasksSkeleton`). **An Admin:** the header with "New
 * task" (the FAB on a phone), "Needs you", "Upcoming shoots and visits", the open tasks, then the
 * two links deeper; on a phone a name takes two lines (`wrapped`). **Staff, "My tasks"** with
 * "Suggest a task" (the FAB on a phone, 4.6): their own shoots and visits first, then two groups of
 * rows, each row with its third line (who is with them, what to hand in), and the links, in the
 * page's own two columns from an 896 px content width; "This week" beside them is its heading and one
 * quiet line, as most weeks have neither a holiday nor their leave. In the `(list)` group so it never
 * wraps a task's page (the 2.9 rule). The `(app)` layout already read the member for this request
 * (`cache()`), so asking costs no query.
 */
export default async function Loading() {
  const member = await getCurrentMember();
  if (member === null || !can(member.role, "tasks.create")) return <MyTasksLoading />;
  const owner = member.role === "owner";
  return (
    <>
      <PageHeader
        title="Tasks"
        description={owner ? undefined : "What needs you, then every open task by deadline."}
        actions={<Skeleton aria-hidden data-slot="loading-fab" className="w-32" />}
      />
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading tasks"
        data-slot="loading-tasks"
        className="flex min-w-0 flex-col gap-6"
      >
        {owner ? (
          <OwnerTasksSkeleton />
        ) : (
          <>
            <section className="flex min-w-0 flex-col gap-2">
              <TaskSectionHeadingSkeleton />
              <TaskRowsSkeleton rows={2} label="Needs you" avatars wrapped />
            </section>
            <section className="flex min-w-0 flex-col gap-2">
              <TaskSectionHeadingSkeleton />
              <TaskRowsSkeleton rows={2} label="Upcoming shoots and visits" avatars wrapped />
            </section>
            <section className="flex min-w-0 flex-col gap-2">
              <TaskSectionHeadingSkeleton />
              <TaskRowsSkeleton rows={3} label="Open tasks" avatars wrapped />
            </section>
            <LinksSkeleton />
          </>
        )}
        <span className="sr-only">Loading tasks</span>
      </div>
    </>
  );
}

function MyTasksLoading() {
  return (
    <>
      <PageHeader
        title="My tasks"
        description="The work given to you, and what's due next."
        actions={<Skeleton aria-hidden data-slot="loading-fab" className="w-40" />}
      />
      <DayColumns
        slot="loading-tasks"
        loading="Loading tasks"
        laptopOnly
        week={<ThisWeekSkeleton nothing />}
        besideOnly
        main={
          <>
            <section className="flex min-w-0 flex-col gap-2">
              <TaskSectionHeadingSkeleton />
              <TaskRowsSkeleton rows={1} notes={1} label="Upcoming shoots and visits" />
            </section>
            <section className="flex min-w-0 flex-col gap-2">
              <TaskSectionHeadingSkeleton />
              <TaskRowsSkeleton rows={2} notes={2} label="Not noted" />
            </section>
            <section className="flex min-w-0 flex-col gap-2">
              <TaskSectionHeadingSkeleton />
              <TaskRowsSkeleton rows={3} notes={3} label="Due today" />
            </section>
            <LinksSkeleton />
            <span className="sr-only">Loading tasks</span>
          </>
        }
      />
    </>
  );
}

function LinksSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-2">
      {[0, 1].map((link) => (
        <div
          key={link}
          className="border-border bg-card flex min-h-12 min-w-0 items-center justify-between gap-3 rounded-lg border px-4 py-2.5"
        >
          <Skeleton className="h-4 w-36 max-w-full" />
          <Skeleton className="size-4 shrink-0" />
        </div>
      ))}
    </div>
  );
}
