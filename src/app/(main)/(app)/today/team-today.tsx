import { ChevronRightIcon } from "lucide-react";
import { Fragment, type ReactNode, Suspense } from "react";

import { nameShortener } from "@/core/lib/short-name";
import { cn } from "@/core/lib/utils";
import { systemClock, type ISODate } from "@/core/time";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { KeepTogether } from "@/core/ui/composites/keep-together";
import { LeaveWaiting } from "@/core/ui/composites/leave-waiting";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import {
  buildCrew,
  DEFAULT_EVENT_COLOR,
  foldedWords,
  TEAM_FIRST_LINES,
  teamRows,
  teamToday,
  type TeamLine,
  type TeamRow,
} from "@/modules/calendar";
import { DashSection } from "@/modules/dashboards";
import { taskTypeColor } from "@/modules/tasks";

import { readDirectory, readTaskTypes } from "../tasks/reads";

import { readTeamAvailability } from "./reads";

/**
 * Team today (v6.5; the approved sample S1, 19 Dec 2026; calmer since the owner's 22 Dec 2026), for
 * the Owner and Admins (`availability.view`): who is booked, who is free, who is away. One line a
 * person booked or away; everyone free all day shares one line. The names are the counts, so there
 * are no tiles. A booking says when and **who booked them**, for the Owner and an Admin alike: that is
 * never taken off a view of a day (owner, 22 Dec 2026). "Calendar ›" opens Calendar → Day for today,
 * where the place and the type are. An overview only: nothing is booked from here. From
 * `member_availability()` only, never attendance (Attendance is its own line). Freelancers are never
 * part of availability (owner, 20 Dec 2026). A server component in its own Suspense boundary, drawn
 * twice by the page (in the main column on a phone, beside it on a laptop); its reads are cached, so
 * they run once.
 */
export async function TeamToday({
  viewerId,
  today,
  slot,
  forOwner,
}: {
  viewerId: string;
  today: ISODate;
  slot: string;
  /** The Owner's: the words on the right. */
  forOwner: boolean;
}) {
  const [availability, directory, types] = await Promise.all([
    readTeamAvailability(today),
    readDirectory(),
    readTaskTypes(),
  ]);
  const owner = directory.find((member) => member.role === "owner" && member.status === "active");
  const crew = buildCrew({
    // The Owner reads member_availability() too (6b.2): one path for both, the Admin's.
    scope: "admin",
    viewerId,
    owner: owner ? { id: owner.id, name: owner.fullName } : null,
    people: directory
      .filter(
        (member) =>
          member.status === "active" &&
          member.role !== "owner" &&
          member.engagement !== "freelance",
      )
      .map((member) => ({ id: member.id, name: member.fullName })),
    types: types.map((type) => ({
      id: type.id,
      name: type.name,
      color: taskTypeColor(type.color),
    })),
    nameOf: (memberId) => directory.find((member) => member.id === memberId)?.fullName ?? null,
    fallbackColor: DEFAULT_EVENT_COLOR,
    events: [],
    leave: [],
    availability,
  });
  if (!crew) return null;
  // First names; the last initial only when two active people share one (owner 20 Dec 2026).
  const short = nameShortener(
    directory.filter((member) => member.status === "active").map((member) => member.fullName),
  );
  // The Owner's own line stands here too while they are booked: who booked them, and until when.
  const lines = teamToday(crew, today, systemClock(), { shortName: short });
  const rows = teamRows(lines);
  if (rows.length === 0) return null;
  // "Show all" is taller than a line, so it comes only when it hides two or more.
  const cut = rows.length > TEAM_FIRST_LINES + 1 ? TEAM_FIRST_LINES : rows.length;
  const first = rows.slice(0, cut);
  const rest = rows.slice(cut);
  const hidden = foldedWords(rest);
  const moreId = `${slot}-more`;

  return (
    <DashSection
      title="Team today"
      slot={slot}
      // A drill-down to today's Day, never prefetched: the address carries a date, and the shell
      // already prefetches /calendar.
      action={
        <DrillLink
          href={`/calendar?view=day&date=${today}`}
          prefetch={false}
          data-slot="team-today-calendar"
          className="pressable focus-visible:ring-ring text-muted-foreground hover:text-foreground -my-3 inline-flex min-h-11 items-center gap-1 rounded-md px-1 text-sm font-medium outline-none focus-visible:ring-2"
        >
          Calendar
          <ChevronRightIcon className="size-4 shrink-0" aria-hidden />
        </DrillLink>
      }
    >
      <div className="group/team border-border bg-card shadow-raised @container/team min-w-0 overflow-hidden rounded-lg border">
        <ul aria-label="Who is on what today" className="divide-border flex flex-col divide-y">
          {first.map((row) => (
            <Row key={row.key} row={row} short={short} forOwner={forOwner} />
          ))}
        </ul>
        {rest.length > 0 ? (
          <>
            <ul
              id={moreId}
              aria-label="Everyone else today"
              className="divide-border border-border hidden flex-col divide-y border-t group-has-[input:checked]/team:flex"
            >
              {rest.map((row) => (
                <Row key={row.key} row={row} short={short} forOwner={forOwner} />
              ))}
            </ul>
            <label
              data-slot="team-today-more"
              className="pressable border-border focus-within:ring-ring text-muted-foreground hover:text-foreground flex min-h-11 cursor-pointer items-center justify-center border-t px-4 py-1 text-center text-sm font-medium focus-within:ring-2 focus-within:ring-inset"
            >
              <input type="checkbox" className="sr-only" aria-controls={moreId} />
              {/* Who is free and who is away is said nowhere else on Today, so the fold says it. */}
              <span className="group-has-[input:checked]/team:hidden">
                <KeepTogether
                  text={[`Show all ${lines.length}`, hidden.words].filter(Boolean).join(" · ")}
                />
                {hidden.waiting ? <LeaveWaiting /> : null}
              </span>
              <span className="hidden group-has-[input:checked]/team:inline">Show fewer</span>
            </label>
          </>
        ) : null}
      </div>
    </DashSection>
  );
}

/** A line's box, shared with its skeleton: 40 px. At very large text the words go under the name. */
const ROW =
  "flex min-h-(--row-h-sm) min-w-0 items-center gap-x-2 px-4 py-2 text-sm @max-[17rem]/team:flex-wrap";

function Row({
  row,
  short,
  forOwner,
}: {
  row: TeamRow;
  short: (name: string) => string;
  forOwner: boolean;
}) {
  return "line" in row ? (
    <Line line={row.line} short={short} forOwner={forOwner} />
  ) : (
    <FreeAllDay people={row.free} short={short} />
  );
}

/**
 * "Free all day · Arjun, Asha, Joel": first names at the lines' word size. A name goes to the next
 * line whole; only one longer than the line itself (very large text) wraps inside, never past the card.
 */
function FreeAllDay({
  people,
  short,
}: {
  people: readonly TeamLine[];
  short: (name: string) => string;
}) {
  return (
    <li data-slot="team-today-line" data-kind="free" className={ROW}>
      <span className="min-w-0 text-xs">
        <span className="text-success whitespace-nowrap">Free all day</span>
        <span className="text-muted-foreground"> · </span>
        {people.map((person, index) => (
          <Fragment key={person.memberId}>
            <span className="inline-block max-w-full font-medium break-words" title={person.name}>
              {short(person.name)}
              {index < people.length - 1 ? "," : ""}
            </span>{" "}
          </Fragment>
        ))}
      </span>
    </li>
  );
}

function Line({
  line,
  short,
  forOwner,
}: {
  line: TeamLine;
  short: (name: string) => string;
  forOwner: boolean;
}) {
  // The type's colour dot says the type, and its name is in the tooltip and for screen readers
  // (owner 20 Dec 2026). The words wrap to a second line rather than being cut.
  const said = line.typeName ? `${line.typeName} ${line.card}` : line.card;
  return (
    <li
      data-slot="team-today-line"
      data-kind={line.kind}
      data-member={line.memberId}
      className={cn(ROW, forOwner && "justify-between")}
    >
      <span
        className="text-name flex max-w-[60%] shrink-0 items-center gap-2 @max-[17rem]/team:max-w-full"
        title={line.name}
      >
        {line.color ? (
          <span
            aria-hidden
            className="size-2 shrink-0 rounded-full"
            style={{ backgroundColor: line.color }}
          />
        ) : null}
        <span className="min-w-0 break-words">
          {short(line.name)}
          {line.away === "requested" ? <LeaveWaiting /> : null}
        </span>
      </span>
      {/* A request still waiting is its sign alone (owner 22 Dec 2026, on every screen). */}
      {line.kind === "requested" ? null : (
        <span
          data-slot="team-today-words"
          title={`${line.name} · ${said}`}
          className={cn(
            "min-w-0 text-xs",
            forOwner && "text-right @max-[17rem]/team:text-left",
            line.kind === "free" ? "text-success" : "text-muted-foreground",
          )}
        >
          {line.typeName ? <span className="sr-only">{line.typeName} </span> : null}
          <KeepTogether text={line.card} />
        </span>
      )}
    </li>
  );
}

/**
 * Where the page puts the card: `narrow` in the main column under 56rem, else in "This week"'s column
 * from 56rem (`DayColumns`' container query). Both copies render on the server and the reads are
 * cached, so they run once; each streams in its own boundary.
 */
export function TeamTodayColumn({
  viewerId,
  today,
  forOwner = false,
  narrow = false,
}: {
  viewerId: string;
  today: ISODate;
  forOwner?: boolean;
  narrow?: boolean;
}) {
  const slot = narrow ? "team-today-narrow" : "team-today";
  return (
    <TeamTodayPlace narrow={narrow}>
      <Suspense fallback={<TeamTodaySkeleton slot={slot} forOwner={forOwner} />}>
        <TeamToday viewerId={viewerId} today={today} slot={slot} forOwner={forOwner} />
      </Suspense>
    </TeamTodayPlace>
  );
}

/** The card's place in either column, the page's and its loading screen's. */
export function TeamTodayPlace({ narrow, children }: { narrow: boolean; children: ReactNode }) {
  return (
    <div className={narrow ? "@min-[56rem]:hidden" : "hidden @min-[56rem]:mb-6 @min-[56rem]:block"}>
      {children}
    </div>
  );
}

/**
 * The card as it loads (ARCHITECTURE §14.1), tracing it: the heading and "Calendar ›", three booked
 * lines (a dot, a first name, the words), the free people's two lines and one person away.
 */
export function TeamTodaySkeleton({ slot, forOwner }: { slot: string; forOwner: boolean }) {
  const line = cn(ROW, forOwner && "justify-between");
  return (
    <div aria-hidden data-slot={`loading-${slot}`} className="flex min-w-0 flex-col gap-2">
      <div className="flex min-h-5 items-center justify-between gap-3">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-4 w-20" />
      </div>
      <div className="border-border divide-border bg-card shadow-raised divide-y overflow-hidden rounded-lg border">
        {["w-12", "w-14", "w-12"].map((name, index) => (
          <div key={index} className={line}>
            <span className="flex items-center gap-2">
              <Skeleton className="size-2 rounded-full" />
              <Skeleton className={cn("h-4", name)} />
            </span>
            <Skeleton className="h-3 w-36 max-w-[50%]" />
          </div>
        ))}
        <div className={ROW}>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex h-4 items-center">
              <Skeleton className="h-3 w-full" />
            </span>
            <span className="flex h-4 items-center">
              <Skeleton className="h-3 w-2/5" />
            </span>
          </span>
        </div>
        <div className={line}>
          <Skeleton className="h-4 w-12" />
          <Skeleton className="h-3 w-14" />
        </div>
      </div>
    </div>
  );
}
