import { ChevronRightIcon, MailWarningIcon, MapPinIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { ListRow } from "@/core/ui/composites/list-row";
import { type AvatarPerson, PersonAvatar } from "@/core/ui/composites/person-avatar";
import { CARD_ROW_TITLE } from "@/core/ui/composites/row-metrics";
import { StatusBadge } from "@/core/ui/composites/status-badge";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import type { ISODate } from "@/core/time";

import { clockWord, dayWord } from "../domain/days";
import type { DayEvent } from "../domain/my-day";
import {
  type HeldEmails,
  heldEmailsLine,
  type Risk,
  riskWords,
  RISKS_SHOWN,
} from "../domain/today";
import { dueWhen, SEE_THE_WEEK_HREF, type WeekBlock, type WeekRow } from "../domain/week";

import { DashSection, LinkRow, RowList, ShowFirst } from "./blocks";

/**
 * The dashboards' day blocks (6A): event rows, the risk rows, "This week" and the clients'
 * counts. Server components only (the first-load budget, 6.0); see `blocks.tsx`.
 */

const EVENT_ROW =
  "focus-visible:ring-ring flex min-h-14 flex-wrap items-start gap-3 px-4 py-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset";

/** "10:00 am" or "All day", and the day word when the list spans days. */
function eventWhen(event: DayEvent, today: ISODate, withDay: boolean): string {
  const time = event.eventStartAt ? clockWord(event.eventStartAt) : "All day";
  return withDay ? `${dayWord(event.eventDate, today)} · ${time}` : time;
}

/**
 * Event tasks as rows: the time, the title, the location (decision 2), each opening the task. A
 * coordinator's freelancer's event says whose it is (`note`).
 */
export function EventRows<T extends DayEvent>({
  events,
  today,
  label,
  slot,
  note,
}: {
  events: readonly T[];
  today: ISODate;
  label: string;
  slot: string;
  note?: (event: T) => string | null;
}) {
  return (
    <RowList label={label} slot={slot}>
      {events.map((event) => {
        const who = note?.(event) ?? null;
        return (
          <li key={event.id} data-slot="event-row" data-task={event.id}>
            <DrillLink href={`/tasks/${event.id}`} className={EVENT_ROW}>
              <span className="text-muted-foreground w-24 shrink-0 pt-px text-xs tabular-nums">
                {eventWhen(event, today, true)}
              </span>
              <span className={cn("flex flex-col gap-0.5", CARD_ROW_TITLE)}>
                <span className="font-medium break-words">{event.title}</span>
                {event.location || who ? (
                  <span className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs break-words">
                    {event.location ? (
                      <span className="inline-flex items-center gap-1">
                        <MapPinIcon className="size-3 shrink-0" aria-hidden />
                        {event.location}
                      </span>
                    ) : null}
                    {who ? <span>{who}</span> : null}
                  </span>
                ) : null}
              </span>
              <ChevronRightIcon
                className="text-muted-foreground mt-0.5 size-4 shrink-0"
                aria-hidden
              />
            </DrillLink>
          </li>
        );
      })}
    </RowList>
  );
}

/**
 * One risk as a row (decisions 6, 10; PP-today-5): the one row anatomy (`ListRow`), the task or
 * person as the title, the plain-words reason on the muted meta line ("Asha hasn't noted it"),
 * and the reason as a chip on the right ("3 h late" red, "Not noted · 24 h" amber), then ›. The
 * person it is about (the overdue task's primary owner, the first not to note it, the one on leave
 * or unreachable) leads with their photo, from the directory the page already read (#89).
 */
function riskRow(
  risk: Risk,
  context: {
    nameOf: (id: string) => string;
    faceOf?: ((id: string) => AvatarPerson | undefined) | undefined;
    today: ISODate;
    now: Date;
    waitForTab?: string | undefined;
  },
): ReactNode {
  const words = riskWords(risk, context);
  // Only a task's row waits for the tab's prefetch (`tab-prefetch-gate.ts`).
  const waitForTab = words.href.startsWith("/tasks/") ? context.waitForTab : undefined;
  const face = context.faceOf?.(riskPersonId(risk) ?? "");
  const key =
    "taskId" in risk
      ? `${risk.kind}-${risk.taskId}-${"memberId" in risk ? risk.memberId : ""}`
      : `${risk.kind}-${risk.memberId}`;
  return (
    <ListRow
      key={key}
      slot="risk-row"
      data={{ "data-kind": words.icon }}
      href={words.href}
      {...(waitForTab ? { waitForTab } : {})}
      title={words.title}
      lead={face ? <PersonAvatar person={face} size={20} /> : undefined}
      meta={
        <span data-slot="risk-detail" className={RISK_DETAIL}>
          {words.detail}
        </span>
      }
      chips={
        <StatusBadge
          status={words.icon}
          tone={words.tone}
          label={words.chip}
          className="whitespace-nowrap"
        />
      }
    />
  );
}

/**
 * A risk's reason: one line with an ellipsis, as every row that opens; where the row is in its
 * large-text shape (`ListRow`, under 18rem) it wraps, so the reason is read in full, never cut or
 * past the edge (§14.2 i; fix-taps-text, 22 Dec 2026).
 */
const RISK_DETAIL =
  "block truncate @max-[18rem]/row:break-words @max-[18rem]/row:whitespace-normal";

/** Whom a risk is about: the person whose photo leads its row. */
function riskPersonId(risk: Risk): string | null {
  switch (risk.kind) {
    case "overdue":
      return risk.ownerId;
    case "not_noted":
      return risk.waiting[0]?.memberId ?? null;
    case "on_leave":
    case "unreachable":
      return risk.memberId;
  }
}

/**
 * Overdue and risks (the Owner, decision 6) or Issues (an Admin, decision 10): rows, the first
 * five, then "See all". The emails-held row (the Owner, decision 23) follows, outside the five.
 */
export function RiskRows({
  risks,
  held,
  empty,
  label,
  slot,
  nameOf,
  faceOf,
  today,
  now,
  waitForTab,
}: {
  risks: readonly Risk[];
  /** The Owner's held emails; null for an Admin. */
  held: HeldEmails | null;
  /** What shows when there is no row at all (null: the section is hidden by the caller). */
  empty: ReactNode;
  label: string;
  slot: string;
  nameOf: (id: string) => string;
  /** Each person's photo, from the directory the page already read (#89). */
  faceOf?: (id: string) => AvatarPerson | undefined;
  today: ISODate;
  now: Date;
  /** A task row's prefetch waits for this tab's (Today: "/tasks", `tab-prefetch-gate.ts`). */
  waitForTab?: string;
}) {
  const line = held ? heldEmailsLine(held) : null;
  if (risks.length === 0 && !line) return <>{empty}</>;
  const context = { nameOf, faceOf, today, now, waitForTab };
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {risks.length > 0 ? (
        <ShowFirst
          rows={risks.map((risk) => riskRow(risk, context))}
          shown={RISKS_SHOWN}
          label={label}
          slot={slot}
        />
      ) : null}
      {line ? (
        <RowList label="Emails held back">
          <LinkRow
            href="/settings/thresholds"
            slot="risk-emails-held"
            icon={<MailWarningIcon className="size-4" aria-hidden />}
            title={line.title}
            detail={line.detail}
          />
        </RowList>
      ) : null}
    </div>
  );
}

/**
 * The Owner's "This week" (the Today refresh, owner 2026-10-09, in the detailed layout of his
 * final note): `weekBlocks`' day blocks, each a heading ("Today", "Wed 14 Oct") over its rows, a
 * time on the left ("All day", "11:49 am", "Due") and the words on the right, each row opening
 * its task (an event) or the calendar's day; "See the week" only when rows were left out. The
 * section's header carries "Calendar ›" (`CalendarHeaderLink`); no separate calendar card.
 */
/** Which rows carry a chip: every deadline ("Due"), or only the exceptions (the Owner's Today, v3.2). */
export type WeekChips = "every-deadline" | "exceptions";

export function WeekBlocks({
  blocks,
  hidden,
  chips = "every-deadline",
  waitForTab,
}: {
  blocks: readonly WeekBlock[];
  hidden: number;
  chips?: WeekChips;
  /** A task row's prefetch waits for this tab's (Today: "/tasks", `tab-prefetch-gate.ts`). */
  waitForTab?: string | undefined;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2" data-slot="week-blocks">
      <ul
        aria-label="The next 7 days"
        className="border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border"
      >
        {blocks.map((block) => (
          <li
            key={block.date}
            data-slot="week-day"
            data-date={block.date}
            className="flex flex-col"
          >
            <div className="flex min-h-9 items-center px-4 pt-2 text-xs font-semibold">
              <span data-slot="week-day-label">{block.label}</span>
            </div>
            <ul className="flex flex-col pb-1">
              {block.rows.map((row) => (
                <li
                  key={row.key}
                  data-slot="week-row"
                  data-kind={row.kind}
                  className="@container/week-row"
                >
                  <WeekRowLink row={row} chips={chips} waitForTab={waitForTab} />
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      {hidden > 0 ? (
        <RowList label="The rest of the week">
          <LinkRow href={SEE_THE_WEEK_HREF} slot="today-see-the-week" title="See the week" tab />
        </RowList>
      ) : null}
    </div>
  );
}

/** v3.2: an exception's chip words and tone (the colour rule: red only for overdue). */
const EXCEPTION_CHIP = {
  overdue: { label: "Overdue", tone: "danger" },
  leave: { label: "On leave", tone: "attention" },
  holiday: { label: "Holiday", tone: "neutral" },
} as const;

/**
 * One row of a day: an event or a deadline drills into its task; the rest open the calendar
 * (another tab). `chips`: "every-deadline" (a "Due" chip on each deadline, PP-today-4) or, on the
 * Owner's Today since v3.2, "exceptions" (a chip only for overdue, on leave or a holiday; a plain
 * deadline shows its time only). v3.2 fix: › never wraps onto a line of its own (a laptop's narrow
 * column); the chip wraps under the title instead when the line is short. Large text on a phone
 * (§14.2 i; fix-taps-text, 22 Dec 2026): a row narrower than 16rem puts the time above the title;
 * a laptop's narrowest column (30% of 56rem) and a 320 px phone at the normal size stay wider.
 */
function WeekRowLink({
  row,
  chips,
  waitForTab,
}: {
  row: WeekRow;
  chips: WeekChips;
  waitForTab: string | undefined;
}) {
  const owner = chips === "exceptions";
  const chip = owner
    ? row.exception === "leave" && row.leave?.kind === "half_day"
      ? ({ label: "Half day", tone: "attention" } as const)
      : row.exception
        ? EXCEPTION_CHIP[row.exception]
        : null
    : row.kind === "due"
      ? ({ label: "Due", tone: "attention" } as const)
      : null;
  // v3.2.1 (owner-approved sample): on the Owner's Today one row per item, time | name or title |
  // one chip: a leave row is the person (its span's end under it), never "X on leave" beside an
  // "On leave" chip; a deadline's time column says "Due 6 pm".
  const when = owner && row.kind === "due" ? dueWhen(row.when) : row.when;
  const title = owner && row.leave ? row.leave.who : row.title;
  const detail = owner && row.leave ? row.leave.until : row.detail;
  const content = (
    <>
      {/* The time beside the words; under 16rem (large text on a phone) above them, or the time
          column leaves the title a letter's width and pushes its chip off the card. */}
      <span className="flex min-w-0 flex-1 items-center gap-3 @max-[16rem]/week-row:flex-col @max-[16rem]/week-row:items-stretch @max-[16rem]/week-row:gap-0.5">
        <span
          data-slot="week-row-when"
          className={cn(
            "text-muted-foreground shrink-0 text-xs tabular-nums @max-[16rem]/week-row:w-auto",
            owner ? "w-20" : "w-16",
          )}
        >
          {when}
        </span>
        {/* The title and its chip share the flexible part: the chip sits on the title's line while
            the title keeps 8 rem, and wraps under it when not (a narrow column, large text); the ›
            never wraps. */}
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 @max-[16rem]/week-row:flex-none">
          <span className="flex min-w-0 flex-1 basis-32 flex-col gap-0.5">
            <span data-slot="week-row-title" className="font-medium break-words">
              {title}
            </span>
            {detail ? (
              <span
                data-slot="week-row-detail"
                className="text-muted-foreground text-xs break-words"
              >
                {detail}
              </span>
            ) : null}
          </span>
          {chip ? (
            <span
              data-slot="week-row-chip"
              data-exception={row.exception ?? "due"}
              className="shrink-0"
            >
              <StatusBadge status={row.exception ?? "due"} tone={chip.tone} label={chip.label} />
            </span>
          ) : null}
        </span>
      </span>
      <ChevronRightIcon
        data-slot="week-row-chevron"
        className="text-muted-foreground size-4 shrink-0"
        aria-hidden
      />
    </>
  );
  const className =
    "focus-visible:ring-ring flex min-h-11 items-center gap-3 px-4 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset";
  return row.kind === "event" || row.kind === "due" ? (
    <DrillLink href={row.href} className={className} {...(waitForTab ? { waitForTab } : {})}>
      {content}
    </DrillLink>
  ) : (
    <Link href={row.href} className={cn("pressable-row", className)}>
      {content}
    </Link>
  );
}

/**
 * "This week" as a section (FINAL 8, major change 1): the day blocks under the heading, with
 * "Calendar ›" beside it. Nothing at all when the week holds nothing (FINAL 1: an empty section
 * takes no heading).
 */
export function ThisWeek({
  blocks,
  hidden,
  slot = "today-events",
  chips,
  waitForTab,
}: {
  blocks: readonly WeekBlock[];
  hidden: number;
  slot?: string;
  chips?: WeekChips;
  /** Its task rows' prefetch waits for this tab's (Today only, `tab-prefetch-gate.ts`). */
  waitForTab?: string;
}) {
  if (blocks.length === 0) return null;
  return (
    <DashSection title="This week" slot={slot} action={<CalendarHeaderLink />}>
      <WeekBlocks
        blocks={blocks}
        hidden={hidden}
        {...(chips ? { chips } : {})}
        waitForTab={waitForTab}
      />
    </DashSection>
  );
}

/**
 * Today's and My Day's two columns (major change 1, FINAL 8): the main column, then "This week".
 * A container query on the content width: **two columns from 896 px (56rem)** (owner 23 Oct, #89
 * comment 6370526089: a 1280 px laptop, whose content is about 960 px wide, shows the column;
 * the 1024 px asked for is wider than that), "This week" at most 30%
 * (`minmax(260px, 30%)`); below that one column, "This week" under the rest (under
 * "Overdue and risks"), full width, never squeezed and never hidden.
 */
export function DayColumns({
  main,
  week,
  slot = "day-main",
  loading,
  laptopOnly = false,
}: {
  main: ReactNode;
  week: ReactNode;
  /** The main column's `data-slot` ("owner-today"), for the screen's specs. */
  slot?: string;
  /** A loading screen's name ("Loading Today"): the main column is its busy status. */
  loading?: string;
  /**
   * "This week" only from the `md` breakpoint (the Tasks tab's "My tasks", PP-crew-7): the phone
   * keeps its one list, with nothing under it; My Day and Today show it on every width.
   */
  laptopOnly?: boolean;
}) {
  return (
    <div className="@container min-w-0" data-slot="day-columns">
      <div className="flex min-w-0 flex-col gap-6 @min-[56rem]:grid @min-[56rem]:grid-cols-[minmax(0,1fr)_minmax(260px,30%)] @min-[56rem]:items-start @min-[56rem]:gap-8">
        <div
          className="flex min-w-0 flex-col gap-6"
          data-slot={slot}
          {...(loading ? { role: "status", "aria-busy": true, "aria-label": loading } : {})}
        >
          {main}
        </div>
        {week ? (
          <aside
            aria-label="This week"
            className={cn("min-w-0", laptopOnly && "hidden md:block")}
            data-slot="day-week"
          >
            {week}
          </aside>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The Owner's Today, Attention: each Admin behind on deliverables (v3.2, v3.1's By Admin rule;
 * v3.2.1: the risk rows' two-line shape). Line 1 "Ravi's clients" ("Your clients" for the Owner's
 * own, `adminId` null), line 2 what it is, the count as the row's one red chip, then ›; it opens
 * the By Admin view.
 */
export function BehindRows({
  rows,
}: {
  rows: readonly { adminId: string | null; name: string | null; overdue: number }[];
}) {
  return (
    <RowList label="Behind on deliverables" slot="today-behind">
      {rows.map((row) => (
        <ListRow
          key={row.adminId ?? "yours"}
          slot="today-behind-row"
          href="/reports/client-work?view=admin"
          title={row.adminId === null ? "Your clients" : `${row.name ?? "An Admin"}'s clients`}
          meta="Deliverables overdue · By Admin"
          chips={
            <StatusBadge
              status="overdue"
              tone="danger"
              label={`${row.overdue} overdue`}
              className="whitespace-nowrap"
            />
          }
        />
      ))}
    </RowList>
  );
}

/** "Calendar ›" beside a section's heading: another tab, a 44px target on a 20px line. */
export function CalendarHeaderLink() {
  return <SectionHeaderLink href="/calendar" slot="open-calendar" label="Calendar" />;
}

/**
 * A section heading's own link on its right ("Calendar ›", "Approvals ›", "Everyone ›"): another
 * tab or the full list, muted, a 44px target (v3.2.1).
 */
export function SectionHeaderLink({
  href,
  slot,
  label,
}: {
  href: string;
  slot: string;
  label: string;
}) {
  return (
    <Link
      href={href}
      data-slot={slot}
      className="pressable focus-visible:ring-ring text-muted-foreground hover:text-foreground -my-3 inline-flex min-h-11 items-center gap-1 rounded-md px-1 text-sm font-medium outline-none focus-visible:ring-2"
    >
      {label}
      <ChevronRightIcon className="size-4 shrink-0" aria-hidden />
    </Link>
  );
}

/** "This week" while the page loads: its heading with "Calendar ›", then two day blocks. */
export function ThisWeekSkeleton() {
  return (
    <div aria-hidden className="flex min-w-0 flex-col gap-2" data-slot="loading-this-week">
      <div className="flex min-h-5 items-center justify-between gap-3">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-4 w-20" />
      </div>
      <ul className="border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border">
        {[0, 1].map((day) => (
          <li key={day} className="flex flex-col">
            <div className="flex min-h-9 items-center px-4 pt-2">
              <Skeleton className="h-3 w-16" />
            </div>
            <div className="flex min-h-11 items-center gap-3 px-4 py-1.5 pb-1">
              <Skeleton className="h-3 w-14 shrink-0" />
              <Skeleton className="h-4 w-40 max-w-full" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
