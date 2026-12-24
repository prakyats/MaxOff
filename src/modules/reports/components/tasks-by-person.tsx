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
  peopleQuery,
  personLine,
  type PersonTasks,
  type Subtotal,
} from "../domain/tasks-by-person";
import { ENGAGEMENT_LABELS, type Period, periodHref } from "../domain/work-report";
import { ReportHeading } from "./owner-reports";

/**
 * Tasks by person (v3.11; the locked design, page 6): one comparable row per person in two blocks
 * (Employees, Freelancers), each with its subtotal line. Colour: green on time, amber late, red only
 * for overdue now; everything else neutral. The drawn columns under one header where the block has room for
 * them (48rem of its own: a laptop, and a narrower window with the sidebar folded); below that a line a person, or every number with "All numbers" (owner 23 Dec 2026). Never money.
 */

/**
 * The row's columns, by the block's own width and not the window's (at 820 px they left the names no
 * room, 23 Dec 2026; v3.15 T1, owner 10 Dec 2026: short, plain, single-line headers):
 * person, Done, Open, Overdue, Sent back, First handed in, Noted within. The person column is at least
 * 155 px (owner's re-check, 8 Dec 2026) and shares the room Done leaves, so a name is whole (24 Dec 2026:
 * names were cut beside an empty stretch of Done); a longer one takes a second line.
 */
const COLS =
  "@3xl:grid @3xl:grid-cols-[minmax(calc(155px+var(--photo-grow)),var(--report-name-share))_minmax(0,1fr)_64px_72px_80px_112px_96px_16px] @3xl:items-center @3xl:gap-4";
const ROW_CLASS = cn(
  "flex min-h-14 min-w-0 flex-col gap-1.5 border-b border-border px-4 py-3 last:border-b-0 @3xl:px-5 @3xl:py-2.5",
  COLS,
);

/** A person's line below the table's width: the words sit under the name, beside the photo. */
const LINE_ROW = "@max-3xl:gap-0 @max-3xl:py-2.5";

/** Sort (Name · Open · Overdue): a view control, so it replaces the entry (§14.2 d). */
export function PeopleSortControl({
  period,
  sort,
  all = false,
}: {
  period: Period | null;
  sort: PeopleSort | null;
  /** "All numbers" stays on when the order changes. */
  all?: boolean;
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
                  href={periodHref(period, "/reports/people", peopleQuery(option, all))}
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

/**
 * Without the table: every number of a person, or back to a line each (owner 23 Dec 2026). A view control: the
 * period and the order stay, and no history is added (§14.2 d).
 */
export function AllNumbersLink({
  period,
  sort,
  all,
}: {
  period: Period;
  sort: PeopleSort;
  all: boolean;
}) {
  return (
    <ViewLink
      href={periodHref(period, "/reports/people", peopleQuery(sort, !all))}
      scroll={false}
      data-slot="people-all"
      className="text-muted-foreground hover:text-foreground focus-visible:ring-ring -my-3 inline-flex min-h-11 items-center rounded-sm text-xs underline-offset-4 outline-none hover:underline focus-visible:ring-2 @3xl:hidden"
    >
      {allNumbersWords(all)}
    </ViewLink>
  );
}

const allNumbersWords = (all: boolean) => (all ? "Fewer numbers" : "All numbers");

/** Open now: the count and a dot, red when any is overdue (v3.15 T1: "1 ●"). */
function OpenCount({ open, overdue }: { open: number; overdue: number }) {
  if (open === 0) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <b className="font-semibold">{open}</b>
      <i
        aria-hidden
        className={cn("block size-2 rounded-full", overdue > 0 ? "bg-danger" : "bg-neutral/55")}
      />
    </span>
  );
}

/** A number cell; "—" when there is nothing to show (v3.15 T1: never a grey bar). */
function Figure({ value, unit, bad }: { value: number | null; unit?: string; bad?: boolean }) {
  if (value === null) return <span className="text-muted-foreground">—</span>;
  return (
    <span className={cn(bad && value > 0 && "text-danger font-semibold")}>
      {unit ? `${value} ${unit}` : value}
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

function PersonRow({
  row,
  look,
  all,
}: {
  row: PersonTasks;
  look: PersonLook | undefined;
  /** Without the table: every number, not the line. */
  all: boolean;
}) {
  const handIn = days(row.handInHours);
  const noted = hours(row.notedInHours);
  const late = row.ownedCompleted - row.onTime;
  const line = personLine(row);
  return (
    <DrillLink
      href={`/people/${row.memberId}`}
      className={cn(ROW_CLASS, all ? undefined : LINE_ROW)}
      data-slot="person-row"
      data-member={row.memberId}
      aria-label={`${row.fullName}: ${row.ownedCompleted} done, ${row.openNow} open, ${row.overdueNow} overdue`}
    >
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
          <span className="block text-sm font-medium wrap-break-word" data-slot="person-name">
            {row.fullName}
          </span>
          {look?.roleLine ? (
            <small
              className={cn(
                "text-muted-foreground block truncate text-xs",
                all ? undefined : "@max-3xl:hidden",
              )}
            >
              {look.roleLine}
            </small>
          ) : null}
        </span>
      </span>
      {/* Laptop: Done is a number, its on-time · late split small beside it where it fits. */}
      <span className="hidden min-w-0 items-baseline gap-2 text-sm @3xl:flex">
        <b className="font-semibold">{row.ownedCompleted}</b>
        {row.ownedCompleted > 0 ? (
          <small className="text-muted-foreground hidden text-xs xl:inline">
            {row.onTime} on time · {late} late
            {row.helped > 0 ? ` · +${row.helped} helped` : ""}
          </small>
        ) : null}
      </span>
      <span className="hidden text-sm @3xl:block">
        <OpenCount open={row.openNow} overdue={row.overdueNow} />
      </span>
      <span className="hidden text-right text-sm @3xl:block">
        <Figure value={row.overdueNow} bad />
      </span>
      <span className="hidden text-right text-sm @3xl:block">
        <Figure value={row.revisionLoops} />
      </span>
      <span className="hidden text-right text-sm whitespace-nowrap @3xl:block">
        <Figure value={handIn} unit="d" />
      </span>
      <span className="hidden text-right text-sm whitespace-nowrap @3xl:block">
        <Figure value={noted} unit="h" />
      </span>
      <ChevronRightIcon className="text-muted-foreground hidden size-4 @3xl:block" aria-hidden />
      {/* Below the table's width: a line, or (All numbers) the counts and the facts line. */}
      {all ? (
        <>
          <span className="text-sm @3xl:hidden" data-slot="person-counts">
            {row.ownedCompleted} done · {row.openNow} open ·{" "}
            <span className={row.overdueNow > 0 ? "text-danger font-medium" : undefined}>
              {row.overdueNow} overdue
            </span>
          </span>
          <span className="text-muted-foreground text-xs @3xl:hidden" data-slot="person-facts">
            Sent back {row.revisionLoops} · First handed in {handIn === null ? "—" : `${handIn} d`}{" "}
            · Noted within {noted === null ? "—" : `${noted} h`}
          </span>
        </>
      ) : (
        <span
          className="text-muted-foreground soft:ml-11 -mt-1 ml-[2.375rem] text-sm @3xl:hidden"
          data-slot="person-counts"
        >
          {line.quiet}
          {line.overdue ? (
            <span className="text-danger font-medium">
              {line.quiet ? " · " : null}
              {line.overdue}
            </span>
          ) : null}
        </span>
      )}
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
        "text-muted-foreground border-border hidden border-b px-5 py-2 text-xs whitespace-nowrap @3xl:grid",
        COLS,
      )}
    >
      <span>Person</span>
      <span>Done</span>
      <span>Open</span>
      <span className="text-right">Overdue</span>
      <span className="text-right">Sent back</span>
      <span className="text-right">First handed in</span>
      <span className="text-right">Noted within</span>
      <span />
    </div>
  );
}

/** v3.15 T1: what the columns count, once, under the employees' table. */
export const PEOPLE_FOOTNOTE =
  "Done: tasks completed as primary owner (on time · late; tasks helped on are not added). First handed in: the typical days to the first hand-in. Noted within: the typical working hours before Task Noted.";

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
      {engagement === "permanent" ? <span>{total.revisionLoops} sent back for changes</span> : null}
    </p>
  );
}

/** One block: its heading (Sort on the employees'), the rows under the header, the subtotal. */
export function PeopleBlockView({
  block,
  looks,
  aside,
  all = false,
}: {
  block: PeopleBlock;
  /** Without the table: every number, not a line a person. */
  all?: boolean;
  /** The heading row's right side: Sort on the employees' block. */
  aside?: ReactNode;
  /** Job title and avatar by member id, from the directory read the page already makes. */
  looks: ReadonlyMap<string, PersonLook>;
}) {
  const title = ENGAGEMENT_LABELS[block.engagement];
  return (
    <div
      className="@container flex min-w-0 flex-col gap-2"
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
                look={looks.get(row.memberId)}
                all={all}
              />
            ))}
          </>
        ) : (
          <p className="text-muted-foreground px-4 py-3 text-sm">No tasks in this period.</p>
        )}
        <SubtotalLine engagement={block.engagement} total={block.total} />
      </div>
      {/* v3.15 T1: the long column meanings as a small footnote, once, under the employees'. */}
      {block.engagement === "permanent" && block.rows.length > 0 ? (
        <p
          className={cn("text-muted-foreground text-xs", all ? undefined : "@max-3xl:hidden")}
          data-slot="people-footnote"
        >
          {PEOPLE_FOOTNOTE}
        </p>
      ) : null}
    </div>
  );
}

function RowSkeleton({ all }: { all: boolean }) {
  return (
    <div
      className={cn(ROW_CLASS, all ? undefined : LINE_ROW)}
      aria-hidden
      data-slot="person-row-skeleton"
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <Skeleton className="soft:size-8.5 size-7 shrink-0 rounded-full" />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className={cn("h-3 w-16", all ? undefined : "@max-3xl:hidden")} />
        </span>
      </span>
      <Skeleton className="hidden h-3.5 w-8 @3xl:block" />
      <Skeleton className="hidden h-3.5 w-6 @3xl:block" />
      <Skeleton className="hidden h-3.5 w-4 justify-self-end @3xl:block" />
      <Skeleton className="hidden h-3.5 w-4 justify-self-end @3xl:block" />
      <Skeleton className="hidden h-3.5 w-8 justify-self-end @3xl:block" />
      <Skeleton className="hidden h-3.5 w-8 justify-self-end @3xl:block" />
      <span className="hidden size-4 @3xl:block" />
      <span
        className={cn(
          "flex h-5 min-w-0 items-center @3xl:hidden",
          all ? undefined : "soft:ml-11 -mt-1 ml-[2.375rem]",
        )}
      >
        <Skeleton className="h-3.5 w-44" />
      </span>
      {all ? (
        <span className="flex h-4 min-w-0 items-center @3xl:hidden">
          <Skeleton className="h-3 w-64 max-w-full" />
        </span>
      ) : null}
    </div>
  );
}

/** The employees' heading's right side: Sort, then All numbers. */
export const PEOPLE_ASIDE = "flex min-w-0 flex-wrap items-center gap-x-4";

/** The employees' block while it reads: its heading, four rows of the row's shape, the subtotal. */
export function PeopleBlockSkeleton({ id, all = false }: { id: string; all?: boolean }) {
  return (
    <div className="@container flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3">
        <ReportHeading id={id}>{ENGAGEMENT_LABELS.permanent}</ReportHeading>
        <span className={PEOPLE_ASIDE}>
          <PeopleSortControl period={null} sort={null} />
          {/* The link's words unseen, so Sort wraps where the page's does. */}
          <span aria-hidden className="text-xs @3xl:hidden">
            <span className="bg-muted rounded-md text-transparent select-none motion-safe:animate-pulse">
              {allNumbersWords(all)}
            </span>
          </span>
        </span>
      </div>
      <div className="border-border bg-card min-w-0 overflow-hidden rounded-lg border">
        <div className={cn("border-border hidden border-b px-5 py-2 @3xl:grid", COLS)}>
          <span className="flex h-4 items-center">
            <Skeleton className="h-3 w-16" />
          </span>
        </div>
        {[0, 1, 2, 3].map((row) => (
          <RowSkeleton key={row} all={all} />
        ))}
        <div className="bg-muted/40 flex h-[42px] min-w-0 items-center px-4">
          <Skeleton className="h-3 w-64" />
        </div>
      </div>
    </div>
  );
}
