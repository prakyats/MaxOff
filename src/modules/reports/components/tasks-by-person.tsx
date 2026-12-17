import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { PersonAvatar } from "@/core/ui/composites/person-avatar";
import { ViewLink } from "@/core/ui/composites/view-link";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import {
  type PeopleBlock,
  type PeopleSort,
  PEOPLE_SORTS,
  PEOPLE_SORT_LABELS,
  type PersonTasks,
  type Subtotal,
} from "../domain/tasks-by-person";
import { ENGAGEMENT_LABELS, type Period, periodHref } from "../domain/work-report";
import { ReportHeading } from "./owner-reports";

/**
 * Tasks by person (v3.11; the locked design, page 6): one comparable row per person in two blocks
 * (Employees, Freelancers), each with its subtotal line. Colour: green on time, amber late, red only
 * for overdue now; everything else neutral. Phone: a stacked row; md and up: the drawn columns under
 * one header. Never money.
 */

/**
 * The row's columns from md up, as drawn: person, completed, own on time, open, loops, hand-in,
 * noted. The person column is 155 px, not the drawing's 170: a real 1280 px window loses ~15 px to
 * the scrollbar (the drawing's frame has none), and the person column gives it back so "Completed as
 * primary owner…" keeps the drawing's ~133 px and its three lines (owner's re-check, 8 Dec 2026).
 */
const COLS =
  "md:grid md:grid-cols-[minmax(0,155px)_minmax(0,1fr)_90px_minmax(0,150px)_50px_110px_100px_16px] md:items-center md:gap-4";
const ROW_CLASS = cn(
  "flex min-h-14 min-w-0 flex-col gap-1.5 border-b border-border px-4 py-3 last:border-b-0 md:px-5 md:py-2.5",
  COLS,
);
const DOT_LIMIT = 12;
const DOT_CAP = 60;

/** Sort (Name · Open · Overdue): a view control, so it replaces the entry (§14.2 d). */
export function PeopleSortControl({
  period,
  sort,
}: {
  period: Period | null;
  sort: PeopleSort | null;
}) {
  // As drawn: "Sort: Name · Open · Overdue" in the Employees heading; each word a 44 px tap area
  // that overlaps the 20 px heading row (negative margins), so the row keeps its height.
  return (
    <small
      className="text-muted-foreground flex min-w-0 flex-wrap items-center text-xs"
      data-slot="people-sort"
    >
      <span id="people-sort-label">Sort:</span>
      <nav aria-labelledby="people-sort-label" className="flex min-w-0 flex-wrap items-center">
        {PEOPLE_SORTS.map((option, index) => {
          const label = PEOPLE_SORT_LABELS[option];
          const className = cn(
            "-my-3 inline-flex min-h-11 min-w-11 items-center justify-center px-1 select-none",
            sort === option ? "text-foreground font-medium" : "hover:text-foreground",
          );
          return (
            <span key={option} className="flex items-center">
              {index > 0 ? <span aria-hidden>·</span> : null}
              {period === null ? (
                <span className={className}>{label}</span>
              ) : (
                <ViewLink
                  href={periodHref(
                    period,
                    "/reports/people",
                    option === "name" ? undefined : `sort=${option}`,
                  )}
                  scroll={false}
                  aria-current={sort === option ? "page" : undefined}
                  className={cn(
                    className,
                    "focus-visible:ring-ring rounded-sm outline-none focus-visible:ring-2",
                  )}
                >
                  {label}
                </ViewLink>
              )}
            </span>
          );
        })}
      </nav>
    </small>
  );
}

function OpenDots({ open, overdue }: { open: number; overdue: number }) {
  if (open === 0) return <span className="text-muted-foreground text-xs">No open tasks</span>;
  // A phone shows the first 12 with "+n"; from md up the dots alone carry the count (as drawn), so
  // every one is drawn there, wrapping (capped so a runaway count cannot flood the row).
  const shown = Math.min(open, DOT_CAP);
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span
        role="img"
        aria-label={overdue ? `${open} open, ${overdue} overdue` : `${open} open`}
        className="flex flex-wrap gap-1"
      >
        {Array.from({ length: shown }, (_, index) => (
          <i
            key={index}
            className={cn(
              "block size-2 rounded-full",
              index < overdue ? "bg-danger" : "bg-muted-foreground/40",
              index >= DOT_LIMIT && "hidden md:block",
            )}
          />
        ))}
      </span>
      {/* As drawn: "n open" on a phone only; dots alone from md up. */}
      <span className="text-muted-foreground shrink-0 text-xs md:hidden">
        {open > DOT_LIMIT ? `+${open - DOT_LIMIT} · ` : ""}
        {open} open
      </span>
    </span>
  );
}

function CompletedBar({ row, max }: { row: PersonTasks; max: number }) {
  const late = row.ownedCompleted - row.onTime;
  return (
    <span className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5">
      <span
        role="img"
        aria-label={`${row.ownedCompleted} completed, ${row.onTime} on time, ${late} late`}
        className="flex h-2 min-w-0 overflow-hidden rounded-full"
      >
        <span className="bg-success" style={{ width: `${(row.onTime / max) * 100}%` }} />
        <span className="bg-attention" style={{ width: `${(late / max) * 100}%` }} />
      </span>
      <span className="text-muted-foreground text-xs">
        <b className="text-foreground font-semibold">{row.ownedCompleted}</b> done
        {row.helped > 0 ? ` · +${row.helped} helped` : ""}
      </span>
    </span>
  );
}

/** A thin bar and its value, as drawn for First hand-in and Noted in ("2.3 d", "6 h"). */
function MiniBar({ value, max, unit }: { value: number | null; max: number; unit: "d" | "h" }) {
  return (
    <span className="hidden grid-cols-[1fr_44px] items-center gap-2 text-right text-sm md:grid">
      <span className="bg-neutral-soft h-1.5 overflow-hidden rounded-full">
        {value === null ? null : (
          <span
            className="bg-neutral block h-full rounded-full"
            style={{ width: `${Math.min(100, (value / max) * 100)}%` }}
          />
        )}
      </span>
      <span className="whitespace-nowrap">{value === null ? "—" : `${value} ${unit}`}</span>
    </span>
  );
}

/** Hours as the drawing writes them: first hand-in in days, noted in in hours, one decimal. */
function days(hours: number | null): number | null {
  return hours === null ? null : Math.round((hours / 24) * 10) / 10;
}
function hours(value: number | null): number | null {
  return value === null ? null : Math.round(value * 10) / 10;
}

/** What the page knows of a person from the directory read: the role line and the photo. */
export type PersonLook = {
  /** The line under the name, as drawn: "Admin", "Crew" or "Freelancer". */
  roleLine: string | null;
  /** The photo when they have one, initials otherwise (owner, 8 Dec 2026). */
  avatarFileId: string | null;
};

export type RowScale = { done: number; handInDays: number; notedHours: number };

function PersonRow({
  row,
  scale,
  look,
}: {
  row: PersonTasks;
  scale: RowScale;
  look: PersonLook | undefined;
}) {
  const handIn = days(row.handInHours);
  const noted = hours(row.notedInHours);
  return (
    <DrillLink
      href={`/people/${row.memberId}`}
      className={ROW_CLASS}
      data-slot="person-row"
      data-member={row.memberId}
      aria-label={`${row.fullName}: ${row.ownedCompleted} done, ${row.openNow} open, ${row.overdueNow} overdue`}
    >
      <span className="flex min-w-0 items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2.5">
          <PersonAvatar
            person={{
              id: row.memberId,
              name: row.fullName,
              avatarFileId: look?.avatarFileId ?? null,
            }}
            size={28}
          />
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium" data-slot="person-name">
              {row.fullName}
            </span>
            {look?.roleLine ? (
              <small className="text-muted-foreground block truncate text-xs">
                {look.roleLine}
              </small>
            ) : null}
          </span>
        </span>
        {row.overdueNow > 0 ? (
          <span className="text-danger shrink-0 text-xs md:hidden">{row.overdueNow} overdue</span>
        ) : null}
      </span>
      <CompletedBar row={row} max={scale.done} />
      <span className="hidden text-right text-sm whitespace-nowrap md:block">
        <b className="font-semibold">{row.onTime}</b>{" "}
        <span className="text-muted-foreground">of {row.ownedCompleted}</span>
      </span>
      <OpenDots open={row.openNow} overdue={row.overdueNow} />
      <span className="hidden text-right text-sm md:block">{row.revisionLoops || "—"}</span>
      <MiniBar value={handIn} max={scale.handInDays} unit="d" />
      <MiniBar value={noted} max={scale.notedHours} unit="h" />
      <ChevronRightIcon className="text-muted-foreground hidden size-4 md:block" aria-hidden />
      <span className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs md:hidden">
        <span>
          <b className="text-foreground font-semibold">{row.onTime}</b> of {row.ownedCompleted} own
          on time
        </span>
        <span>
          {row.revisionLoops > 0 ? (
            <>
              <b className="text-foreground font-semibold">{row.revisionLoops}</b> revision loops
            </>
          ) : (
            "no revision loops"
          )}
        </span>
        <span>
          first hand-in{" "}
          <b className="text-foreground font-semibold">{handIn === null ? "—" : `${handIn} d`}</b>
        </span>
        <span>
          noted in{" "}
          <b className="text-foreground font-semibold">{noted === null ? "—" : `${noted} h`}</b>
        </span>
      </span>
    </DrillLink>
  );
}

/**
 * A row with its anchor (`#person-‹id›`, Month's "‹Name›'s tasks", v3.12): a zero-height marker just
 * above the row, so the row itself is never the scroll target and keeps its own border (owner's
 * walk, 8 Dec 2026: arriving left a white line under the row). It lands 16 px clear of the sticky
 * bar at every width: the phone's page header bar (`PageHeader`: 44 px + border + safe area) and the
 * laptop's top bar (`--app-top-bar-h`), so the name and photo show.
 */
function PersonRowAnchored(props: Parameters<typeof PersonRow>[0]) {
  return (
    <>
      <span
        id={`person-${props.row.memberId}`}
        aria-hidden
        className="block h-0 scroll-mt-[calc(var(--app-safe-top)+2.75rem+1px+1rem)] md:scroll-mt-[calc(var(--app-top-bar-h)+1rem)]"
        data-slot="person-anchor"
      />
      <PersonRow {...props} />
    </>
  );
}

function Header() {
  return (
    <div
      aria-hidden
      className={cn(
        "text-muted-foreground border-border hidden border-b px-5 py-2 text-xs md:grid",
        COLS,
      )}
    >
      <span>Person</span>
      <span>Completed as primary owner: on time · late (+ helped, not summed)</span>
      <span className="text-right">Own on time</span>
      <span>Open now (red = overdue)</span>
      <span className="text-right">Loops</span>
      <span className="text-right">First hand-in</span>
      <span className="text-right">Noted in</span>
      <span />
    </div>
  );
}

/** The block's subtotal line: the employees' equals the landing's Tasks card. */
export function SubtotalLine({
  engagement,
  total,
}: {
  engagement: PeopleBlock["engagement"];
  total: Subtotal;
}) {
  const late = total.ownedCompleted - total.onTime;
  return (
    <p
      className="bg-muted/40 flex flex-wrap gap-x-4 gap-y-1 px-4 py-3 text-xs"
      data-slot="people-subtotal"
    >
      <span>
        {ENGAGEMENT_LABELS[engagement]}:{" "}
        {engagement === "permanent" ? (
          <>
            <b>{total.dueDone}</b> of {total.due} due done
          </>
        ) : (
          <>
            <b>{total.ownedCompleted}</b> done
          </>
        )}
      </span>
      <span>
        <b>{total.onTime}</b> on time · {late} late
      </span>
      <span>
        <b>{total.openNow}</b> open
      </span>
      <span className={total.overdueNow > 0 ? "text-danger" : "text-muted-foreground"}>
        {total.overdueNow} overdue
      </span>
      {engagement === "permanent" ? <span>{total.revisionLoops} revision loops</span> : null}
    </p>
  );
}

/** One block: its heading (Sort on the employees'), the rows under the header, the subtotal. */
export function PeopleBlockView({
  block,
  looks,
  aside,
}: {
  block: PeopleBlock;
  /** The heading row's right side: Sort on the employees' block. */
  aside?: ReactNode;
  /** Job title and avatar by member id, from the directory read the page already makes. */
  looks: ReadonlyMap<string, PersonLook>;
}) {
  const scale: RowScale = {
    done: Math.max(1, ...block.rows.map((row) => row.ownedCompleted)),
    handInDays: Math.max(0.1, ...block.rows.map((row) => days(row.handInHours) ?? 0)),
    notedHours: Math.max(0.1, ...block.rows.map((row) => hours(row.notedInHours) ?? 0)),
  };
  const title = ENGAGEMENT_LABELS[block.engagement];
  return (
    <div
      className="flex min-w-0 flex-col gap-2"
      data-slot="people-block"
      data-engagement={block.engagement}
    >
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3">
        <ReportHeading id={`people-${block.engagement}`}>{title}</ReportHeading>
        {block.engagement === "freelance" ? (
          <small className="text-muted-foreground text-xs">
            listed apart · not in the landing&apos;s totals
          </small>
        ) : (
          aside
        )}
      </div>
      <div className="border-border bg-card min-w-0 overflow-hidden rounded-lg border">
        {block.rows.length > 0 ? (
          <>
            {/* As drawn: the column header on the employees' card only. */}
            {block.engagement === "permanent" ? <Header /> : null}
            {block.rows.map((row) => (
              <PersonRowAnchored
                key={row.memberId}
                row={row}
                scale={scale}
                look={looks.get(row.memberId)}
              />
            ))}
          </>
        ) : (
          <p className="text-muted-foreground px-4 py-3 text-sm">No tasks in this period.</p>
        )}
        <SubtotalLine engagement={block.engagement} total={block.total} />
      </div>
    </div>
  );
}

function RowSkeleton() {
  return (
    <div className={ROW_CLASS} aria-hidden data-slot="person-row-skeleton">
      <span className="flex min-w-0 items-center gap-2.5">
        <Skeleton className="size-7 shrink-0 rounded-full" />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="h-3 w-16" />
        </span>
      </span>
      <span className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5">
        <Skeleton className="h-2 w-full rounded-full" />
        <Skeleton className="h-3 w-12" />
      </span>
      <Skeleton className="hidden h-3.5 w-12 md:block" />
      <span className="flex h-4 items-center gap-1">
        <Skeleton className="h-2 w-24 rounded-full" />
      </span>
      <Skeleton className="hidden h-3.5 w-6 md:block" />
      <Skeleton className="hidden h-3.5 w-12 md:block" />
      <Skeleton className="hidden h-3.5 w-10 md:block" />
      <span className="hidden size-4 md:block" />
      <span className="flex h-4 min-w-0 items-center md:hidden">
        <Skeleton className="h-3 w-56" />
      </span>
    </div>
  );
}

/** The employees' block while it reads: its heading, four rows of the row's shape, the subtotal. */
export function PeopleBlockSkeleton({ id }: { id: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3">
        <ReportHeading id={id}>{ENGAGEMENT_LABELS.permanent}</ReportHeading>
        <PeopleSortControl period={null} sort={null} />
      </div>
      <div className="border-border bg-card min-w-0 overflow-hidden rounded-lg border">
        <div className={cn("border-border hidden border-b px-5 py-2 md:grid", COLS)}>
          <Skeleton className="h-3 w-16" />
        </div>
        {[0, 1, 2, 3].map((row) => (
          <RowSkeleton key={row} />
        ))}
        <div className="bg-muted/40 flex h-[42px] min-w-0 items-center px-4">
          <Skeleton className="h-3 w-64" />
        </div>
      </div>
    </div>
  );
}
