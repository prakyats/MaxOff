"use client";

import { useEffect } from "react";

import { useOwnReread } from "@/core/ui/navigation/own-reread";

import { taskReads } from "./task-reads";

/**
 * A task list shown again from the router's history cache (back from a task) after Chat was read
 * on this device is re-read in place (`router.refresh()`), so its unread markers follow the read.
 * `renderId` names this drawing of the list (one per server render).
 */
export function TasksFreshOnReturn({ renderId }: { renderId: string }): null {
  const reread = useOwnReread();
  useEffect(() => {
    if (taskReads.staleSinceDrawn(renderId)) reread();
  }, [renderId, reread]);
  return null;
}
