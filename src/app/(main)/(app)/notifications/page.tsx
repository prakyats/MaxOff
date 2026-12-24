import { BellIcon, CheckCheckIcon } from "lucide-react";
import type { Metadata } from "next";

import { requireMember } from "@/core/auth/server";
import { checkThenRead } from "@/core/lib/start-early";
import { listInboxPage, readUnread } from "@/core/notifications/inbox";
import { can } from "@/core/permissions";
import { todayIST } from "@/core/time";
import { EmptyState } from "@/core/ui/composites/empty-state";
import { PageHeader } from "@/core/ui/composites/page-header";
import { alertsFilterFrom, calmPage } from "@/modules/notifications-center";
import { AlertsBar } from "@/modules/notifications-center/components/alerts-bar";
import { AlertLinesFeed, AlertsFeed } from "@/modules/notifications-center/components/alerts-feed";
import { FreshOnReturn } from "@/modules/notifications-center/components/fresh-on-return";

export const metadata: Metadata = { title: "Alerts" };

/**
 * Alerts (task 5.1, kickoff 5 decision 4; 5B decision 10; V5b-D; owner 23 Dec 2026): every role's own
 * notifications, newest first, as **one continuous list**, opened from the bell. One row of controls (All |
 * Unread with how many, and Mark all read), then the day groups, and "Show older" at the foot (keyset
 * pages), so nothing above it moves. **The Owner and Admins** (whoever reads the team) get a line an alert,
 * one person's alerts of one kind on one day on one line; **the Crew** every alert's whole text. The reads
 * are the member's own (RLS), started with the session read (§19); the hourglass and the short names come
 * with the same one.
 */
export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { show } = await searchParams;
  const filter = alertsFilterFrom(show);
  // The reads start with the session read; the member check is awaited first (§19).
  const [member, [listing, unread]] = await checkThenRead(
    requireMember(),
    Promise.all([listInboxPage({ unreadOnly: filter === "unread" }), readUnread()]),
  );
  // One drawing of the list: a server render (a filter, a refresh) starts it from the newest.
  const renderId = crypto.randomUUID();

  const feed = {
    unreadOnly: filter === "unread",
    today: todayIST(),
    countedAt: unread.countedAt,
  };

  return (
    <>
      <FreshOnReturn renderId={renderId} />
      <PageHeader title="Alerts" />
      <AlertsBar current={filter} unread={unread} listed={listing.rows.length > 0} />
      {listing.rows.length === 0 && filter === "all" ? (
        <EmptyState
          icon={BellIcon}
          title="Nothing yet"
          description="You'll get a note here when something needs you or one of your requests is decided."
        />
      ) : listing.rows.length === 0 ? (
        <EmptyState
          icon={CheckCheckIcon}
          title="You're all caught up"
          description="No unread alerts. All shows the ones you've read."
        />
      ) : can(member.role, "team.view") ? (
        <AlertLinesFeed key={renderId} {...calmPage(listing)} {...feed} />
      ) : (
        <AlertsFeed key={renderId} rows={listing.rows} next={listing.next} {...feed} />
      )}
    </>
  );
}
