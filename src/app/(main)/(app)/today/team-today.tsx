import { ChevronRightIcon } from "lucide-react";
import { Suspense } from "react";

import { nameShortener } from "@/core/lib/short-name";
import { cn } from "@/core/lib/utils";
import { systemClock, type ISODate } from "@/core/time";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { KeepTogether } from "@/core/ui/composites/keep-together";
import { Skeleton } from "@/core/ui/primitives/skeleton";
import {
  buildCrew,
  DEFAULT_EVENT_COLOR,
  TEAM_FIRST_LINES,
  teamToday,
  type TeamLine,
} from "@/modules/calendar";
import { taskTypeColor } from "@/modules/tasks";

import { readDirectory, readTaskTypes } from "../tasks/reads";

import { readTeamAvailability } from "./reads";

/**
 * The Team today card (v6.5; plan unit 10; the approved sample S1, 19 Dec 2026, amended 20 Dec),
 * for the Owner and Admins (`availability.view`): when and where the team is free or busy. Three
 * counts (Free now, Booked today, On leave), then one line per person, booked first by start time,
 * then free, then away; five lines, then "Show all N" (opens in place: a view control, no history,
 * no JavaScript); "Calendar ›" opens Calendar → Day for today. An overview only: nothing is booked
 * from here. From `member_availability()` only, never attendance (the Attendance card is unchanged).
 * Freelancers are never part of availability (owner, 20 Dec 2026). A server component in its own
 * Suspense boundary, drawn twice by the page (after Needs you on a phone, beside it on a laptop);
 * its reads are cached, so they run once.
 */
export async function TeamToday({
  viewerId,
  today,
  slot,
}: {
  viewerId: string;
  today: ISODate;
  slot: string;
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
  const team = teamToday(crew, today, systemClock(), { shortName: short });
  const first = team.lines.slice(0, TEAM_FIRST_LINES);
  const rest = team.lines.slice(TEAM_FIRST_LINES);
  const titleId = `${slot}-title`;
  const moreId = `${slot}-more`;

  return (
    <section
      aria-labelledby={titleId}
      data-slot={slot}
      className="group/team border-border bg-card shadow-raised flex min-w-0 flex-col gap-2 rounded-lg border px-4 py-3"
    >
      <div className="flex min-h-5 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 id={titleId} className="text-sm font-semibold">
          Team today
        </h2>
        {/* A drill-down to today's Day, never prefetched: the address carries a date, and the shell already prefetches /calendar. */}
        <DrillLink
          href={`/calendar?view=day&date=${today}`}
          prefetch={false}
          data-slot="team-today-calendar"
          className="pressable focus-visible:ring-ring text-muted-foreground hover:text-foreground -my-3 inline-flex min-h-11 items-center gap-1 rounded-md px-1 text-sm font-medium outline-none focus-visible:ring-2"
        >
          Calendar
          <ChevronRightIcon className="size-4 shrink-0" aria-hidden />
        </DrillLink>
      </div>
      {/* Three across; at large text the tiles reflow onto more rows rather than push the card wider
          (5rem grows with the text: 80 px at 100%, 160 px at 200%). The skeleton uses the same grid. */}
      <dl className={cn(COUNTS_GRID, "text-center")} data-slot="team-today-counts">
        <Count label="Free now" value={team.freeNow} slot="free-now" />
        <Count label="Booked today" value={team.bookedToday} slot="booked-today" />
        <Count label="On leave" value={team.onLeave} slot="on-leave" />
      </dl>
      {team.lines.length > 0 ? (
        <ul aria-label="Who is on what today" className={cn(LINES, "flex")}>
          {first.map((line) => (
            <Line key={line.memberId} line={line} short={short} />
          ))}
        </ul>
      ) : null}
      {rest.length > 0 ? (
        <>
          <ul
            id={moreId}
            aria-label="Everyone else today"
            className={cn(
              LINES,
              "border-border -mt-2 hidden border-t group-has-[input:checked]/team:flex",
            )}
          >
            {rest.map((line) => (
              <Line key={line.memberId} line={line} short={short} />
            ))}
          </ul>
          <div className="border-border -mx-4 -mb-3 flex items-stretch border-t">
            <label
              data-slot="team-today-more"
              className="pressable focus-within:ring-ring text-muted-foreground hover:text-foreground flex min-h-11 flex-1 cursor-pointer items-center justify-center text-sm font-medium focus-within:ring-2 focus-within:ring-inset"
            >
              <input type="checkbox" className="sr-only" aria-controls={moreId} />
              <span className="group-has-[input:checked]/team:hidden">
                Show all {team.lines.length}
              </span>
              <span className="hidden group-has-[input:checked]/team:inline">Show fewer</span>
            </label>
          </div>
        </>
      ) : null}
    </section>
  );
}

/** A list of lines, and what a line's own reflow is measured against (`Line`). */
const LINES = "divide-border @container/team-lines flex-col divide-y";

/** The count tiles' grid, the card's and its skeleton's. */
const COUNTS_GRID = "grid grid-cols-[repeat(auto-fit,minmax(5rem,1fr))] gap-2";

function Count({ label, value, slot }: { label: string; value: number; slot: string }) {
  return (
    <div className="bg-muted flex flex-col rounded-md py-1.5" data-slot={`team-today-${slot}`}>
      <dd className="order-1 text-lg leading-6 font-semibold tabular-nums">{value}</dd>
      <dt className="text-muted-foreground order-2 text-xs">{label}</dt>
    </div>
  );
}

function Line({ line, short }: { line: TeamLine; short: (name: string) => string }) {
  // A booking reads its time and who booked it; the type's colour dot says the type, and its name
  // is in the tooltip and for screen readers (owner 20 Dec 2026). If the words still do not fit,
  // they wrap to a second line: the time and "booked by" are never cut. A time never breaks, so where
  // the list is under 15rem (a phone at large text, never at 100 %) the words go under the name:
  // beside a long one, "10 – 11 am" ran off the screen at 200 % (22 Dec 2026).
  const said = line.typeName ? `${line.typeName} ${line.card}` : line.card;
  return (
    <li
      data-slot="team-today-line"
      data-kind={line.kind}
      data-member={line.memberId}
      className="flex min-h-9 min-w-0 items-center gap-2 py-1.5 text-sm @max-[15rem]/team-lines:flex-wrap @max-[15rem]/team-lines:gap-y-0"
    >
      <span
        aria-hidden
        className="size-2 shrink-0 rounded-full"
        style={line.color ? { backgroundColor: line.color } : undefined}
      />
      {/* The short name, then what they are on; the full name on hover (the sample). A long name
          wraps inside 60% of the line and the words wrap beside it, never past the card. */}
      <span
        className="max-w-[60%] shrink-0 font-medium break-words @max-[15rem]/team-lines:max-w-[calc(100%-1rem)]"
        title={line.name}
      >
        {short(line.name)}
      </span>
      <span
        data-slot="team-today-words"
        title={`${line.name} · ${said}`}
        className={cn(
          "min-w-0 text-xs @max-[15rem]/team-lines:basis-full @max-[15rem]/team-lines:pl-4",
          line.kind === "free"
            ? "text-success"
            : line.kind === "requested"
              ? "text-attention"
              : "text-muted-foreground",
        )}
      >
        {line.typeName ? <span className="sr-only">{line.typeName} </span> : null}
        <KeepTogether text={line.card} />
      </span>
    </li>
  );
}

/**
 * Where the page puts the card: `narrow` in the main column under 56rem (after Needs you), else in
 * "This week"'s column from 56rem (`DayColumns`' container query). Both copies render on the server
 * and the reads are cached, so they run once; each streams in its own boundary.
 */
export function TeamTodayColumn({
  viewerId,
  today,
  narrow = false,
}: {
  viewerId: string;
  today: ISODate;
  narrow?: boolean;
}) {
  const slot = narrow ? "team-today-narrow" : "team-today";
  return (
    <div className={narrow ? "@min-[56rem]:hidden" : "hidden @min-[56rem]:mb-6 @min-[56rem]:block"}>
      <Suspense fallback={<TeamTodaySkeleton slot={slot} />}>
        <TeamToday viewerId={viewerId} today={today} slot={slot} />
      </Suspense>
    </div>
  );
}

/**
 * The card as it loads (ARCHITECTURE §14.1), tracing it: the heading and "Calendar ›", three tiles,
 * five 36 px lines (dot, first name, words) and "Show all N" (the team is always more than five).
 */
export function TeamTodaySkeleton({ slot }: { slot: string }) {
  return (
    <div
      aria-hidden
      data-slot={`loading-${slot}`}
      className="border-border bg-card shadow-raised flex min-w-0 flex-col gap-2 rounded-lg border px-4 py-3"
    >
      <div className="flex min-h-5 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-4 w-20" />
      </div>
      <div className={COUNTS_GRID}>
        {[0, 1, 2].map((tile) => (
          <div
            key={tile}
            className="bg-muted flex h-[3.25rem] flex-col items-center justify-center gap-1 rounded-md"
          >
            <Skeleton className="h-5 w-6" />
            <Skeleton className="h-3 w-16 max-w-full" />
          </div>
        ))}
      </div>
      <div className="divide-border flex flex-col divide-y">
        {Array.from({ length: TEAM_FIRST_LINES }, (_, index) => (
          <div key={index} className="flex h-9 items-center gap-2">
            <Skeleton className="size-2 rounded-full" />
            <Skeleton className="h-4 w-14" />
            <Skeleton className="h-3 w-36 max-w-[60%]" />
          </div>
        ))}
      </div>
      <div className="border-border -mx-4 -mb-3 flex min-h-11 items-center justify-center border-t">
        <Skeleton className="h-4 w-24" />
      </div>
    </div>
  );
}
