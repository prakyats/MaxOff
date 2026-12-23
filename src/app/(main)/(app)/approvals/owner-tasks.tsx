"use client";

import type { ComponentProps } from "react";

import {
  type HandinRef,
  ReviewFiles,
  useHandinReads,
} from "@/modules/handin/components/review-files";
import { TaskApprovalGroup } from "@/modules/tasks/components/task-approval-group";

/**
 * The tasks waiting for the Owner, on Approvals and on Today: the tasks module's group with the
 * hand-in module's files in its panel, by name (approved 22 Dec 2026). The two modules meet here,
 * in `app/` (ARCHITECTURE §3.1).
 */
export function OwnerTasks(
  props: Omit<ComponentProps<typeof TaskApprovalGroup>, "layout" | "files" | "onIntent"> & {
    layout: "list" | "rows";
  },
) {
  const reads = useHandinReads();
  /** The version handed in, when it holds files. */
  const handinOf = (task: (typeof props.tasks)[number] | undefined): HandinRef | null =>
    task?.submissionId && task.fileCount > 0
      ? { taskId: task.id, submissionId: task.submissionId, count: task.fileCount }
      : null;
  return (
    <TaskApprovalGroup
      {...props}
      onIntent={(taskId) => {
        const handin = handinOf(props.tasks.find((task) => task.id === taskId));
        if (handin) reads.read(handin);
      }}
      files={(task) => {
        const handin = handinOf(task);
        // Another version is another list: folded, and asked about in Drive, anew.
        return handin ? (
          <ReviewFiles key={handin.submissionId} handin={handin} reads={reads} />
        ) : null;
      }}
    />
  );
}
