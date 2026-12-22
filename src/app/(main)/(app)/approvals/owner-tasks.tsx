"use client";

import type { ComponentProps } from "react";

import { ReviewFiles, useHandinReads } from "@/modules/handin/components/review-files";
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
  const { reads, read } = useHandinReads();
  return (
    <TaskApprovalGroup
      {...props}
      onIntent={(taskId) => {
        if (props.tasks.some((task) => task.id === taskId && task.fileCount > 0)) read(taskId);
      }}
      files={(task) =>
        task.submissionId && task.fileCount > 0 ? (
          <ReviewFiles
            key={task.id}
            count={task.fileCount}
            submissionId={task.submissionId}
            read={reads[task.id]}
            onRetry={() => read(task.id)}
          />
        ) : null
      }
    />
  );
}
