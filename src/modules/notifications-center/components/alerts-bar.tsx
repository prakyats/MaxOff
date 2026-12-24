"use client";

import type { ServerUnread } from "@/core/notifications/read-receipts";
import { sendRead } from "@/core/notifications/send-read";
import { useUnreadShown } from "@/core/notifications/use-unread";
import { ViewLink } from "@/core/ui/composites/view-link";
import { Button } from "@/core/ui/primitives/button";

import { markAllNotificationsRead } from "../actions/inbox";
import { type AlertsFilter, alertsHref } from "../domain/alerts";

import { ALERTS_BAR, alertsCell, FILTER } from "./alerts-bar-layout";

/**
 * Alerts' one row of controls, for every role (owner 23 Dec 2026): **All | Unread**, with how many, and
 * **Mark all read** while any are, else "All read". The filter is view state (5B decision 10): `ViewLink`s
 * replace the entry, so switching never adds history and one back leaves Alerts (ARCHITECTURE §14.2 d); the
 * address keeps it (`?show=unread`). The count is the bell's, less this device's own reads, and a read never
 * re-reads the page (owner decision 2026-10-01). Mark all read is not the screen's commit, so it is quiet
 * (§14.1).
 */
export function AlertsBar({
  current,
  unread,
  listed,
}: {
  current: AlertsFilter;
  unread: ServerUnread;
  /** There are alerts under it: an empty list says itself that nothing is unread. */
  listed: boolean;
}) {
  const count = useUnreadShown(unread);
  return (
    <div data-slot="alerts-bar" className={ALERTS_BAR}>
      <nav aria-label="Show alerts" data-slot="alerts-filter" className={FILTER}>
        <ViewLink
          href={alertsHref("all")}
          scroll={false}
          aria-current={current === "all" ? "page" : undefined}
          className={alertsCell(current === "all")}
        >
          All
        </ViewLink>
        <ViewLink
          href={alertsHref("unread")}
          scroll={false}
          aria-current={current === "unread" ? "page" : undefined}
          className={alertsCell(current === "unread")}
        >
          Unread
          {count > 0 ? (
            <>
              {" "}
              <span data-slot="unread-count" className="ml-0.5 tabular-nums">
                {count}
              </span>
            </>
          ) : null}
        </ViewLink>
      </nav>
      {/* Said aloud as it changes; on screen only once there is nothing left: until then the number says it. */}
      <p
        data-slot="unread-status"
        aria-live="polite"
        className={count === 0 && listed ? "text-muted-foreground text-sm" : "sr-only"}
      >
        {count === 0 ? "All read" : `${count} unread`}
      </p>
      {count > 0 ? (
        <Button
          variant="ghost"
          data-slot="mark-all-read"
          className="-me-2.5"
          onClick={() => void sendRead(Number.POSITIVE_INFINITY, "all", markAllNotificationsRead)}
        >
          Mark all read
        </Button>
      ) : null}
    </div>
  );
}
