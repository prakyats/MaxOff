"use client";

import { useEffect } from "react";

import { staleSinceDrawn } from "@/core/notifications/live-state";
import { useOwnReread } from "@/core/ui/navigation/own-reread";

/**
 * Alerts shown again from the router's history cache (back from a row it opened) after the
 * member's notifications changed is re-read in place (`router.refresh()`), so the row just read
 * no longer shows as unread. `renderId` names this drawing of the list (one per server render).
 */
export function FreshOnReturn({ renderId }: { renderId: string }): null {
  const reread = useOwnReread();
  useEffect(() => {
    if (staleSinceDrawn(renderId)) reread();
  }, [renderId, reread]);
  return null;
}
