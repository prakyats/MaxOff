import { getCurrentMember } from "@/core/auth/server";
import { can } from "@/core/permissions";
import { LoadingTabTitle } from "@/core/ui/composites/tab-title";
import { TaskPageSkeleton } from "@/modules/tasks/components/task-page-skeleton";

/** A task's page traced: `TaskPageSkeleton` (also what a tap draws before the router answers). */
export default async function Loading() {
  const member = await getCurrentMember();
  return (
    <>
      {/* Until the task's own title is on the tab, "Task", never a page seen earlier. */}
      <LoadingTabTitle title="Task" />
      <TaskPageSkeleton manages={member !== null && can(member.role, "tasks.create")} />
    </>
  );
}
