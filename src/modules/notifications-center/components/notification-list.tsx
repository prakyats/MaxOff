import type { InboxRow } from "@/core/notifications/inbox";
import { cn } from "@/core/lib/utils";
import { CARD_ROW_TITLE, CARD_ROW_TRAILING } from "@/core/ui/composites/row-metrics";

import { entryTitle, groupByDay } from "../domain/alerts";
import { notificationWhen, twelveHourTimes } from "../domain/when";

import { ActorFace, AlertTarget, EAGER_ROWS, RunCount, UnreadDot } from "./alert-parts";
import { ALERT_LIST, DAY, DAY_HEADING, DOT_SLOT, WHOLE_ALERT } from "./alerts-list-layout";
import { NotificationRow } from "./notification-row";

/**
 * The Crew's alerts (task 5.1, kickoff 5 decision 4; 5B decision 10): newest first, under day
 * headings (Today, Yesterday, Earlier this week, Older; IST), consecutive notifications about the
 * same record one row with a count ("3 comments on Edit"; `notifications_inbox_page`), one
 * continuous list ("Show older" at its foot, `AlertsFeed`; V5b-D). **Each keeps its whole text**, line
 * breaks included: it is what they need to do the work (owner 23 Dec 2026; the Owner's and Admins' lines
 * are `AlertLines`). An unread row sits one surface lighter with a red dot and a bold title; the actor's
 * photo leads every row (V5b-D, the approved pull-in sample). Drawn on the server first (`AlertsFeed`
 * renders it): the rows are plain links and work before hydration. A read shows at once on the device
 * (`NotificationRow`, `AlertsBar`) and never re-reads the page (owner decision 2026-10-01).
 */
export function NotificationList({
  rows,
  today,
  countedAt,
}: {
  rows: InboxRow[];
  today: string;
  /** When the server counted the unread ones: a read made on this device since shows at once. */
  countedAt: number;
}) {
  return (
    <div data-slot="notification-rows">
      {groupByDay(rows, today).map(({ group, label, rows: groupRows }) => (
        <section
          key={group}
          aria-labelledby={`alerts-${group}`}
          data-slot="notification-group"
          data-group={group}
          className={DAY}
        >
          <h2 id={`alerts-${group}`} className={DAY_HEADING}>
            {label}
          </h2>
          <ul aria-label={`Alerts: ${label}`} className={ALERT_LIST}>
            {groupRows.map((row) => (
              <NotificationRow
                key={row.id}
                id={row.id}
                unread={row.runUnread.length > 0}
                countedAt={countedAt}
                runSize={row.runSize}
              >
                <AlertTarget
                  id={row.id}
                  opens={row.link !== null}
                  runSize={row.runSize}
                  unread={row.runUnread.length > 0}
                  className={WHOLE_ALERT}
                >
                  <RowContent row={row} today={today} eager={rows.indexOf(row) < EAGER_ROWS} />
                </AlertTarget>
              </NotificationRow>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function RowContent({ row, today, eager }: { row: InboxRow; today: string; eager: boolean }) {
  const { title, count } = entryTitle(row);
  return (
    <>
      <span className={cn(DOT_SLOT, "h-7")}>{row.runUnread.length > 0 ? <UnreadDot /> : null}</span>
      <ActorFace actor={row.actor} eager={eager} className="mt-0.5" />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <span
            className={cn("min-w-0 text-sm break-words", CARD_ROW_TITLE)}
            data-slot="notification-title"
          >
            <span className="text-name min-w-0 font-medium group-data-[unread]/row:font-semibold">
              {twelveHourTimes(title)}
            </span>
          </span>
          <span className={cn("flex items-center gap-2", CARD_ROW_TRAILING)}>
            {count ? <RunCount count={count} /> : null}
            <time
              dateTime={row.createdAt}
              className="text-muted-foreground text-xs leading-5 tabular-nums"
            >
              {notificationWhen(row.createdAt, today)}
            </time>
          </span>
        </span>
        {row.body ? (
          <span
            className="text-muted-foreground text-xs break-words whitespace-pre-line"
            data-slot="notification-body"
          >
            {twelveHourTimes(row.body)}
          </span>
        ) : null}
      </span>
    </>
  );
}
