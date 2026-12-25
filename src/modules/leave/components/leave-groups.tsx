"use client";

import { type ReactNode, useState } from "react";

import { cn } from "@/core/lib/utils";
import {
  FoldRow,
  PlainCard,
  PlainGroup,
  PlainGroups,
  PlainRow,
  WaitingSign,
} from "@/core/ui/composites/plain-list";
import { ReviewSheet } from "@/core/ui/composites/review-sheet";
import { StatusDot } from "@/core/ui/composites/status-badge";

import { ownLeaveGroups, ownLeaveRow } from "../domain/own-list";
import type { LeaveListEntry } from "../domain/requests";

import { entryTitle, EntryDetails } from "./leave-request-details";
import { OWN_LEAVE_COLUMNS, OWN_LEAVE_NAMES } from "./own-leave-layout";

/**
 * One page of a person's leave (owner 23 Dec 2026): **Coming up**, the nearest first, then **Past**, by date;
 * the ones they took back are the list's last line, folded, on every page and all of them. A row says the dates, what it is and where it stands; it
 * opens its panel, which holds the rest and what may still be done. Their own list (`OwnLeaveList`) and the
 * Owner's of them (`MemberLeaveList`) are these rows; each brings its panel's buttons.
 */
export function LeaveGroups({
  entries,
  today,
  label,
  forOwner = false,
  open,
  onOpen,
  actions,
}: {
  entries: LeaveListEntry[];
  today: string;
  /** The list's name to a screen reader. */
  label: string;
  /** The Owner reads someone else's: the same facts, turned around. */
  forOwner?: boolean;
  /** The one whose panel is open: held by the list, which closes it once something is done. */
  open: LeaveListEntry | null;
  onOpen: (id: string | null) => void;
  /** The open one's buttons; none when it is settled. */
  actions: ReactNode[];
}) {
  const [folded, setFolded] = useState(true);
  const { ahead, past, withdrawn } = ownLeaveGroups(entries, today);
  const row = (entry: LeaveListEntry) => (
    <Row
      key={entry.id}
      entry={entry}
      today={today}
      forOwner={forOwner}
      onOpen={() => onOpen(entry.id)}
    />
  );
  // Every page has all of them, so the number is always the whole one.
  const takenBack =
    withdrawn.length > 0 ? (
      <>
        <FoldRow
          slot="leave-withdrawn"
          open={!folded}
          onToggle={() => setFolded((value) => !value)}
        >
          {withdrawn.length} withdrawn
        </FoldRow>
        {folded ? null : withdrawn.map(row)}
      </>
    ) : null;
  return (
    <div role="group" aria-label={label}>
      <PlainGroups columns={OWN_LEAVE_COLUMNS}>
        {ahead.length > 0 ? (
          <PlainGroup id="leave-ahead" title="Coming up" inColumns names={OWN_LEAVE_NAMES}>
            {ahead.map(row)}
          </PlainGroup>
        ) : null}
        {past.length > 0 ? (
          <PlainGroup
            id="leave-past"
            title="Past"
            inColumns
            names={ahead.length > 0 ? undefined : OWN_LEAVE_NAMES}
          >
            {past.map(row)}
            {takenBack}
          </PlainGroup>
        ) : takenBack ? (
          // Nothing past on this page: they are not past for that, so the line stands on its own.
          <PlainCard
            slot="leave-taken-back"
            label={forOwner ? "Requests they took back" : "Requests you took back"}
            inColumns
          >
            {takenBack}
          </PlainCard>
        ) : null}
      </PlainGroups>
      <ReviewSheet
        open={open !== null}
        onOpenChange={(next) => (next ? undefined : onOpen(null))}
        title={open ? entryTitle(open) : ""}
        // Settled or past leave offers nothing: no empty foot under it.
        actions={actions.length > 0 ? actions : null}
      >
        {open ? <EntryDetails entry={open} today={today} forOwner={forOwner} /> : null}
      </ReviewSheet>
    </div>
  );
}

/** "Mon 28 Dec · Leave · 1 day · Waiting": in columns on a laptop, two lines on a phone. */
function Row({
  entry,
  today,
  forOwner,
  onOpen,
}: {
  entry: LeaveListEntry;
  today: string;
  forOwner: boolean;
  onOpen: () => void;
}) {
  const row = ownLeaveRow(entry, today, forOwner);
  if (!row) return null;
  const more = [row.about, row.note].filter(Boolean).join(" · ");
  return (
    <PlainRow slot="leave-row" id={entry.id} onOpen={onOpen} inColumns>
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5 @min-[38rem]/list:contents">
        <span
          data-slot="leave-row-dates"
          // Whole before anything else: a long standing goes under it on a phone.
          className="text-name min-w-0 flex-auto tabular-nums @min-[38rem]/list:whitespace-nowrap"
        >
          {row.dates}
        </span>
        <span className="text-muted-foreground order-last min-w-0 basis-full text-(length:--fact-size) leading-(--fact-line) @min-[38rem]/list:order-none">
          {row.what}
          {/* On a phone what a change is about stands with what it is; beside where it stands on a laptop. A
              narrow window or a small tablet has no room beside it, and says the rest here too. */}
          <span className="@min-[38rem]/list:hidden">
            {row.about ? ` · ${row.about}` : null}
            {row.note ? (
              <span data-slot="leave-row-more" className="hidden break-words md:inline">
                {" · "}
                {row.note}
              </span>
            ) : null}
          </span>
        </span>
        <span data-slot="leave-row-state" className="max-w-full min-w-0 shrink-0">
          {row.waiting ? <WaitingSign words="Waiting" className="align-top" /> : null}
          {row.word ? (
            <StatusDot
              status={row.status}
              label={row.word}
              className={cn("max-w-full align-top text-sm", row.quiet && "text-muted-foreground")}
            />
          ) : null}
          {more ? (
            <span
              data-slot="leave-row-note"
              className="text-muted-foreground hidden break-words @min-[38rem]/list:inline"
            >
              {row.waiting || row.word ? " · " : null}
              {more}
            </span>
          ) : null}
        </span>
      </span>
    </PlainRow>
  );
}
