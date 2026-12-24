"use client";

import { ChevronDownIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { cn } from "@/core/lib/utils";
import { useAnyUnreadShown } from "@/core/notifications/use-row-read";
import { WaitingSign } from "@/core/ui/composites/plain-list";
import { markLive } from "@/core/ui/navigation/attributes";

import { groupByDay } from "../domain/alerts";
import { alertEntries, type AlertEntry, type AlertLine } from "../domain/calm-lines";
import { notificationWhen } from "../domain/when";

import { ActorFace, AlertTarget, EAGER_ROWS, RunCount, UnreadDot } from "./alert-parts";
import { ALERT_LIST, DAY, DAY_HEADING, DOT_SLOT, LINE, LINE_WORDS } from "./alerts-list-layout";
import { NotificationRow } from "./notification-row";

/**
 * The Owner's and an Admin's alerts (owner 23 Dec 2026): the same days, newest first, the unread one shade
 * lighter with its dot; **a line an alert** (who did what, then the one more thing worth reading), an
 * hourglass on what still waits for the reader, and **one person's alerts of one kind on one day on one
 * line** ("Asha added 5 projects"). A tap opens those in place, each of them opens its own record. The
 * words come from the server (`calm-words.ts`); the Crew's alerts keep their whole text
 * (`NotificationList`).
 */
export function AlertLines({
  lines,
  today,
  countedAt,
}: {
  /** Newest first, as far as they are loaded. */
  lines: readonly AlertLine[];
  today: string;
  /** When the server counted the unread ones: a read made on this device since shows at once. */
  countedAt: number;
}) {
  const entries = alertEntries(lines);
  return (
    <div data-slot="notification-rows">
      {groupByDay(entries, today).map(({ group, label, rows }) => (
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
            {rows.map((entry) => {
              const shared = { today, countedAt, eager: entries.indexOf(entry) < EAGER_ROWS };
              return entry.kind === "one" ? (
                <OneLine key={entry.id} line={entry.line} {...shared} />
              ) : (
                <SeveralLines key={entry.id} entry={entry} {...shared} />
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

type Shared = { today: string; countedAt: number; eager: boolean };

function OneLine({
  line,
  today,
  countedAt,
  eager,
  under = false,
}: Shared & {
  line: AlertLine;
  /** Under its person's line, whose photo is already there. */
  under?: boolean;
}) {
  return (
    <NotificationRow id={line.id} unread={line.unread} countedAt={countedAt} runSize={line.runSize}>
      <AlertTarget
        id={line.id}
        opens={line.opens}
        runSize={line.runSize}
        unread={line.unread}
        className={LINE}
      >
        <span className={DOT_SLOT}>{line.unread ? <UnreadDot /> : null}</span>
        {under ? (
          <span aria-hidden className="w-7 shrink-0" />
        ) : (
          <ActorFace actor={line.actor} eager={eager} />
        )}
        {/* A very long text is cut only where it opens: all of it is one tap in. */}
        <Words title={line.title} detail={line.detail} waiting={line.waiting} cut={line.opens} />
        <span className="flex shrink-0 items-center gap-2">
          {line.count ? <RunCount count={line.count} /> : null}
          <When at={line.createdAt} today={today} />
        </span>
      </AlertTarget>
    </NotificationRow>
  );
}

/**
 * The lines opened since MaxOff was: going through "Asha added 5 projects" one by one, back finds it as it
 * was left. In the browser alone (only a tap writes it), and gone with the page's lifetime.
 */
const opened = new Set<string>();

/** One person's alerts of one kind that day. Opening them is a view: in place, and no history. */
function SeveralLines({
  entry,
  today,
  countedAt,
  eager,
}: Shared & { entry: Extract<AlertEntry, { kind: "many" }> }) {
  const [open, setOpen] = useState(() => opened.has(entry.id));
  const unread = useAnyUnreadShown(entry.lines, countedAt);
  const [newest] = entry.lines;
  function toggle() {
    if (open) opened.delete(entry.id);
    else opened.add(entry.id);
    setOpen(!open);
  }
  return (
    <>
      <li
        data-slot="notification-several"
        data-unread={unread ? "true" : undefined}
        className="group/row bg-row-read data-[unread]:bg-row-unread"
      >
        <button
          type="button"
          ref={markLive}
          data-hold-tap={`alerts-several:${newest?.id ?? entry.id}`}
          aria-expanded={open}
          onClick={toggle}
          className={cn(
            LINE,
            "pressable-row focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset",
          )}
        >
          <span className={DOT_SLOT}>
            <UnreadDot />
          </span>
          <ActorFace actor={newest?.actor ?? null} eager={eager} />
          <Words
            title={entry.title}
            detail={entry.detail}
            waiting={entry.lines.some((line) => line.waiting)}
            cut
          />
          <span className="flex shrink-0 items-center gap-2">
            <ChevronDownIcon
              aria-hidden
              className={cn(
                "text-muted-foreground size-4 motion-safe:transition-transform",
                open && "rotate-180",
              )}
            />
            <When at={entry.createdAt} today={today} />
          </span>
        </button>
      </li>
      {open
        ? entry.lines.map((line) => (
            <OneLine
              key={line.id}
              line={line}
              today={today}
              countedAt={countedAt}
              eager={false}
              under
            />
          ))
        : null}
    </>
  );
}

/** The title and its detail: on one line on a laptop where both fit, else under each other, as on a phone. */
function Words({
  title,
  detail,
  waiting,
  cut,
}: {
  title: string;
  detail: string | null;
  waiting: boolean;
  cut: boolean;
}): ReactNode {
  return (
    <span className={LINE_WORDS}>
      <span className="flex max-w-full min-w-0 items-center gap-2">
        <span
          data-slot="notification-title"
          className="text-name min-w-0 font-medium break-words group-data-[unread]/row:font-semibold"
        >
          {title}
        </span>
        {waiting ? <WaitingSign /> : null}
      </span>
      {detail ? (
        <span
          data-slot="notification-body"
          className={cn(
            "text-muted-foreground max-w-full min-w-0 text-xs break-words md:text-(length:--fact-size) md:leading-(--fact-line)",
            // As much as the whole width held in three lines: on a phone the time stands beside them.
            cut && "line-clamp-6 md:line-clamp-3",
          )}
        >
          {detail}
        </span>
      ) : null}
    </span>
  );
}

function When({ at, today }: { at: string; today: string }) {
  return (
    <time dateTime={at} className="text-muted-foreground text-xs leading-5 tabular-nums">
      {notificationWhen(at, today)}
    </time>
  );
}
