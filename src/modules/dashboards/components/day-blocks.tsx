import { ChevronRightIcon, MailWarningIcon, MapPinIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { RowMark } from "@/core/ui/composites/compact-line";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { EmptyRow } from "@/core/ui/composites/empty-state";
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
import { agendaWords, SEE_THE_WEEK_HREF, type WeekBlock, type WeekRow } from "../domain/week";

import { DashSection, FactRow, LinkRow, MoreRow, RowList, ShowFirst } from "./blocks";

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
  return (
    <ListRow
      key={riskKey(risk)}
      slot="risk-row"
      data={{ "data-kind": words.icon }}
      href={words.href}
      {...(waitForTab ? { waitForTab } : {})}
      title={words.title}
      lead={face ? <PersonAvatar person={face} size={20} /> : undefined}
      // In full, on as many lines as it takes: the task's page doesn't say who is away.
      meta={
        <span data-slot="risk-detail" className="block break-words whitespace-normal">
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

function riskKey(risk: Risk): string {
  return "taskId" in risk
    ? `${risk.kind}-${risk.taskId}-${"memberId" in risk ? risk.memberId : ""}`
    : `${risk.kind}-${risk.memberId}`;
}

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
 * An Admin's Issues (decision 10): rows with their reason in words, the first five, then "See all".
 * The Owner's own list is `AttentionRows`.
 */
export function RiskRows({
  risks,
  label,
  slot,
  nameOf,
  faceOf,
  today,
  now,
  waitForTab,
}: {
  risks: readonly Risk[];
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
  const context = { nameOf, faceOf, today, now, waitForTab };
  return (
    <ShowFirst
      rows={risks.map((risk) => riskRow(risk, context))}
      shown={RISKS_SHOWN}
      label={label}
      slot={slot}
    />
  );
}

/**
 * The Owner's Attention (v3.2; owner 22 Dec 2026, the calm Today): **one card, one line a row**, a
 * name and what is wrong with it. First each Admin behind on deliverables ("Asha's clients · 2
 * overdue", opening By Admin), then the late tasks ("17 h late"), the ones not noted, leave clashes
 * and who can't be reached, and last the emails held back. Whom a task is about is their photo; who
 * else is on it, the client and the rest are one tap in. The first five risks, then "See all".
 */
export function AttentionRows({
  ownerId,
  behind,
  risks,
  held,
  nameOf,
  faceOf,
  today,
  now,
  waitForTab,
}: {
  /** The viewer: "Your clients" (`adminId` null) is led by their own photo. */
  ownerId: string;
  behind: readonly { adminId: string | null; overdue: number }[];
  risks: readonly Risk[];
  held: HeldEmails | null;
  /** Each person as the page's lists name them: the first name (`core/lib/short-name`). */
  nameOf: (id: string) => string;
  faceOf: (id: string) => AvatarPerson | undefined;
  today: ISODate;
  now: Date;
  waitForTab?: string;
}) {
  const emails = held ? heldEmailsLine(held) : null;
  const rows = [
    ...behind.map((row) => (
      <FactRow
        key={`behind-${row.adminId ?? "yours"}`}
        slot="today-behind-row"
        href="/reports/client-work?view=admin"
        person={faceOf(row.adminId ?? ownerId)}
        personNamed
        title={row.adminId === null ? "Your clients" : `${nameOf(row.adminId)}'s clients`}
        alert={{ label: `${row.overdue} overdue`, tone: "danger" }}
      />
    )),
    ...risks.map((risk) => {
      const words = riskWords(risk, { nameOf, today, now });
      return (
        <FactRow
          key={riskKey(risk)}
          slot="risk-row"
          kind={words.icon}
          href={words.href}
          waitForTab={words.href.startsWith("/tasks/") ? waitForTab : undefined}
          person={faceOf(riskPersonId(risk) ?? "")}
          // The person is the title, or named in a clash's own words.
          personNamed={risk.kind === "unreachable" || risk.kind === "on_leave"}
          title={words.title}
          alert={{ label: words.fact, tone: words.tone }}
        />
      );
    }),
    ...(emails
      ? [
          <FactRow
            key="emails"
            slot="risk-emails-held"
            href="/settings/thresholds"
            lead={
              <RowMark>
                <MailWarningIcon className="size-4" />
              </RowMark>
            }
            title={emails.title}
            fact={emails.fact}
          />,
        ]
      : []),
  ];
  return (
    <ShowFirst
      rows={rows}
      shown={behind.length + RISKS_SHOWN}
      label="Attention"
      slot="today-risk-rows"
    />
  );
}

/** How the week is drawn: the Crew's rows in full, or Today's agenda (when, and the name). */
export type WeekVariant = "full" | "agenda";

/**
 * "This week" (the Today refresh, owner 2026-10-09): `weekBlocks`' day blocks in one card, each a
 * heading ("Today", "Wed 14 Oct") over its rows, each row opening its task (an event, a deadline) or
 * the calendar's day; then "See the week", the card's last row, only when rows were left out.
 */
export function WeekBlocks({
  blocks,
  hidden,
  variant = "full",
  waitForTab,
}: {
  blocks: readonly WeekBlock[];
  hidden: number;
  variant?: WeekVariant;
  /** A task row's prefetch waits for this tab's (Today: "/tasks", `tab-prefetch-gate.ts`). */
  waitForTab?: string | undefined;
}) {
  const agenda = variant === "agenda";
  return (
    <div className="flex min-w-0 flex-col gap-2" data-slot="week-blocks">
      <ul
        aria-label="The next 7 days"
        className="border-border divide-border bg-card shadow-raised @container/week divide-y overflow-hidden rounded-lg border"
      >
        {blocks.map((block) => (
          <li
            key={block.date}
            data-slot="week-day"
            data-date={block.date}
            className="flex flex-col"
          >
            <div className={WEEK_HEADING}>
              <span data-slot="week-day-label">{block.label}</span>
            </div>
            <ul className={cn("flex flex-col", agenda ? "pb-1.5" : "pb-1")}>
              {block.rows.map((row) => (
                <li key={row.key} data-slot="week-row" data-kind={row.kind}>
                  <WeekRowLink row={row} agenda={agenda} waitForTab={waitForTab} />
                </li>
              ))}
            </ul>
          </li>
        ))}
        {agenda && hidden > 0 ? (
          <MoreRow href={SEE_THE_WEEK_HREF} slot="today-see-the-week" tab>
            See the week
          </MoreRow>
        ) : null}
      </ul>
      {!agenda && hidden > 0 ? (
        <RowList label="The rest of the week">
          <LinkRow href={SEE_THE_WEEK_HREF} slot="today-see-the-week" title="See the week" tab />
        </RowList>
      ) : null}
    </div>
  );
}

/** A day's heading, shared with its skeleton. */
const WEEK_HEADING = "flex min-h-9 items-center px-4 pt-2 text-xs font-semibold";
/**
 * A full row's box, and an agenda line's (44 px to tap on a phone, 32 px on a laptop; at very large
 * text the name goes under its time).
 */
const WEEK_ROW =
  "flex min-h-11 items-center gap-x-3 px-4 py-1.5 text-sm @max-[16rem]/week:flex-wrap";
const AGENDA_ROW =
  "flex min-h-11 items-start gap-x-2 px-4 py-3 text-sm md:min-h-8 md:py-1.5 @max-[16rem]/week:flex-col";
/** An agenda line's time column: "Due 11:30 am" on one line. */
const AGENDA_WHEN = "w-17 shrink-0";

/**
 * One row of a day: an event or a deadline drills into its task; the rest open the calendar (another
 * tab). The ›, where there is one, never wraps onto a line of its own (a laptop's narrow column).
 */
function WeekRowLink({
  row,
  agenda,
  waitForTab,
}: {
  row: WeekRow;
  agenda: boolean;
  waitForTab: string | undefined;
}) {
  const content = agenda ? <AgendaWords row={row} /> : <FullWords row={row} />;
  const className = cn(
    "focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset",
    agenda ? AGENDA_ROW : WEEK_ROW,
  );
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

/** The Crew's row: the time, the title over its place and client, a "Due" chip on a deadline, ›. */
function FullWords({ row }: { row: WeekRow }) {
  return (
    <>
      <span
        data-slot="week-row-when"
        className="text-muted-foreground w-16 shrink-0 text-xs tabular-nums @max-[16rem]/week:w-full"
      >
        {row.when}
      </span>
      {/* The title and its chip share the flexible part: the chip sits on the title's line while
          the title keeps 8 rem, and wraps under it when not (a narrow column, large text). */}
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
        <span className="flex min-w-0 flex-1 basis-32 flex-col gap-0.5">
          <span data-slot="week-row-title" className="font-medium break-words">
            {row.title}
          </span>
          {row.detail ? (
            <span data-slot="week-row-detail" className="text-muted-foreground text-xs break-words">
              {row.detail}
            </span>
          ) : null}
        </span>
        {row.kind === "due" ? (
          <span data-slot="week-row-chip" className="shrink-0">
            <StatusBadge status="due" tone="attention" label="Due" />
          </span>
        ) : null}
      </span>
      <ChevronRightIcon
        data-slot="week-row-chevron"
        className="text-muted-foreground size-4 shrink-0"
        aria-hidden
      />
    </>
  );
}

/** Today's agenda line (owner 22 Dec 2026: "a task name is enough"): when, then the name. */
function AgendaWords({ row }: { row: WeekRow }) {
  const { when, title } = agendaWords(row);
  return <WhenAndName when={when} title={title} />;
}

/** The two words of an agenda line, the time in its own column. */
function WhenAndName({ when, title }: { when: string; title: ReactNode }) {
  return (
    <>
      <span
        data-slot="week-row-when"
        className={cn("text-muted-foreground pt-0.5 text-xs tabular-nums", AGENDA_WHEN)}
      >
        {when}
      </span>
      <span data-slot="week-row-title" className="line-clamp-2 min-w-0 flex-1 break-words">
        {title}
      </span>
    </>
  );
}

/** One day of the Owner's open tasks (`AgendaTask`s in a `RowList`), headed as This week's days. */
export function AgendaDay({
  date,
  label,
  children,
}: {
  date: ISODate;
  label: string;
  children: ReactNode;
}) {
  return (
    <li data-slot="task-day" data-date={date} className="@container/week flex flex-col">
      <h3 className={WEEK_HEADING}>{label}</h3>
      <ul className="flex flex-col pb-1.5">{children}</ul>
    </li>
  );
}

/**
 * A task on an agenda (owner 22 Dec 2026, the Owner's Tasks): when, then the name, the same line as
 * Today's This week. New comments and one word, "Urgent" or "High", only when it has them; `state`, a
 * quiet word, only where the day would mislead (a task handed in, its day gone by: "Waiting for
 * check"). Who is on it is read out and on hover, the rest is on the task's page.
 */
export function AgendaTask({
  id,
  when,
  title,
  who,
  marker,
  flag,
  state,
}: {
  id: string;
  /** "11 am" for a shoot, "Due 6 pm" for a deadline. */
  when: string;
  title: string;
  who?: string | undefined;
  marker?: ReactNode;
  flag?: string | null;
  state?: string | null;
}) {
  return (
    <li data-slot="task-row" data-task={id}>
      <DrillLink
        href={`/tasks/${id}`}
        {...(who ? { title: who } : {})}
        className={cn(
          "focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset",
          AGENDA_ROW,
        )}
      >
        <WhenAndName
          when={when}
          title={
            <>
              {title}
              {who ? <span className="sr-only">, {who}</span> : null}
            </>
          }
        />
        {marker}
        {flag || state ? (
          <span className="flex shrink-0 flex-col items-end pt-0.5 text-xs">
            {flag ? <span className="text-attention">{flag}</span> : null}
            {state ? (
              <span data-slot="agenda-state" className="text-muted-foreground">
                {state}
              </span>
            ) : null}
          </span>
        ) : null}
      </DrillLink>
    </li>
  );
}

/**
 * "This week" as a section (FINAL 8, major change 1): the day blocks under the heading. The Crew's
 * has "Calendar ›" beside it; Today's agenda ends in "See the week" instead when there is more, and
 * Team today beside it has the Calendar. **With nothing ahead** Today's agenda is not drawn (FINAL 1:
 * an empty section takes no heading; Team today still fills the column); the Crew's says so in one
 * quiet line under its heading, so the column a laptop drew while loading is not left empty
 * (`DayColumns`' `besideOnly` keeps it off a phone).
 */
export function ThisWeek({
  blocks,
  hidden,
  slot = "today-events",
  variant = "full",
  waitForTab,
}: {
  blocks: readonly WeekBlock[];
  hidden: number;
  slot?: string;
  variant?: WeekVariant;
  /** Its task rows' prefetch waits for this tab's (Today only, `tab-prefetch-gate.ts`). */
  waitForTab?: string;
}) {
  if (blocks.length === 0 && variant === "agenda") return null;
  return (
    <DashSection
      title="This week"
      slot={slot}
      action={variant === "agenda" ? undefined : <CalendarHeaderLink />}
    >
      {blocks.length === 0 ? (
        <EmptyRow slot="week-empty">Nothing else this week.</EmptyRow>
      ) : (
        <WeekBlocks blocks={blocks} hidden={hidden} variant={variant} waitForTab={waitForTab} />
      )}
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
  besideOnly = false,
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
  /**
   * The second column only where it stands beside the list: the Crew's week with nothing in it, whose
   * one line fills the column on a laptop and would only add words under the list.
   */
  besideOnly?: boolean;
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
            className={cn(
              "min-w-0",
              besideOnly ? "hidden @min-[56rem]:block" : laptopOnly && "hidden md:block",
            )}
            data-slot="day-week"
          >
            {week}
          </aside>
        ) : null}
      </div>
    </div>
  );
}

/** "Calendar ›" beside a section's heading: another tab, muted, a 44px target on a 20px line. */
export function CalendarHeaderLink() {
  return (
    <Link
      href="/calendar"
      data-slot="open-calendar"
      className="pressable focus-visible:ring-ring text-muted-foreground hover:text-foreground -my-3 inline-flex min-h-11 items-center gap-1 rounded-md px-1 text-sm font-medium outline-none focus-visible:ring-2"
    >
      Calendar
      <ChevronRightIcon className="size-4 shrink-0" aria-hidden />
    </Link>
  );
}

/** One day of an agenda while it loads: its name, then its lines (`AGENDA_ROW`). */
function AgendaDaySkeleton({ rows }: { rows: number }) {
  return (
    <li className="@container/week flex flex-col">
      <div className={WEEK_HEADING}>
        <Skeleton className="h-3 w-16" />
      </div>
      <div className="flex flex-col pb-1.5">
        {Array.from({ length: rows }, (_, row) => (
          <div key={row} className={AGENDA_ROW}>
            <span className={cn("flex h-5 items-center", AGENDA_WHEN)}>
              <Skeleton className="h-3 w-10" />
            </span>
            <span className="flex h-5 min-w-0 flex-1 items-center">
              <Skeleton className="h-4 w-36 max-w-full" />
            </span>
          </div>
        ))}
      </div>
    </li>
  );
}

/** The Owner's open tasks while they load: a day after a day, `days` rows in each. */
export function AgendaSkeleton({ days }: { days: readonly number[] }) {
  return (
    <ul
      aria-hidden
      data-slot="loading-agenda"
      className="border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border"
    >
      {days.map((rows, day) => (
        <AgendaDaySkeleton key={day} rows={rows} />
      ))}
    </ul>
  );
}

/**
 * "This week" while the page loads, in the rows' own boxes: the Crew's heading with "Calendar ›" and
 * two days of one row; Today's agenda with no link beside its heading, its lines closer together.
 */
export function ThisWeekSkeleton({
  variant = "full",
  nothing = false,
}: {
  variant?: WeekVariant;
  /** One quiet line in place of the days: My tasks, whose list says most of the week. */
  nothing?: boolean;
}) {
  const agenda = variant === "agenda";
  return (
    <div aria-hidden className="flex min-w-0 flex-col gap-2" data-slot="loading-this-week">
      <div className="flex min-h-5 items-center justify-between gap-3">
        <Skeleton className="h-4 w-20" />
        {agenda ? null : <Skeleton className="h-4 w-20" />}
      </div>
      {nothing ? (
        <div className="flex min-h-11 items-center">
          <Skeleton className="h-4 w-40 max-w-full" />
        </div>
      ) : (
        <ul className="border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border">
          {(agenda ? [3, 1] : [1, 1]).map((rows, day) =>
            agenda ? (
              <AgendaDaySkeleton key={day} rows={rows} />
            ) : (
              <li key={day} className="flex flex-col">
                <div className={WEEK_HEADING}>
                  <Skeleton className="h-3 w-16" />
                </div>
                <div className="flex flex-col pb-1">
                  {Array.from({ length: rows }, (_, row) => (
                    <div key={row} className={WEEK_ROW}>
                      <Skeleton className="h-3 w-16 shrink-0" />
                      <Skeleton className="h-4 w-40 max-w-full" />
                    </div>
                  ))}
                </div>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}
