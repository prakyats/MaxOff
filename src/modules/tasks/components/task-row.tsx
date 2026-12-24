import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { KeepTogether } from "@/core/ui/composites/keep-together";
import {
  ListRow,
  ListRowSkeleton,
  rowTextClass,
  type RowWhole,
} from "@/core/ui/composites/list-row";
import { type AvatarPerson, PersonAvatar } from "@/core/ui/composites/person-avatar";
import { OnHoldBadge, type StatusTone, StatusBadge } from "@/core/ui/composites/status-badge";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { UnreadMarker } from "./unread-marker";

/**
 * One task in a list (4.5): the Tasks tab's groups, "Needs you" and the open tasks, Today and My
 * Day. **The one row anatomy** (`ListRow`, DESIGN §Decisions FINAL 5; V5b major change 9): the
 * title on one line (the task's page shows it in full) with the unread comments as a small muted
 * badge beside it (PP-admin-6, PP-crew-6), the deadline and whose it is on the muted meta line,
 * at most one line that says why it is here ("for Asha", "Asha hasn't noted it · 9 h"), then on
 * the right the chips (the reason, "Overdue" red or "Note it" amber, then the state; PP-tasks-2,
 * PP-admin-13) and ›. A drill-down to the task's page (ARCHITECTURE §14.2 b). A server component:
 * it draws nothing a phone has to hydrate. On the Admin's Today a row has the reason's chip alone
 * (owner 22 Dec 2026): no `status`, the state is on the task's page. The Crew's rows are `whole` on My
 * Day and on Tasks (name and line wrap, never cut), and an Admin's on Tasks on a phone (the same day).
 */
export function TaskRow({
  id,
  title,
  meta,
  status,
  statusLabel,
  tone,
  flag,
  note,
  unread = 0,
  person,
  onHold = false,
  whole = false,
  waitForTab,
}: {
  id: string;
  title: string;
  /** "Due Thu 1 Oct, 6:00 pm · Asha · Sharma Weddings". */
  meta: string;
  /** The task state (the chip's tone) and its word; left out, no state chip. */
  status?: string;
  statusLabel?: string;
  tone?: StatusTone;
  /** A chip before the state: "Overdue", "Note it", "High". */
  flag?: { label: string; tone: StatusTone } | null;
  /** Why the task is in this list, one line. */
  note?: ReactNode;
  /** The viewer's unread comments on it (`task_unread_counts()`). */
  unread?: number;
  /** The primary owner, from the directory the page already read: their photo leads (#89). */
  person?: AvatarPerson | undefined;
  /** On hold (v1.9 W8): the amber "On hold" chip stands for the state, and no flag shows. */
  onHold?: boolean;
  /**
   * The name and the meta line take the lines they need, never cut by the chips: `true` for the Crew,
   * whose rows also keep to two lines of note (owner 22 Dec 2026: "for the crew, everything should be
   * visible"), `"phone"` for an Admin's on a phone ("let the admin see the full … task name").
   */
  whole?: RowWhole;
  /** Its prefetch waits for this tab's (Today's rows: "/tasks", `ListRow`'s `waitForTab`). */
  waitForTab?: string;
}) {
  const reason = flag && !onHold ? flag : null;
  const cut = cn("block", rowTextClass(true, whole));
  return (
    <ListRow
      slot="task-row"
      data={{ "data-task": id }}
      href={`/tasks/${id}`}
      {...(waitForTab ? { waitForTab } : {})}
      whole={whole}
      // Block and cut themselves: an inline span would run on past its cut parent's box, reaching
      // past the screen's edge at large text (the `expectNoHorizontalScroll` sweep).
      title={
        <span
          data-slot="task-row-title"
          // Soft: it wraps, and the row's own title keeps it to two lines.
          className={cn(cut, "soft:overflow-visible soft:break-words soft:whitespace-normal")}
        >
          {title}
        </span>
      }
      titleBadge={<UnreadMarker count={unread} />}
      lead={person ? <PersonAvatar person={person} size={20} /> : undefined}
      meta={
        <span data-slot="task-row-meta" className={cut}>
          {whole ? <KeepTogether text={meta} /> : meta}
        </span>
      }
      note={
        note ? (
          <span data-slot="task-row-note" className={whole === true ? "line-clamp-2" : undefined}>
            {note}
          </span>
        ) : undefined
      }
      chips={
        reason || onHold || status !== undefined ? (
          <>
            {reason ? (
              <StatusBadge status={reason.label} tone={reason.tone} label={reason.label} />
            ) : null}
            {onHold ? (
              <OnHoldBadge />
            ) : status !== undefined ? (
              <StatusBadge
                status={status}
                {...(statusLabel !== undefined ? { label: statusLabel } : {})}
                {...(tone ? { tone } : {})}
              />
            ) : null}
          </>
        ) : undefined
      }
    />
  );
}

/** A list of `TaskRow`s under a heading: one bordered block, rows divided (§14.1 cards). */
export function TaskRowList({
  label,
  slot,
  children,
}: {
  label: string;
  slot?: string;
  children: ReactNode;
}) {
  return (
    <ul
      aria-label={label}
      data-slot={slot ?? "task-rows"}
      className="border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border"
    >
      {children}
    </ul>
  );
}

/**
 * The skeleton of a `TaskRowList` (ARCHITECTURE §14.1: a skeleton traces its screen): each row the
 * height, padding and lines of a `TaskRow` (`ListRowSkeleton`: the title with a chip and › on its
 * line, the meta line under both), `max-w-full` on the bars so they survive 200% text.
 */
export function TaskRowsSkeleton({
  rows,
  label,
  notes = 0,
  avatars = false,
  wrapped = false,
}: {
  rows: number;
  label: string;
  /** How many rows (the first ones) carry the third line ("Asha hasn't noted it · 9 h"). */
  notes?: number;
  /** Rows led by the primary owner's photo (`TaskRow`'s `person`). */
  avatars?: boolean;
  /** An Admin's rows on the Tasks tab (`whole="phone"`): names of two lines on a phone. */
  wrapped?: boolean;
}) {
  return (
    <ul
      aria-hidden
      data-slot="loading-task-rows"
      aria-label={label}
      className="border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border"
    >
      {Array.from({ length: rows }, (_, index) => (
        <ListRowSkeleton key={index} note={index < notes} lead={avatars} wrapped={wrapped} />
      ))}
    </ul>
  );
}

/** A section heading's skeleton ("Needs you · 2"), the height of the `h2` above a list. */
export function TaskSectionHeadingSkeleton() {
  return (
    <div className="flex h-5 min-w-0 items-center">
      <Skeleton className="h-4 w-28 max-w-full" />
    </div>
  );
}
