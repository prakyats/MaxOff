"use client";

import { StatusBadge } from "@/core/ui/composites/status-badge";

import { statusOf } from "../domain/summary";
import { useFinished } from "./live-status";

/**
 * A Files row the server still reads as "Uploading": "In Drive" as soon as this browser has
 * finished sending it, as the add area's counter says, until the page's re-read catches up.
 */
export function HandinUploadingBadge({ taskId, fileKey }: { taskId: string; fileKey: string }) {
  const finished = useFinished(taskId, fileKey);
  const status = statusOf(finished ? "done" : "uploading");
  return (
    <StatusBadge status={finished ? "done" : "uploading"} tone={status.tone} label={status.label} />
  );
}
