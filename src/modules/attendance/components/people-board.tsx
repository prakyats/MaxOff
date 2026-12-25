import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { toISTTime } from "@/core/time";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { KeepTogether } from "@/core/ui/composites/keep-together";
import { type AvatarPerson, PersonAvatar } from "@/core/ui/composites/person-avatar";
import {
  LineBar,
  PLAIN_ROW,
  PlainGroup,
  PlainGroupSkeleton,
  WaitingSign,
} from "@/core/ui/composites/plain-list";
import { StatusDot } from "@/core/ui/composites/status-badge";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import {
  BOARD_PLACE_LABELS,
  type BoardPlace,
  boardPlaces,
  type BoardRow,
  yesterdayFact,
} from "../domain/board";
import { canSetStayUntil, type HoursToday } from "../domain/hours";
import type { TodayPerson, TodaySummary } from "../domain/review";

import { StayUntilButton } from "./stay-until-button";

/** Who isn't in, and who is: side by side on a laptop, under each other on a phone. */
const COLUMNS =
  "flex min-w-0 flex-col gap-6 @min-[56rem]:grid @min-[56rem]:grid-cols-2 @min-[56rem]:items-start @min-[56rem]:gap-8";
/** One short line, 48 px at every width; what is out of the ordinary goes under the name on a phone. */
const ROW = cn(PLAIN_ROW, "min-h-12 flex-1 md:min-h-12");
const CELLS = "flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-0.5";
const NAME = "min-w-24 font-medium break-words";

/**
 * Everyone today, one tap in from the Owner's Today (owner 23 Dec 2026): everyone expected, each once, in the
 * words of Today's Attendance line. Who isn't in comes first (**Didn't end yesterday**, which Today counts,
 * Not started, On leave, and an absence MaxOff proposed), then who is **In**, by name. A row is a photo, a
 * name and one fact (`boardPlaces`). It opens the person's attendance, where Approve is, or their leave once
 * they are away; one who didn't end yesterday opens on that day: a real drill-down (ARCHITECTURE §14.2 b).
 * While a day is open its ⋯ is **Stay until** (v1.9 W4).
 */
export function PeopleBoard({
  summary,
  yesterday,
  yesterdayDate,
  hours,
  workEnd,
  names,
  faces,
}: {
  summary: TodaySummary;
  /** Yesterday's days with no End day, not decided yet (`getUnendedYesterday`). */
  yesterday: readonly TodayPerson[];
  /** Yesterday's IST date. */
  yesterdayDate: string;
  /** Each person's working hours today, by member id. */
  hours: Readonly<Record<string, HoursToday>>;
  /** `org_settings.work_end_time` (`HH:MM`): Stay until must be after it. */
  workEnd: string;
  /** Each as a row names them: the first name (`core/lib/short-name`). */
  names: Readonly<Record<string, string>>;
  faces: Readonly<Record<string, AvatarPerson>>;
}) {
  const places = boardPlaces(summary.board, hours);
  const group = (place: BoardPlace, rows: BoardRow[]) => (
    <PlainGroup
      key={place}
      id={`board-${place}`}
      title={BOARD_PLACE_LABELS[place]}
      note={rows.length}
    >
      {rows.map(({ person, fact, marked, waiting, opens }) => {
        const own = hours[person.memberId];
        return (
          <Person
            key={person.memberId}
            slot="board-row"
            person={person}
            name={names[person.memberId] ?? person.name}
            face={faces[person.memberId]}
            href={`/people/${person.memberId}/${opens}`}
            fact={fact}
            marked={marked}
            waiting={waiting}
            action={
              own && canSetStayUntil(own) ? (
                <StayUntilButton
                  target={{
                    memberId: person.memberId,
                    name: person.name,
                    workEnd,
                    current: own.stayUntil ? toISTTime(own.stayUntil) : null,
                  }}
                />
              ) : null
            }
          />
        );
      })}
    </PlainGroup>
  );
  const isIn = places.find(({ place }) => place === "in");
  const isNot = places.filter(({ place }) => place !== "in");
  return (
    <div data-slot="people-board" className="@container min-w-0">
      {places.length === 0 ? (
        <p data-slot="people-board-empty" className="text-muted-foreground mb-6 text-sm">
          {summary.isDayOff ? "Nobody has come in on this day off." : "Nobody to show yet."}
        </p>
      ) : null}
      <div className={COLUMNS}>
        {yesterday.length + isNot.length > 0 ? (
          <div className="min-w-0">
            {yesterday.length > 0 ? (
              <PlainGroup id="board-yesterday" title="Didn't end yesterday" note={yesterday.length}>
                {yesterday.map((person) => (
                  <Person
                    key={person.memberId}
                    slot="board-yesterday-row"
                    person={person}
                    name={names[person.memberId] ?? person.name}
                    face={faces[person.memberId]}
                    // Its month too: on the 1st, yesterday is last month's.
                    href={`/people/${person.memberId}/attendance?month=${yesterdayDate.slice(0, 7)}&day=${yesterdayDate}`}
                    fact={yesterdayFact(person)}
                  />
                ))}
              </PlainGroup>
            ) : null}
            {isNot.map(({ place, rows }) => group(place, rows))}
          </div>
        ) : null}
        {isIn ? <div className="min-w-0">{group("in", isIn.rows)}</div> : null}
      </div>
    </div>
  );
}

function Person({
  slot,
  person,
  name,
  face,
  href,
  fact,
  marked = null,
  waiting = false,
  action = null,
}: {
  slot: string;
  person: TodayPerson;
  name: string;
  face: AvatarPerson | undefined;
  href: string;
  fact: string | null;
  marked?: string | null;
  waiting?: boolean;
  /** Stay until, in the ›'s place. */
  action?: ReactNode;
}) {
  return (
    <li className="flex items-center" data-member={person.memberId}>
      <DrillLink
        href={href}
        data-slot={slot}
        className={cn(
          "active:bg-muted/60 focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset",
          ROW,
          action && "pr-1",
        )}
      >
        <PersonAvatar
          person={face ?? { id: person.memberId, name: person.name, avatarFileId: null }}
          size={28}
        />
        <span className={CELLS}>
          <span className={NAME}>{name}</span>
          {fact ? (
            // At very large text a start and an end are wider than the row: they may part there.
            <span className="text-muted-foreground tabular-nums @max-[12rem]:[&>span]:whitespace-normal">
              <KeepTogether text={fact} />
              {/* Beside the word it is about. */}
              {waiting ? <WaitingSign className="ms-1.5 align-[-1px]" /> : null}
            </span>
          ) : null}
          {marked ? (
            <StatusDot
              status="none"
              tone="attention"
              label={marked}
              className="max-w-full text-sm"
            />
          ) : null}
        </span>
        {action ? null : (
          <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
        )}
      </DrillLink>
      {action}
    </li>
  );
}

/** The board while it loads: a group of who isn't in, and who is in beside it (under it on a phone). */
export function PeopleBoardSkeleton() {
  const row = (
    <>
      <Skeleton className="soft:size-8.5 size-7 shrink-0 rounded-full" />
      <span className={CELLS}>
        <LineBar width="w-16" className="min-w-24" />
        <LineBar width="w-16" />
      </span>
    </>
  );
  return (
    <div aria-hidden className="@container min-w-0">
      <div className={COLUMNS}>
        <div className="min-w-0">
          <PlainGroupSkeleton rows={2} title="w-24" low>
            {row}
          </PlainGroupSkeleton>
        </div>
        <div className="min-w-0">
          <PlainGroupSkeleton rows={8} title="w-8" low>
            {row}
          </PlainGroupSkeleton>
        </div>
      </div>
    </div>
  );
}
