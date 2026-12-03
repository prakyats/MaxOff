import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { CompactLine } from "@/core/ui/composites/compact-line";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { type AvatarPerson } from "@/core/ui/composites/person-avatar";
import { TabGatedLink } from "@/core/ui/composites/tab-gated-link";
import {
  APPROVAL_ROW_BUTTON,
  APPROVAL_ROW_MIN_H,
  APPROVAL_ROW_WORDS,
  APPROVAL_ROW_WRAP,
  CARD_ROW_TITLE,
  CARD_ROW_TRAILING,
} from "@/core/ui/composites/row-metrics";
import { buttonVariants } from "@/core/ui/primitives/button-variants";
import { Skeleton } from "@/core/ui/primitives/skeleton";

/**
 * The dashboards' building blocks (6A: My Day, the Owner's and the Admin's Today). **Server
 * components only**: these screens hold a first-load budget (6.0), so nothing here hydrates; a
 * row is a link (`DrillLink` for a drill-down, a plain `Link` for another tab) and "See all" is a
 * native `<details>` (a view control with no history and no script). Each block has a skeleton of
 * the same rows, heights and columns (ARCHITECTURE §14.1).
 */

/** A section: its heading ("Needs you · 3") and its rows. */
export function DashSection({
  title,
  slot,
  count,
  children,
  action,
  hint,
}: {
  title: string;
  slot: string;
  count?: number;
  children: ReactNode;
  /** One short muted line under the heading: what the section holds and what a tap does. */
  hint?: string;
  /** A neutral control beside the heading ("Suggest a task"). */
  action?: ReactNode;
}) {
  const id = `${slot}-title`;
  return (
    <section aria-labelledby={id} data-slot={slot} className="flex min-w-0 flex-col gap-2">
      <div className="flex min-h-5 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id={id} className="text-sm font-semibold">
          {title}
          {count !== undefined && count > 0 ? (
            <span className="text-muted-foreground font-normal"> · {count}</span>
          ) : null}
        </h2>
        {action}
      </div>
      {hint ? (
        <p className="text-muted-foreground -mt-1 text-xs break-words" data-slot={`${slot}-hint`}>
          {hint}
        </p>
      ) : null}
      {children}
    </section>
  );
}

/** A section heading's skeleton: the `h2`'s 20px line box. */
export function DashSectionHeadingSkeleton({ width = "w-28" }: { width?: string }) {
  return (
    <div className="flex h-5 min-w-0 items-center">
      <Skeleton className={cn("h-4 max-w-full", width)} />
    </div>
  );
}

/** One bordered block of rows, divided (§14.1 cards). */
export function RowList({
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
      data-slot={slot}
      className="border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border"
    >
      {children}
    </ul>
  );
}

const ROW =
  "focus-visible:ring-ring flex min-h-12 items-center gap-3 px-4 py-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset";

/**
 * A row that opens what it says (PRODUCT §2: every count or summary is tappable). `tab`: another
 * tab's screen (Tasks, Approvals, Calendar), a plain link; otherwise a drill-down.
 */
export function LinkRow({
  href,
  slot,
  icon,
  title,
  detail,
  trailing,
  tab = false,
}: {
  href: string;
  slot: string;
  icon?: ReactNode;
  title: ReactNode;
  /** A second, quieter line. */
  detail?: ReactNode;
  /** A marker before the chevron (a status dot). */
  trailing?: ReactNode;
  tab?: boolean;
}) {
  const content = (
    <>
      {icon ? <span className="text-muted-foreground shrink-0">{icon}</span> : null}
      <span className={cn("flex flex-col gap-0.5", CARD_ROW_TITLE)}>
        <span className="font-medium break-words">{title}</span>
        {detail ? (
          <span className="text-muted-foreground text-xs break-words">{detail}</span>
        ) : null}
      </span>
      {trailing ? <span className={CARD_ROW_TRAILING}>{trailing}</span> : null}
      <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
    </>
  );
  return (
    <li data-slot={slot}>
      {tab ? (
        <Link href={href} className={cn("pressable-row flex-wrap", ROW)}>
          {content}
        </Link>
      ) : (
        <DrillLink href={href} className={cn("flex-wrap", ROW)}>
          {content}
        </DrillLink>
      )}
    </li>
  );
}

/**
 * One person's several approvals folded into one row of the Owner's Today Needs you (L8): the
 * kind, the name, what is waiting ("5 days proposed absent") and how long the oldest has waited,
 * with Review, the same outline as a single row's. The whole row opens Approvals, where each day
 * is decided (Approve, Review, Approve all). Shaped as the compact approval row beside it
 * (`ApprovalGroup` layout "rows"), so the list reads as one.
 */
export function ApprovalPersonRow({
  href,
  kind,
  name,
  person,
  detail,
  waiting,
  action = "Review",
  slot = "approval-person-row",
  waitForTab,
}: {
  href: string;
  /** Its prefetch waits for this tab's (`TabGatedLink`; Today's own task rows). */
  waitForTab?: string;
  /** Left out, the row starts with its detail (an attendance row's state and day, v3.4). */
  kind?: string;
  name: string;
  /** The row's one button's words (v3.2: "Open" on the Owner's own task due today). */
  action?: string;
  slot?: string;
  /** Their photo before the name, as the compact approval row beside it (#89). */
  person?: AvatarPerson;
  detail: string;
  waiting: { label: string; tone: "muted" | "attention" | "danger" } | null;
}) {
  const className = cn(
    "focus-visible:ring-ring flex min-w-0 items-center gap-x-3 pr-4 outline-none focus-visible:ring-2 focus-visible:ring-inset",
    APPROVAL_ROW_MIN_H,
    APPROVAL_ROW_WRAP,
  );
  const content = (
    <>
      {/* v3.2: the one line of every Needs you row (`CompactLine`). */}
      <span className={cn("flex items-center gap-2 py-2 pl-4", APPROVAL_ROW_WORDS)}>
        <CompactLine kind={kind} avatar={person} title={name} detail={detail} waiting={waiting} />
      </span>
      <span className={cn(buttonVariants({ variant: "secondary" }), APPROVAL_ROW_BUTTON)}>
        {action}
      </span>
    </>
  );
  return (
    <li data-slot={slot} className="min-w-0">
      {waitForTab ? (
        <TabGatedLink
          href={href}
          waitForTab={waitForTab}
          className={cn("pressable-row", className)}
        >
          {content}
        </TabGatedLink>
      ) : (
        <Link href={href} className={cn("pressable-row", className)}>
          {content}
        </Link>
      )}
    </li>
  );
}

/** `rows` skeleton rows of a `RowList` of `LinkRow`s (`detail`: with the second line). */
export function LinkRowsSkeleton({
  rows,
  detail = false,
  trailing = false,
  slot,
}: {
  rows: number;
  detail?: boolean;
  trailing?: boolean;
  slot?: string;
}) {
  return (
    <ul
      aria-hidden
      data-slot={slot}
      className="border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border"
    >
      {Array.from({ length: rows }, (_, index) => (
        <li key={index} className={cn(ROW, "min-w-0")}>
          <span className={cn("flex flex-col gap-0.5", CARD_ROW_TITLE)}>
            <span className="flex h-5 min-w-0 items-center">
              <Skeleton className="h-4 w-48 max-w-full" />
            </span>
            {detail ? (
              <span className="flex h-4 min-w-0 items-center">
                <Skeleton className="h-3 w-36 max-w-full" />
              </span>
            ) : null}
          </span>
          {trailing ? <Skeleton className={cn("h-3 w-16", CARD_ROW_TRAILING)} /> : null}
          <Skeleton className="size-4 shrink-0 rounded-sm" />
        </li>
      ))}
    </ul>
  );
}

/** A quiet line of text under a section heading (an empty state, a holiday). */
export function QuietText({ slot, children }: { slot: string; children: ReactNode }) {
  return (
    <p data-slot={slot} className="text-muted-foreground text-sm">
      {children}
    </p>
  );
}

export function QuietTextSkeleton({ width = "w-48" }: { width?: string }) {
  return (
    <div aria-hidden className="flex h-5 min-w-0 items-center">
      <Skeleton className={cn("h-3.5 max-w-full", width)} />
    </div>
  );
}

/**
 * The first `shown` rows, then the rest behind a native "See all N" (decision 6: "5, then See
 * all"): a view control that opens in place, adds no history and needs no script.
 */
export function ShowFirst({
  rows,
  shown,
  label,
  slot,
}: {
  rows: readonly ReactNode[];
  shown: number;
  label: string;
  slot: string;
}) {
  const first = rows.slice(0, shown);
  const rest = rows.slice(shown);
  return (
    <div data-slot={slot} className="flex min-w-0 flex-col gap-2">
      <RowList label={label}>{first}</RowList>
      {rest.length > 0 ? (
        <details className="group flex min-w-0 flex-col gap-2" data-slot={`${slot}-more`}>
          <summary className="border-border bg-card text-foreground focus-visible:ring-ring pressable-row flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-sm font-medium outline-none focus-visible:ring-2 [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">See all {rows.length}</span>
            <span className="hidden group-open:inline">Show fewer</span>
            <ChevronRightIcon
              className="text-muted-foreground size-4 shrink-0 transition-transform group-open:rotate-90"
              aria-hidden
            />
          </summary>
          <div className="mt-2">
            <RowList label={`${label}, the rest`}>{rest}</RowList>
          </div>
        </details>
      ) : null}
    </div>
  );
}

/**
 * The date under the title on a phone (PP-phone-6), where the header's line of context does not
 * render: "Thursday, 22 October", muted, right under the title bar. The laptop has it in the
 * header's description.
 */
export function PhoneDateLine({ line }: { line: string }) {
  return (
    <p data-slot="day-date" className="text-muted-foreground -mt-1 mb-4 text-sm md:hidden">
      {line}
    </p>
  );
}
