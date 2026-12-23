import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { type ApprovalWaiting, CompactLine } from "@/core/ui/composites/compact-line";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { type AvatarPerson } from "@/core/ui/composites/person-avatar";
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
  // At large text the marker drops under the title; with none, the › keeps its place beside it.
  const className = cn(trailing ? "flex-wrap" : undefined, ROW);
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
        <Link href={href} className={cn("pressable-row", className)}>
          {content}
        </Link>
      ) : (
        <DrillLink href={href} className={className}>
          {content}
        </DrillLink>
      )}
    </li>
  );
}

/** The look of a card's last row, "See all 14" opening in place included (`ShowFirst`). */
const MORE_ROW =
  "text-muted-foreground focus-visible:ring-ring flex min-h-11 items-center justify-between gap-3 px-4 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-inset";

/**
 * A card's last row when it holds more than it shows: "+3 more", "See all 8", "See the week". Quiet, so
 * the rows above it lead (owner 22 Dec 2026). `tab`: another tab, else a drill-down (§14.2 b).
 */
export function MoreRow({
  href,
  slot,
  tab = false,
  children,
}: {
  href: string;
  slot: string;
  tab?: boolean;
  children: ReactNode;
}) {
  const content = (
    <>
      <span className="min-w-0 break-words">{children}</span>
      <ChevronRightIcon className="text-faint size-4 shrink-0" aria-hidden />
    </>
  );
  return (
    <li data-slot={slot}>
      {tab ? (
        <Link href={href} className={cn("pressable-row", MORE_ROW)}>
          {content}
        </Link>
      ) : (
        <DrillLink href={href} className={MORE_ROW}>
          {content}
        </DrillLink>
      )}
    </li>
  );
}

/**
 * One person's several approvals folded into one row of the Owner's Today Needs you (L8): the name,
 * what is waiting ("5 days proposed absent") and how long the oldest has waited, with Review, the
 * same outline as a single row's. The whole row opens Approvals, where each day is decided. Shaped as
 * the compact approval row beside it (`ApprovalGroup` layout "rows"), so the list reads as one.
 */
export function ApprovalPersonRow({
  href,
  name,
  person,
  detail,
  waiting,
}: {
  href: string;
  name: string;
  /** Their photo before the name, as the compact approval row beside it (#89). */
  person: AvatarPerson;
  detail: string;
  waiting: ApprovalWaiting | null;
}) {
  return (
    <li data-slot="approval-person-row" className="min-w-0">
      <Link
        href={href}
        className={cn(
          "pressable-row focus-visible:ring-ring flex min-w-0 items-center gap-x-3 pr-4 outline-none focus-visible:ring-2 focus-visible:ring-inset",
          APPROVAL_ROW_MIN_H,
          APPROVAL_ROW_WRAP,
        )}
      >
        <span className={cn("flex items-center gap-2 py-2 pl-4", APPROVAL_ROW_WORDS)}>
          <CompactLine avatar={person} title={name} detail={detail} waiting={waiting} person />
        </span>
        {/* Drawn as the rows' buttons beside it, 44 px on a phone too (the whole row is the link). */}
        <span
          className={cn(
            buttonVariants({ variant: "secondary" }),
            APPROVAL_ROW_BUTTON,
            "h-11 md:h-8",
          )}
        >
          Review
        </span>
      </Link>
    </li>
  );
}

/** A fact row's box: 48 px on one line, taller where it stacks. */
const FACT_ROW = "flex min-h-12 items-center gap-3 px-4 py-2";

/**
 * A row of the Owner's Today that only opens (owner 22 Dec 2026): **a name, its one fact, ›**, the
 * same line as a Needs you row (`CompactLine`), with nothing to decide on it. Attention's rows, the
 * Owner's own tasks and the Owner's Tasks tab. `person` leads with the photo of whom it is about; when the title does not
 * name them, `personNamed` false says so to a screen reader and in the tooltip.
 */
export function FactRow({
  slot,
  kind,
  href,
  waitForTab,
  person,
  personNamed = false,
  lead,
  title,
  marker,
  fact,
  alert,
  data,
}: {
  slot: string;
  /** What the row is, for a screen's specs ("overdue", "not_noted"). */
  kind?: string;
  /** More `data-*` attributes on the row, for a screen's specs (`{ "data-task": id }`). */
  data?: { [key: `data-${string}`]: string | undefined };
  href: string;
  /** Its prefetch waits for this tab's (`tab-prefetch-gate.ts`; a task's row on Today). */
  waitForTab?: string | undefined;
  person?: AvatarPerson | undefined;
  personNamed?: boolean;
  /** In the photo's place when the row is about no one person (`RowMark`). */
  lead?: ReactNode;
  title: string;
  /** Beside the title: new comments. */
  marker?: ReactNode;
  /** Plain words ("Today, 4:30 pm"). */
  fact?: string;
  /** A dot and words: what is wrong ("17 h late" red, "Not noted · 24 h" amber). */
  alert?: { label: string; tone: "attention" | "danger" };
}) {
  const named = person && !personNamed ? person.name : null;
  return (
    <li {...data} data-slot={slot} data-kind={kind} className="min-w-0">
      <DrillLink
        href={href}
        {...(waitForTab ? { waitForTab } : {})}
        {...(named ? { title: named } : {})}
        className={cn(
          "focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset",
          FACT_ROW,
        )}
      >
        <CompactLine
          avatar={person}
          lead={lead}
          title={
            <>
              {title}
              {named ? <span className="sr-only">, {named}</span> : null}
            </>
          }
          marker={marker}
          detail={fact}
          waiting={alert}
        />
        <ChevronRightIcon className="text-faint size-4 shrink-0" aria-hidden />
      </DrillLink>
    </li>
  );
}

/**
 * `rows` skeleton rows of a `RowList` of `FactRow`s: the photo, the name and its fact, on one line
 * from 26 rem and the fact under the name on a phone (`CompactLine`), then ›.
 */
export function FactRowsSkeleton({ rows }: { rows: number }) {
  return (
    <ul
      aria-hidden
      data-slot="loading-fact-rows"
      className="border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border"
    >
      {Array.from({ length: rows }, (_, row) => (
        <li key={row}>
          {/* The row's box inside the divider, as the link's. */}
          <div className={FACT_ROW}>
            <span className="@container/line flex min-w-0 flex-1 items-center gap-3">
              <Skeleton className="size-7 shrink-0 rounded-full" />
              <span className="flex min-w-0 flex-1 flex-col @min-[26rem]/line:flex-row @min-[26rem]/line:justify-between">
                <span className="flex h-5 min-w-0 items-center">
                  <Skeleton className="h-3.5 w-44 max-w-full" />
                </span>
                <span className="flex h-5 min-w-0 items-center">
                  <Skeleton className="h-3.5 w-36 max-w-full" />
                </span>
              </span>
            </span>
            <Skeleton className="size-4 shrink-0" />
          </div>
        </li>
      ))}
    </ul>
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
 * One card: the first `shown` rows, then the rest behind a native "See all N", the card's last row
 * (decision 6: "5, then See all"; one card since 22 Dec 2026): a view control that opens in place,
 * adds no history and needs no script. It takes a row's height itself, so it comes only when it
 * hides two or more. `last` is the card's own last row, never behind it.
 */
export function ShowFirst({
  rows,
  shown,
  label,
  slot,
  last,
}: {
  rows: readonly ReactNode[];
  shown: number;
  label: string;
  slot: string;
  last?: ReactNode;
}) {
  const cut = rows.length > shown + 1 ? shown : rows.length;
  const first = rows.slice(0, cut);
  const rest = rows.slice(cut);
  return (
    <div
      data-slot={slot}
      className="border-border bg-card shadow-raised min-w-0 overflow-hidden rounded-lg border"
    >
      <ul aria-label={label} className="divide-border divide-y">
        {first}
        {rest.length === 0 ? last : null}
      </ul>
      {rest.length > 0 ? (
        <details className="group border-border border-t" data-slot={`${slot}-more`}>
          <summary
            className={cn(
              MORE_ROW,
              "pressable-row cursor-pointer list-none [&::-webkit-details-marker]:hidden",
            )}
          >
            <span className="group-open:hidden">See all {rows.length}</span>
            <span className="hidden group-open:inline">Show fewer</span>
            <ChevronRightIcon
              className="text-faint size-4 shrink-0 transition-transform group-open:rotate-90"
              aria-hidden
            />
          </summary>
          <ul
            aria-label={`${label}, the rest`}
            className="divide-border border-border divide-y border-t"
          >
            {rest}
          </ul>
        </details>
      ) : null}
      {rest.length > 0 && last ? (
        <ul aria-label={`${label}, last`} className="border-border border-t">
          {last}
        </ul>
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
