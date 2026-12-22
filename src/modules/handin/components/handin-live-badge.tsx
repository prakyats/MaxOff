"use client";

import { StatusBadge } from "@/core/ui/composites/status-badge";

import { statusOf } from "../domain/summary";
import { useFinished, useHeld, useLeftOut } from "./live-status";

/**
 * A Files row the server still reads as "Uploading": "In Drive" as soon as this browser has
 * finished sending it, as the add area's counter says, until the page's re-read catches up; "Left
 * out" from the tap on "Stop and leave out"; "Waiting" while Google takes no more for now.
 */
export function HandinUploadingBadge({
  taskId,
  fileKey,
  fileId,
}: {
  taskId: string;
  fileKey: string;
  fileId: string;
}) {
  const finished = useFinished(taskId, fileKey);
  // Left out on this device: "Left out" from the tap, not when the page re-reads it.
  const left = useLeftOut(fileId);
  const held = useHeld(taskId, fileKey);
  const state = left ? "left_out" : finished ? "done" : held ? "waiting" : "uploading";
  const status = statusOf(state);
  return <StatusBadge status={state} tone={status.tone} label={status.label} />;
}
