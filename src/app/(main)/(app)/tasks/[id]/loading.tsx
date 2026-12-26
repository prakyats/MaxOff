import { can } from "@/core/permissions";
import { LoadingTabTitle } from "@/core/ui/composites/tab-title";
import { ByRole } from "@/core/ui/shell/by-role";
import type { ShellRole } from "@/core/ui/shell/viewer";
import { TaskPageSkeleton } from "@/modules/tasks/components/task-page-skeleton";

/** A task's page traced: `TaskPageSkeleton` (also what a tap draws before the router answers). */
export default function Loading() {
  return <ByRole outline={TaskOutline} />;
}

function TaskOutline({ role }: { role: ShellRole }) {
  return (
    <>
      {/* Until the task's own title is on the tab, "Task", never a page seen earlier. */}
      <LoadingTabTitle title="Task" />
      <TaskPageSkeleton manages={can(role, "tasks.create")} />
    </>
  );
}
