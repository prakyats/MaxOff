"use client";

import { type ReactNode, useState } from "react";

import type { Result } from "@/core/errors";
import type { InboxCursor, InboxRow } from "@/core/notifications/inbox";
import { ActionStatus } from "@/core/ui/action/action-status";
import { useAction } from "@/core/ui/action/use-action";
import { Button } from "@/core/ui/primitives/button";
import { describeError } from "@/core/ui/toast";

import { loadOlderAlerts, loadOlderLines } from "../actions/inbox";
import type { AlertLine } from "../domain/calm-lines";

import { AlertLines } from "./alert-lines";
import { NotificationList } from "./notification-list";

/**
 * Alerts as one continuous list (V5b-D, the approved pull-in sample): the first entries come with
 * the page, and "Show older" at the foot adds the next ones under them (keyset,
 * `notifications_inbox_page`), so the day groups (Today, Yesterday, Earlier this week, Older) run
 * on across loads and nothing above the button moves. A view control: it never adds history
 * (ARCHITECTURE §14.2 d). The page draws it with a fresh `key` on every server render, so a new
 * read starts it from the newest again.
 */
type Feed<Row> = {
  rows: Row[];
  next: InboxCursor | null;
  unreadOnly: boolean;
  today: string;
  countedAt: number;
};

/** The Crew's: every alert with its whole text. */
export function AlertsFeed({ today, countedAt, ...feed }: Feed<InboxRow>) {
  return (
    <Older {...feed} load={loadOlderAlerts}>
      {(rows) => <NotificationList rows={rows} today={today} countedAt={countedAt} />}
    </Older>
  );
}

/** The Owner's and an Admin's: a line an alert, one person's of one kind on one day on one line. */
export function AlertLinesFeed({ today, countedAt, ...feed }: Feed<AlertLine>) {
  return (
    <Older {...feed} load={loadOlderLines}>
      {(lines) => <AlertLines lines={lines} today={today} countedAt={countedAt} />}
    </Older>
  );
}

function Older<Row extends { id: string }>({
  rows: first,
  next: firstNext,
  unreadOnly,
  load,
  children,
}: Pick<Feed<Row>, "rows" | "next" | "unreadOnly"> & {
  load: (input: {
    before: InboxCursor;
    unreadOnly: boolean;
  }) => Promise<Result<{ rows: Row[]; next: InboxCursor | null }>>;
  children: (rows: Row[]) => ReactNode;
}) {
  const [older, setOlder] = useState<Row[]>([]);
  const [next, setNext] = useState<InboxCursor | null>(firstNext);
  const [problem, setProblem] = useState<string | null>(null);

  const more = useAction(
    async (before: InboxCursor) => {
      setProblem(null);
      const result = await load({ before, unreadOnly });
      if (!result.ok) {
        const summary = describeError(result.error);
        setProblem(summary.description ?? summary.title);
        return;
      }
      // A row already shown (a run that grew while the list was open) is never drawn twice.
      setOlder((current) => {
        const seen = new Set([...first, ...current].map((row) => row.id));
        return [...current, ...result.data.rows.filter((row) => !seen.has(row.id))];
      });
      setNext(result.data.next);
    },
    { resetKey: next ? `${next.at}|${next.id}` : null },
  );

  return (
    <>
      {children([...first, ...older])}
      {next ? (
        <div data-slot="alerts-more" className="mt-4 flex flex-col items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            data-slot="alerts-show-older"
            disabled={more.pending}
            onClick={() => more.run(next)}
          >
            {more.pending ? "Loading…" : "Show older"}
          </Button>
          <ActionStatus action={more} />
          {problem ? (
            <p role="status" className="text-destructive text-sm">
              {problem}
            </p>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
